import json
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from test_core import TEST_TMP
from octorig.speech import dialogue, speech, write_dialogue


class DialogueTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=TEST_TMP)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.script = self.root / 'dialogue.json'
        self.args = SimpleNamespace(script=self.script, text=None, instruct=None,
                                    input=None, model=None, rhubarb=__file__,
                                    language=None, speaker=None, seed=None,
                                    qwen=self.root, output=self.root / 'job')
        for f in ('model.safetensors', 'config.json', 'speech_tokenizer/model.safetensors'):
            file = self.root/f
            file.parent.mkdir(exist_ok=True)
            file.touch()
        self.script.write_text('[{"start":0,"text":"Hi!"}]')

    def test_json_and_single_lines(self):
        self.script.write_text(json.dumps([
            {'start': .3, 'text': ' ¿Qué, "otra"? ', 'instruct': ' Susurrando '},
            {'start': 2, 'text': 'Sí.'}]), encoding='utf-8-sig')
        self.assertEqual(dialogue(self.args), [(.3, '¿Qué, "otra"?', 'Susurrando'), (2, 'Sí.', '')])
        self.args.script = None
        self.args.text = '  Ready?  '
        self.assertEqual(dialogue(self.args), [(0, 'Ready?', '')])

    def test_invalid_scripts(self):
        valid = dict(start=1, text='Yes')
        for bad in [None, [], {}, ['a'], [valid, valid], [dict(valid, extra=True)],
                    [dict(valid, text='  ')], [dict(valid, instruct=5)]]:
            self.script.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):
                dialogue(self.args)
        for t in (True, '1', None, -1, 120, float('inf'), float('nan')):
            self.script.write_text(json.dumps([dict(valid, start=t)]))
            with self.assertRaises(ValueError):
                dialogue(self.args)

    def test_pcm_onset_gap_and_overlap(self):
        lines = [(0, 'a', 'bright'), (.5, 'b', '')]
        def tone(text, direction):
            return np.sin(np.arange(800) * .09), 8000
        out = self.root / 'take.wav'
        write_dialogue(lines, tone, out)
        with wave.open(str(out)) as src:
            sound = np.frombuffer(src.readframes(src.getnframes()), '<i2')
            self.assertEqual((src.getframerate(), len(sound)), (8000, 4800))
            self.assertFalse(sound[800:4000].any())
            self.assertTrue(np.array_equal(sound[:800], sound[4000:]))
            self.assertEqual(abs(sound).max(), 30000)
        with self.assertRaisesRegex(ValueError, 'overlaps'):
            write_dialogue([lines[0], (.05, 'q', '')], tone, self.root/'overlap.wav')
        with self.assertRaisesRegex(ValueError, '120 seconds'):
            write_dialogue([(119.99, 'q', '')], tone, self.root/'long.wav')

    def test_english_transcript_and_output_pair(self):
        self.args.language = ' English '
        def actor(model, lines, args, wav):
            write_dialogue(lines, lambda *_: (np.ones(800), 8000), wav)
        def recognize(command, **kwargs):
            self.assertIn('pocketSphinx', command)
            words = Path(command[command.index('--dialogFile')+1])
            self.assertEqual(words.read_text(encoding='utf-8'), 'Hi!')
            Path(command[command.index('-o')+1]).write_text(
                '{"mouthCues":[{"start":0,"end":0.1,"value":"D"}]}')
        with patch('octorig.speech.custom_voice', actor), patch('octorig.speech.subprocess.run', recognize):
            result = speech(self.args)
        self.assertEqual(result['cues'], 1)
        self.assertEqual({p.name for p in self.args.output.iterdir()}, {'speech.wav','cues.json'})

    def test_failed_synthesis_keeps_destination_free(self):
        with patch('octorig.speech.custom_voice', side_effect=ValueError('engine error')):
            with self.assertRaisesRegex(ValueError, 'engine error'):
                speech(self.args)
        self.assertFalse(self.args.output.exists())
        self.args.output.mkdir()
        with self.assertRaisesRegex(ValueError, 'new output'):
            speech(self.args)
