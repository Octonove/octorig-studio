import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from octorig.from_image import DINO, TRELLIS, from_image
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

    def trellis_runtime(self):
        backend = self.root / "trellis2/pipelines/trellis2_image_to_3d.py"
        backend.parent.mkdir(parents=True)
        backend.touch()
        pipeline = self.weights / TRELLIS
        encoder = self.weights / DINO
        encoder.mkdir(parents=True)
        (encoder / "config.json").touch()
        (encoder / "model.safetensors").touch()
        models = {}
        for key in ("sparse_structure_decoder", "sparse_structure_flow_model",
                    "shape_slat_decoder", "tex_slat_decoder",
                    "shape_slat_flow_model_1024", "tex_slat_flow_model_1024"):
            shared = key == "sparse_structure_decoder"
            models[key] = ("microsoft/TRELLIS-image-large/" if shared else "") + "ckpts/" + key
            base = (self.weights if shared else pipeline) / models[key]
            base.parent.mkdir(parents=True, exist_ok=True)
            for ext in (".json", ".safetensors"):
                base.with_suffix(ext).touch()
        save_json(pipeline / "pipeline.json", {"args": {"models": models}})
        self.cfg.update(engine="trellis2", dependencies=["tsr", "."],
                        sha256={p.relative_to(self.weights).as_posix(): sha256(p)
                                for p in self.weights.rglob("*") if p.is_file()})
        save_json(self.runtime, self.cfg)

    def test_trellis_rejects_missing_resolution_and_bad_paths_before_job(self):
        self.trellis_runtime()
        for overrides, error in (({"resolution": 512}, "model path"),
                                 ({"resolution": 768}, "resolution"),
                                 ({"dependencies": ["tsr", "absent"]}, "dependencies")):
            with self.subTest(overrides=overrides):
                save_json(self.runtime, dict(self.cfg, **overrides))
                with self.assertRaisesRegex(ValueError, error):
                    self.run_image()
                self.assertFalse(self.job.exists())

    def test_trellis_missing_pair_even_with_matching_hashes(self):
        self.trellis_runtime()
        name = TRELLIS + "/ckpts/tex_slat_decoder.safetensors"
        (self.weights / name).unlink()
        del self.cfg["sha256"][name]
        save_json(self.runtime, self.cfg)
        with self.assertRaisesRegex(ValueError, "Missing TRELLIS.2 checkpoint"):
            self.run_image()
        self.assertFalse(self.job.exists())

    def test_trellis_requires_textures(self):
        self.trellis_runtime()
        def plain_mesh(args, **kw):
            self.assertEqual(kw["env"]["HF_HUB_OFFLINE"], "1")
            self.assertIn("-I", args)
            self.assertEqual(load_job(self.job)["config"]["dependencies"],
                             [str(self.root / "tsr"), str(self.root)])
            fixture(self.job / "mesh.glb", nodes=[{}, {"mesh": 0}], skins=[], animations=[],
                    meshes=[{"primitives": [{"attributes": {"POSITION": 0}}]}])
            return type("Done", (), {"returncode": 0})
        with patch("subprocess.run", side_effect=plain_mesh), self.assertRaisesRegex(ValueError, "textures"):
            self.run_image()
        self.assertEqual(load_job(self.job)["status"], "failed")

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
