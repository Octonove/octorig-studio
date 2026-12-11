"""Prepare a separate, portable copy of one pinned upstream Python package."""
import argparse
from pathlib import Path
import shutil
import subprocess

PACKAGES = {
    "TripoSR": ("tsr", "107cefdc244c39106fa830359024f6a2f1c78871"),
    "TripoSG": ("triposg", "fc5c40990181e2a756c4e0b1c2f4d6b5202faf8c"),
}


def prepare(engine, checkout, dest):
    package, revision = PACKAGES[engine]
    def git(*args):
        return subprocess.check_output(["git", "-C", checkout, *args], text=True).strip()
    if git("rev-parse", "HEAD") != revision or git("status", "--porcelain"):
        raise ValueError("Use a clean checkout at " + revision)
    dest.mkdir(parents=True, exist_ok=False)
    # Export tracked sources, excluding untracked files and any local Python cache.
    for relative in git("ls-files", "--", package, "LICENSE*").splitlines():
        src = checkout / relative
        target = dest / relative
        if src.is_symlink() or not src.is_file():
            raise ValueError("Expected a regular upstream file")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)

    def edit(name, before, after):
        p = dest / package / name
        data = p.read_text(encoding="utf-8")
        if data.count(before) != 1:
            raise ValueError(f"Unexpected upstream source in {name}")
        p.write_text(data.replace(before, after), encoding="utf-8")

    if package == "triposg":
        # The hierarchical decoder uses scikit-image. Only the flash path needs diso.
        edit("inference_utils.py", "from diso import DiffDMC\n", "")
        edit("inference_utils.py", "        dmc = DiffDMC(", "        from diso import DiffDMC\n        dmc = DiffDMC(")
        return
    edit("utils.py", "import rembg\n", "")
    edit("utils.py", "        image = rembg.remove(", "        import rembg\n        image = rembg.remove(")
    edit("system.py", 'torch.load(weight_path, map_location="cpu")',
         'torch.load(weight_path, map_location="cpu", weights_only=True)')
    edit("models/tokenizers/image.py", "from huggingface_hub import hf_hub_download", "import os")
    edit("models/tokenizers/image.py", """hf_hub_download(
                    repo_id=self.cfg.pretrained_model_name_or_path,
                    filename="config.json",
                )""", 'os.environ["OCTORIG_DINO_CONFIG"]')
    # Upstream expects z,y,x positions. scikit-image emits x,y,z in array order.
    edit("models/isosurface.py", "from torchmcubes import marching_cubes",
         'from skimage import measure\n\ndef marching_cubes(field, level):\n'
         '    v, f, _, _ = measure.marching_cubes(field.cpu().numpy(), level)\n'
         '    return torch.from_numpy(v[:, ::-1].copy()), torch.from_numpy(f.copy()).long()\n')


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", choices=PACKAGES)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    prepare(args.engine, args.checkout, args.destination)
