import json
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
import numpy as np

from test_core import TEST_TMP
from octorig.face_math import voice_frames
from octorig.motion_presets import humanoid, planted_leg
from octorig.speech import aligned_cues, mouth_shape, speech


class AnimationTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=TEST_TMP)
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_voice_envelope(self):
        path = self.root / 'take.WAV'
        for channels in (1, 2):
            for volume in (0, 1000):
                with wave.open(str(path), 'wb') as out:
                    out.setparams((channels, 2, 8000, 0, 'NONE', ''))
                    samples = np.zeros((8000, channels), dtype='<i2')
                    samples[2000:6000, -1] = volume
                    out.writeframes(samples.tobytes())
                if not volume:
                    with self.assertRaisesRegex(ValueError, 'No signal'):
                        voice_frames(path, 24, {})
                    continue
                keys = voice_frames(path, 24, {'rest': -20, 'open': 5})
                self.assertEqual(len(keys), 25)
                self.assertEqual(keys[0]['jaw_degrees'], -20)
                self.assertAlmostEqual(keys[12]['jaw_degrees'], 5)
                self.assertEqual(keys[-1], {'frame': 25, 'jaw_degrees': -20})

    def test_timed_mouth(self):
        path = self.root / 'take.json'
        poses = {'poses': {'A': {'expressions': {'Smile': .5}, 'jaw_degrees': 8}}}
        cue = {'start': .1, 'end': .2, 'value': 'A'}
        path.write_text(json.dumps({'mouthCues': [cue]}))
        keys = voice_frames(path, 30, poses)
        self.assertEqual([k['jaw_degrees'] for k in keys], [0, 0, 0, 8, 8, 8, 0])
        self.assertEqual(keys[3]['expressions'], {'Smile': .5})
        for cues in ([cue, cue], [dict(cue, value='B')], [dict(cue, end=float('inf'))]):
            path.write_text(json.dumps({'mouthCues': cues}))
            with self.assertRaises(ValueError):
                voice_frames(path, 30, poses)

    def test_spanish_phonemes_preserve_gaps_stress_and_sentence_offset(self):
        self.assertEqual(''.join(map(mouth_shape, 'mpbflaeiou?')), 'AAAGHDCBEFX')
        phones = [SimpleNamespace(phoneme=p, num_samples=n)
                  for p, n in [('^', 20), ('m', 10), ('\u02c8', 7), ('a', 13), ('$', 15)]]
        self.assertEqual(aligned_cues(phones, 1000, 100), [
            {'start': .12, 'end': .13, 'phone': 'm', 'value': 'A'},
            {'start': .13, 'end': .15, 'phone': 'a', 'value': 'D'}])
        with self.assertRaises(ValueError):
            aligned_cues(phones, 0)
        phones[-1].num_samples = -1
        with self.assertRaises(ValueError):
            aligned_cues(phones, 1000)

    def test_brief_closure_and_custom_voice(self):
        path = self.root / 'speech.json'
        cues = [dict(start=0, end=.1, value='D'), dict(start=.1, end=.11, value='A'),
                dict(start=.11, end=.3, value='D')]
        path.write_text(json.dumps({'schema': 'octorig.speech/1', 'mouthCues': cues}))
        keys = voice_frames(path, 30, {'rest': -10, 'open': 8})
        self.assertEqual(len(keys), 10)
        self.assertEqual(keys[3]['jaw_degrees'], -10)
        self.assertAlmostEqual(keys[5]['jaw_degrees'], 8)
        self.assertLess(keys[4]['jaw_degrees'], keys[5]['jaw_degrees'])
        poses = {'A': {'expressions': {'Seal': .9}}, 'D': {'jaw_degrees': 15}}
        self.assertEqual(voice_frames(path, 30, {'poses': poses})[3]['expressions'], {'Seal': .9})

    def test_empty_script_rejected_before_output(self):
        args = SimpleNamespace(model=__file__, text='  ', input=None, output=self.root/'empty')
        with self.assertRaisesRegex(ValueError, 'model'):
            speech(args)
        self.assertFalse(args.output.exists())

    def test_auto_lips_blend_and_pause_without_losing_closures(self):
        path = self.root / 'speech.json'
        cues = [dict(start=0, end=.3, value='C'), dict(start=.34, end=.6, value='D'),
                dict(start=1.2, end=1.5, value='A')]
        path.write_text(json.dumps({'schema': 'octorig.speech/1', 'mouthCues': cues}))
        config = {'blink': 'Blink', 'poses': {
            'X': {'jaw_degrees': -4, 'expressions': {'Relax': .9}},
            'C': {'jaw_degrees': 7, 'expressions': {'Wide': 1}},
            'D': {'jaw_degrees': 14, 'expressions': {'Wide': 0}},
            'A': {'jaw_degrees': -8, 'expressions': {'Seal': 1}}}}
        for rate in (24, 30, 60):
            frames = voice_frames(path, rate, config)
            edge = frames[round(.34 * rate) - 1]
            self.assertTrue(0 < edge['expressions']['Wide'] < 1)
            self.assertGreater(edge['jaw_degrees'], 7)
            self.assertAlmostEqual(frames[round(.8 * rate)]['jaw_degrees'], -4)
            self.assertAlmostEqual(frames[round(.8 * rate)]['expressions']['Relax'], .9)
            peaks = [i / rate for i, f in enumerate(frames) if f['expressions'].get('Blink') == 1]
            self.assertEqual(len(peaks), 1)
            self.assertAlmostEqual(peaks[0], .84, delta=1 / rate)
            self.assertEqual(frames[round(1.2 * rate)]['expressions'], {'Seal': 1})
            self.assertEqual(frames[-1]['expressions'], {'Relax': .9})

    def test_smoothing_cannot_hide_invalid_expression_weights(self):
        path = self.root / 'speech.json'
        cues = [dict(start=0, end=.05, value='C')]
        path.write_text(json.dumps({'schema': 'octorig.speech/1', 'mouthCues': cues}))
        for invalid in (1.01, -1, True, None, float('nan')):
            with self.assertRaises(ValueError):
                voice_frames(path, 30, {'poses': {'C': {'expressions': {'Wide': invalid}}}})

    def test_planted_leg_forward_projection(self):
        upper, lower = np.array([-.05, -.60]), np.array([.05, -.48])
        for shift, height in [(-.1, .05), (.14, .04), (0, .23), (0, 0)]:
            thigh, knee = planted_leg(upper, lower, shift, height)
            a, b = np.radians([thigh, thigh+knee])
            def rotate(segment, angle):
                c, s = np.cos(angle), np.sin(angle)
                return np.array([[c, -s], [s, c]]) @ segment
            np.testing.assert_allclose(rotate(upper, a) + rotate(lower, b),
                                       upper + lower + [shift, height], atol=1e-8)
        with self.assertRaisesRegex(ValueError, 'reach'):
            planted_leg(upper, lower, 0, -.2)

    def test_automatic_roles_need_unambiguous_limbs(self):
        def joint(x, z, *children, y=0):
            return SimpleNamespace(name='joint', head_local=SimpleNamespace(x=x, y=y, z=z),
                                   children=children, parent=None)

        def leg(side):
            return joint(side, 3, joint(side, 2, joint(side, 1, joint(side, 0, y=-1))))

        def arm(side):
            return joint(side, 5, joint(2*side, 5, joint(3*side, 5, joint(4*side, 5))))

        left = arm(1)
        chest = joint(0, 5, left, arm(-1), joint(0, 6, joint(0, 7)))
        hips = joint(0, 3, leg(-1), leg(1), chest)
        self.assertIs(humanoid([hips])['armL'], left.children[0])
        left.head_local.x = 0
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            humanoid([hips])
