import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from octorig.from_image import from_image
from octorig.jobs import load_job, save_json, sha256
from test_core import fixture, TEST_TMP


class ImageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=TEST_TMP)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.job = self.root / "model"
        self.runtime = self.root / "image.json"
        self.source = self.root / "subject 'a'.PNG"
        self.source.write_bytes(b"decoded only by the external worker")
        (self.root / "tsr").mkdir()
        (self.root / "tsr/system.py").touch()
        self.weights = self.root / "weights"
        self.weights.mkdir()
        for name in ["config.yaml", "model.ckpt", "dino-config.json"]:
            (self.weights / name).touch()
        self.cfg = dict(python=sys.executable, engine="triposr", weights="weights",
                        software=".", sha256={p.name: sha256(p) for p in self.weights.iterdir()})
        save_json(self.runtime, self.cfg)

    def run_image(self):
        return from_image(self.runtime, self.source, self.job)

    def test_checksum_mismatch_stops_before_execution(self):
        (self.weights / "model.ckpt").write_bytes(b"corrupted")
        with patch("subprocess.run") as process, self.assertRaisesRegex(ValueError, "checksum"):
            self.run_image()
        process.assert_not_called()
        self.assertFalse(self.job.exists())

    def test_unknown_file_is_not_loaded(self):
        (self.weights / "extra.py").touch()
        with self.assertRaisesRegex(ValueError, "Unexpected model"):
            self.run_image()

    def test_worker_error_leaves_failed_job(self):
        with patch("subprocess.run") as process:
            process.return_value.returncode = 1
            with self.assertRaisesRegex(RuntimeError, "valid output"):
                self.run_image()
        self.assertEqual(load_job(self.job)["status"], "failed")

    def test_corrupt_mesh_never_ready(self):
        def corrupt(*args, **kw):
            (self.job / "mesh.glb").write_bytes(b"not a GLB")
            return type("Done", (), {"returncode": 0})
        with patch("subprocess.run", side_effect=corrupt), self.assertRaises(ValueError):
            self.run_image()
        self.assertEqual(load_job(self.job)["status"], "failed")

    def test_static_mesh_ready_and_no_overwrite(self):
        def static(args, **kw):
            self.assertEqual(Path(kw["cwd"]), self.job)
            self.assertEqual(kw["env"]["HF_HUB_OFFLINE"], "1")
            self.assertIn("-I", args)
            save_json(self.job / "geometry.json", dict(components=1, watertight=False, consistent_winding=True))
            fixture(self.job / "mesh.glb", nodes=[{}, {"mesh": 0}], skins=[], animations=[],
                    meshes=[{"primitives": [{"attributes": {"POSITION": 0}}]}])
            return type("Done", (), {"returncode": 0})
        with patch("subprocess.run", side_effect=static) as process:
            result = self.run_image()
            self.assertEqual(result["triangles"], 1)
            self.assertFalse(result["geometry"]["watertight"])
            self.assertEqual(result["sha256"], sha256(self.job / "mesh.glb"))
            self.assertEqual(load_job(self.job, True)["status"], "mesh_ready")
            with self.assertRaisesRegex(ValueError, "new or empty"):
                self.run_image()
            process.assert_called_once()
