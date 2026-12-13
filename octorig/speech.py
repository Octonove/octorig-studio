# SPDX-License-Identifier: GPL-3.0-or-later
"""Local dialogue synthesis and mouth timing."""
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

from .jobs import save_json, sha256
from .face_math import SPEECH_SCHEMA, _number, voice_frames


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


def dialogue(args):
    """Validate an on-set timeline before loading a model or creating a job."""
    script = args.script
    if script is None:
        lines = [dict(start=0, text=args.text, instruct=args.instruct or '')]
    else:
        if args.instruct is not None or args.text is not None:
            raise ValueError('Put text and instructions inside the script')
        lines = json.loads(Path(script).read_text(encoding='utf-8-sig'))
    if not isinstance(lines, list) or not lines:
        raise ValueError('Expected a non-empty dialogue list')
    previous = -1
    result = []
    for i, line in enumerate(lines, 1):
        if not isinstance(line, dict) or set(line) - {'start', 'text', 'instruct'}:
            raise ValueError(f'Unexpected dialogue fields at line {i}')
        start = _number(line.get('start'), 'start')
        text, direction = line.get('text'), line.get('instruct', '')
        if not 0 <= start < 120 or start <= previous:
            raise ValueError(f'Invalid or unordered start at line {i}')
        if not isinstance(text, str) or not text.strip() or not isinstance(direction, str):
            raise ValueError(f'Invalid text or instruction at line {i}')
        previous = start
        result.append((start, text.strip(), direction.strip()))
    return result


def write_dialogue(lines, generate, dest):
    """Preserve native pace and breath. Never truncate a line to fit the next cue."""
    with wave.open(str(dest), 'wb') as wav:
        rate = None
        for i, (start, text, direction) in enumerate(lines, 1):
            audio, sr = generate(text, direction)
            if not isinstance(sr, int) or not 8000 <= sr <= 96000 or rate not in (None, sr):
                raise ValueError('Invalid or changing sample rate')
            if rate is None:
                rate = sr
                wav.setparams((1, 2, rate, 0, 'NONE', ''))
            audio = np.asarray(audio, dtype=float)
            if audio.ndim != 1 or not audio.size or not np.isfinite(audio).all():
                raise ValueError(f'Invalid audio for line {i}')
            peak = np.max(np.abs(audio))
            if peak < 1e-5:
                raise ValueError(f'Silent line {i}')
            active = np.flatnonzero(np.abs(audio) > peak * .005)
            audio = audio[max(0, active[0] - rate // 35):active[-1] + 1 + rate // 14]
            offset = round(start * rate)
            gap = offset - wav.tell()
            if gap < 0:
                raise ValueError(f'Line {i} overlaps the previous line ending at {wav.tell()/rate:.3f}s')
            if offset + len(audio) > 120 * rate:
                raise ValueError('Voice exceeds 120 seconds')
            fade = np.linspace(0, 1, min(rate // 300, len(audio) // 2))
            if fade.size:
                audio = audio.copy()
                audio[:len(fade)] *= fade
                audio[-len(fade):] *= fade[::-1]
            wav.writeframesraw(bytes(2 * gap))
            wav.writeframesraw((audio * (30000 / max(peak, .25))).astype('<i2').tobytes())


def custom_voice(model, lines, args, dest):
    from contextlib import redirect_stdout
    import sys
    with redirect_stdout(sys.stderr):
        try:
            import torch
            from qwen_tts import Qwen3TTSModel
        except ImportError as exc:
            raise ValueError('Install the optional qwen-tts environment') from exc
        device = 'cuda:0' if torch.cuda.is_available() else 'cpu'
        dtype = torch.float32 if device == 'cpu' else (
            torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16)
        engine = Qwen3TTSModel.from_pretrained(
            str(model), device_map=device, dtype=dtype, attn_implementation='sdpa',
            local_files_only=True)
        if args.seed is not None:
            torch.manual_seed(args.seed)

        def generate(text, direction):
            samples, rate = engine.generate_custom_voice(
                text=text, language=(args.language or 'Auto').strip(),
                speaker=(args.speaker or 'Ryan').strip(), instruct=direction,
                max_new_tokens=1500)
            return samples[0], rate

        write_dialogue(lines, generate, dest)


def speech(args):
    out = Path(args.output).resolve()
    qwen = getattr(args, 'qwen', None)
    if qwen is not None and not str(qwen).strip():
        raise ValueError('Supply a local directory for --qwen')
    if not qwen and any(getattr(args, key, None) is not None
                        for key in ('script', 'speaker', 'language', 'seed', 'instruct')):
        raise ValueError('Dialogue and acting options require --qwen')
    if args.model is not None:
        model = Path(args.model).resolve()
        if not model.is_file() or not (args.text or '').strip() or args.input is not None or qwen:
            raise ValueError('Supply --model and --text for speech synthesis')
    else:
        exe = Path(args.rhubarb).resolve()
        if not exe.is_file():
            raise ValueError('Supply a Rhubarb executable')
        if qwen:
            model = Path(qwen).resolve()
            if args.input is not None or not all((model / part).is_file() for part in (
                    'config.json', 'model.safetensors', 'speech_tokenizer/model.safetensors')):
                raise ValueError('Use a local Qwen3-TTS CustomVoice directory and no --input')
            if any(value is not None and not value.strip() for value in (args.language, args.speaker)):
                raise ValueError('Speaker and language must be non-empty')
            if args.seed is not None and not 0 <= args.seed < 2**63:
                raise ValueError('Expected a non-negative 63-bit seed')
            lines = dialogue(args)
        else:
            source = Path(args.input or '').resolve()
            if not source.is_file() or source.suffix.lower() != '.wav' or args.text is not None:
                raise ValueError('Supply --rhubarb and --input for phonetic analysis')
    if out.exists() or out.is_symlink():
        raise ValueError('A new output directory is required')
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        job = Path(folder)
        if args.model is not None:
            cues = synthesize(model, args.text.strip(), job / 'speech.wav')
        else:
            if qwen:
                source = job / 'speech.wav'
                custom_voice(model, lines, args, source)
            voice_frames(source, 24, {})
            result = job / 'analysis.json'
            recognizer = ['-r', 'phonetic']
            if qwen and (args.language or '').strip().lower() == 'english':
                transcript = job / 'lines.txt'
                transcript.write_text('\n'.join(text for _, text, _ in lines), encoding='utf-8')
                recognizer = ['-r', 'pocketSphinx', '--dialogFile', str(transcript)]
            subprocess.run([str(exe), *recognizer, '-f', 'json', '--extendedShapes',
                            'GHX', '--quiet', '-o', str(result), str(source)], timeout=300, check=True)
            data = json.loads(result.read_text(encoding='utf-8-sig'))
            cues = data.get('mouthCues') if isinstance(data, dict) else None
        if not isinstance(cues, list) or not any(
                isinstance(c, dict) and c.get('value') in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H') for c in cues):
            raise ValueError('No speech cues detected')
        pending = job / 'cues.json'
        save_json(pending, {'schema': SPEECH_SCHEMA, 'mouthCues': cues})
        voice_frames(pending, 24, {})
        out.mkdir()
        if qwen or args.model is not None:
            (job / 'speech.wav').rename(out / 'speech.wav')
        pending.rename(out / 'cues.json')
    return {'output': str(out / 'cues.json'), 'cues': len(cues), 'review_required': True}
