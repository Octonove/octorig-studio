from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from test_core import TEST_TMP
from octorig import estudio
from octorig.cli import main


class TalkTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=TEST_TMP)
        self.root = Path(self.tmp.name)
        self.motor = self.root / 'motor'
        (self.motor / 'node_modules' / 'three').mkdir(parents=True)
        (self.motor / 'mcp.js').touch()
        self.env = patch.dict('os.environ', {'OCTORIG_OCTOLUZ': str(self.motor)})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def run_cli(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = main(['talk', str(self.root / 'Hero one.glb'), str(self.root / 'line.mp3'),
                         '--text', 'Hi, "you"', '--output', str(self.root / 'out'), *args])
        return code, out.getvalue(), err.getvalue()

    def test_missing_tools_are_named(self):
        for missing, message in (('node', 'Node.js'), ('ffmpeg', 'FFmpeg')):
            with patch.object(estudio.shutil, 'which', lambda x: None if x == missing else x):
                code, _, err = self.run_cli()
            self.assertEqual(code, 2)
            self.assertIn(message, err)
        with patch.object(estudio.shutil, 'which', lambda x: x), patch.object(estudio, 'find_spec', lambda x: None):
            self.assertIn('pip install', self.run_cli()[2])
        (self.motor / 'node_modules' / 'three').rmdir()
        with patch.object(estudio.shutil, 'which', lambda x: x):
            self.assertIn('npm ci', self.run_cli()[2])

    def test_results_are_named_after_the_character(self):
        seen = {}

        def engine(argv, **options):
            seen.update(json.loads(Path(argv[3][1:]).read_text(encoding='utf-8')))
            take = self.root / 'take'
            take.mkdir()
            (take / 'x.mp4').write_bytes(b'video')
            (take / 'y.glb').write_bytes(b'glb')
            Path(argv[4]).write_text(json.dumps({'video': str(take / 'x.mp4'), 'glb': str(take / 'y.glb'), 'record': 'r', 'warnings': []}), encoding='utf-8')
            return 0
        with patch.object(estudio.shutil, 'which', lambda x: x), patch.object(estudio, 'find_spec', lambda x: x), patch.object(estudio.subprocess, 'call', engine):
            code, out, _ = self.run_cli('--lang', 'es', '--height', '1.6', '--mood', 'calm')
        self.assertEqual(code, 0)
        self.assertEqual((seen['text'], seen['lang'], seen['height'], seen['mood'], seen['video']), ('Hi, "you"', 'es', 1.6, 'calm', True))
        result = json.loads(out)
        self.assertEqual(Path(result['video']), (self.root / 'out' / 'Hero one-talk.mp4').resolve())
        self.assertEqual((self.root / 'out' / 'Hero one-talk.glb').read_bytes(), b'glb')

    def test_a_static_character_gets_a_skeleton_and_actions(self):
        seen = {}

        def engine(argv, **options):
            seen.update(json.loads(Path(argv[3][1:]).read_text(encoding='utf-8')), tool=argv[2])
            (self.root / 'x.glb').write_bytes(b'glb')
            Path(argv[4]).write_text(json.dumps({'glb': str(self.root / 'x.glb'), 'bones': 52, 'clips': ['run']}), encoding='utf-8')
            return 0
        out = io.StringIO()
        with patch.object(estudio.shutil, 'which', lambda x: x), patch.object(estudio.subprocess, 'call', engine), redirect_stdout(out):
            code = main(['rig', str(self.root / 'Hero one.glb'), '--actions', 'run', '--output', str(self.root / 'out')])
        self.assertEqual((code, seen['tool'], seen['actions']), (0, 'octorig_rig', ['run']))
        self.assertEqual(Path(json.loads(out.getvalue())['glb']), (self.root / 'out' / 'Hero one-rigged.glb').resolve())
        self.assertEqual((self.root / 'out' / 'Hero one-rigged.glb').read_bytes(), b'glb')

    def test_a_face_can_be_marked_by_hand(self):
        seen = {}
        tools = patch.multiple(estudio, find_spec=lambda x: x)

        def view(argv, **options):
            Path(argv[3]).write_bytes(b'png')
            return estudio.subprocess.CompletedProcess(argv, 0, 'a' * 64 + '\n', '')

        def engine(argv, **options):
            seen.update(json.loads(Path(argv[3][1:]).read_text(encoding='utf-8')))
            return 3
        with tools, patch.object(estudio.shutil, 'which', lambda x: x), patch.object(estudio.subprocess, 'run', view), \
                patch.object(estudio.subprocess, 'call', engine):
            code, _, err = self.run_cli()
            self.assertEqual(code, 2)
            self.assertIn('--face', err)
            self.assertNotIn('guide', seen)
            self.assertEqual((self.root / 'out' / 'Hero one-face.png').read_bytes(), b'png')
            self.run_cli('--face', '10,20', '30,20', '20,40')
        self.assertEqual(seen['guide'], {'hash': 'a' * 64, 'ojos': [[10, 20], [30, 20]], 'boca': [20, 40]})

    def test_engine_failure_is_an_error(self):
        with patch.object(estudio.shutil, 'which', lambda x: x), patch.object(estudio, 'find_spec', lambda x: x), patch.object(estudio.subprocess, 'call', lambda *a, **k: 1):
            code, _, err = self.run_cli()
        self.assertEqual(code, 2)
        self.assertIn('could not be animated', err)


if __name__ == '__main__':
    unittest.main()
