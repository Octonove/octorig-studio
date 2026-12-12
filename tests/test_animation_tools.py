import json
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
import numpy as np

from test_core import TEST_TMP
from octorig.face_math import voice_frames
from octorig.motion_presets import humanoid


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
