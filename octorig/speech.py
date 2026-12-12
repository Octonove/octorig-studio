# SPDX-License-Identifier: GPL-3.0-or-later
"""Audio-only recognition or sample-aligned Spanish speech. Optional local engines."""
import json
import subprocess
import tempfile
import wave
from pathlib import Path

from .jobs import save_json, sha256
from .face_math import SPEECH_SCHEMA, voice_frames


def mouth_shape(symbol):
    # A–H and X are the mouth shapes shared with Rhubarb.
    for shape, phones in (('A', 'bmpβ'), ('G', 'fv'), ('D', 'aɑæɐ'),
                          ('C', 'eɛəɜ'), ('E', 'oɔɒ'), ('F', 'uwʊ'),
                          ('H', 'lʎ'), ('B', 'iɪjʝɟθðtdsnɲŋɾrkxɡgzʃtʃ')):
        if symbol and (len(symbol) == 1 or symbol == 'tʃ') and symbol in phones:
            return shape
    return 'X'


def aligned_cues(alignments, rate, offset=0):
    """Keep actual boundaries, including sentence padding. Stress precedes a vowel."""
    if rate <= 0 or offset < 0:
        raise ValueError('Invalid sample rate or offset')
    pending = 0
    cues = []
    for item in alignments:
        n = int(item.num_samples)
        if n < 0:
            raise ValueError('Negative phone duration')
        if item.phoneme in ('ˈ', 'ˌ', 'ː'):
            pending += n
            continue
        n += pending
        pending = 0
        if n:
            value = mouth_shape(item.phoneme)
            if value != 'X':
                start, end = offset / rate, (offset + n) / rate
                cues.append(dict(start=start, end=end, value=value, phone=item.phoneme))
            offset += n
    return cues


def synthesize(model, text, dest):
    try:
        from piper import PiperVoice
    except ImportError as exc:
        raise ValueError('Install piper-tts in a separate local environment') from exc
    voice = PiperVoice.load(str(model))
    if len(voice.session.get_outputs()) == 1:
        # This specific graph has durations internally but exports audio only.
        if sha256(model) != 'd2c9224e122321aac3c33343957fff4d0f465226cb74c66b0f520ca3f8c0dd07':
            raise ValueError('No alignment output. Use a timing-capable voice or analyze the WAV with Rhubarb.')
        try:
            import onnx
            import onnxruntime as ort
        except ImportError as exc:
            raise ValueError('This davefx voice also requires onnx') from exc
        graph = onnx.load(str(model), load_external_data=False)
        graph.graph.output.append(onnx.helper.make_tensor_value_info(
            '/Ceil_output_0', onnx.TensorProto.FLOAT, [1, 1, None]))
        voice.session = ort.InferenceSession(graph.SerializeToString(), providers=['CPUExecutionProvider'])
    cues = []
    rate = voice.config.sample_rate
    offset = 0
    with wave.open(str(dest), 'wb') as wav:
        wav.setparams((1, 2, rate, 0, 'NONE', ''))
        for chunk in voice.synthesize(text, include_alignments=True):
            alignments = chunk.phoneme_alignments
            if not alignments or sum(int(a.num_samples) for a in alignments) != len(chunk.audio_int16_array):
                raise ValueError('Missing or inconsistent phoneme durations')
            cues.extend(aligned_cues(alignments, rate, offset))
            offset += len(chunk.audio_int16_array)
            if offset > 120 * rate:
                raise ValueError('Voice exceeds 120 seconds')
            wav.writeframes(chunk.audio_int16_bytes)
    return cues


def speech(args):
    out = Path(args.output).resolve()
    if args.model is not None:
        model = Path(args.model).resolve()
        if not model.is_file() or not (args.text or '').strip() or args.input is not None:
            raise ValueError('Supply --model and --text for speech synthesis')
    else:
        exe = Path(args.rhubarb).resolve()
        source = Path(args.input or '').resolve()
        if not exe.is_file() or not source.is_file() or source.suffix.lower() != '.wav' or args.text is not None:
            raise ValueError('Supply --rhubarb and --input for phonetic analysis')
        voice_frames(source, 24, {})  # Validate the same PCM limits as the Blender path.
    out.mkdir(parents=True, exist_ok=False)
    if args.model is not None:
        cues = synthesize(model, args.text.strip(), out / 'speech.wav')
    else:
        with tempfile.TemporaryDirectory(dir=out) as folder:
            result = Path(folder) / 'analysis.json'
            subprocess.run([str(exe), '-r', 'phonetic', '-f', 'json', '--extendedShapes',
                            'GHX', '--quiet', '-o', str(result), str(source)], timeout=300, check=True)
            data = json.loads(result.read_text(encoding='utf-8-sig'))
            cues = data.get('mouthCues') if isinstance(data, dict) else None
    if not isinstance(cues, list) or not any(
            isinstance(c, dict) and c.get('value') in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H') for c in cues):
        raise ValueError('No speech cues detected')
    path = out / 'cues.json'
    with tempfile.TemporaryDirectory(dir=out) as folder:
        pending = Path(folder) / path.name
        save_json(pending, {'schema': SPEECH_SCHEMA, 'mouthCues': cues})
        voice_frames(pending, 24, {})
        pending.rename(path)
    return {'output': str(path), 'cues': len(cues), 'review_required': True}
