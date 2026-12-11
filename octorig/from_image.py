"""Bring a local, single-subject image into the static GLB review stage."""
import json
from pathlib import Path
import sys

ENGINES = {"triposr": "tsr/system.py", "triposg": "triposg/pipelines/pipeline_triposg.py"}


def from_image(runtime, source, job):
    from .glb import GLB, AssetError
    from .jobs import new_job, load_job, save_json, sha256
    from .unirig import _run

    config = Path(runtime).resolve()
    cfg = json.loads(config.read_text(encoding="utf-8"))
    if not isinstance(cfg, dict) or not isinstance(cfg.get("engine"), str) or cfg["engine"] not in ENGINES:
        raise ValueError("Expected a triposr or triposg runtime")
    engine = cfg["engine"]
    for key in ("python", "software", "weights", "dependencies"):
        if key == "dependencies" and key not in cfg:
            continue
        if not isinstance(cfg.get(key), str) or not cfg[key].strip():
            raise ValueError("Missing runtime path: " + key)
        path = (config.parent / cfg[key]).resolve()
        if not (path.is_file() if key == "python" else path.is_dir()):
            raise ValueError("Missing " + key)
        cfg[key] = str(path)
    if not (Path(cfg["software"]) / ENGINES[engine]).is_file():
        raise ValueError("Missing image backend")
    source = Path(source).resolve()
    if source.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise ValueError("Use PNG, JPEG or WebP")
    weights = Path(cfg["weights"])
    expected = cfg.get("sha256")
    if not isinstance(expected, dict) or not expected:
        raise ValueError("Missing weight manifest")
    files = {p.relative_to(weights).as_posix(): p for p in weights.rglob("*") if p.is_file()}
    required = {"config.yaml", "model.ckpt", "dino-config.json"} if engine == "triposr" else {"model_index.json"}
    if not required <= files.keys() or files.keys() != expected.keys():
        raise ValueError("Unexpected model files")
    for name, path in files.items():
        if not path.resolve().is_relative_to(weights) or sha256(path) != expected[name]:
            raise ValueError("Model checksum mismatch: " + name)
    root = new_job(job, source, cfg)
    out = root / "mesh.glb"
    _run(root, engine, [cfg["python"], "-I", "-B", Path(__file__).resolve()], out)
    record = load_job(root, verify_source=True)
    try:
        validation = GLB(out).validate()
        if not validation["valid"] or not validation["triangles"] or validation["bones"]:
            raise AssetError("Invalid static mesh: " + ", ".join(validation["errors"]))
        geometry = json.loads((root / "geometry.json").read_text(encoding="utf-8"))
        if not isinstance(geometry, dict) or not isinstance(geometry.get("components"), int) or geometry["components"] < 1:
            raise ValueError("Incomplete geometry report")
    except (OSError, ValueError, RuntimeError, KeyError, IndexError) as exc:
        record.update(status="failed", error=str(exc))
        save_json(root / "job.json", record)
        raise
    record.update(status="mesh_ready", mesh=out.name, validation=validation, geometry=geometry)
    save_json(root / "job.json", record)
    return dict(status="mesh_ready", output=str(out), engine=engine, geometry=geometry,
                sha256=record["steps"][-1]["output"]["sha256"], **validation)


def generate():
    import os
    record = json.loads(Path("job.json").read_text(encoding="utf-8"))
    cfg = record["config"]
    if "dependencies" in cfg:
        sys.path.insert(0, cfg["dependencies"])
    sys.path.insert(0, cfg["software"])
    import torch
    import numpy as np
    from PIL import Image, ImageOps

    sr = cfg["engine"] == "triposr"
    with Image.open(record["source"], formats=("PNG", "JPEG", "WEBP")) as raw:
        if max(raw.size) > 8192 or raw.width * raw.height > 32000000 or raw.n_frames > 1:
            raise ValueError("Expected a single image up to 32 MP")
        rgba = ImageOps.exif_transpose(raw).convert("RGBA")
    rgba.thumbnail((3072, 3072), Image.Resampling.LANCZOS)
    if rgba.getextrema()[3] == (255, 255):
        # Only remove a flat border connected to the outside. Preserve interior colours.
        from scipy.ndimage import binary_fill_holes
        rgb = np.asarray(rgba)[:, :, :3]
        border = np.concatenate((rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]))
        bg = np.median(border, axis=0).astype(np.int16)
        if np.max(np.abs(border - bg)) <= 10:
            body = np.max(np.abs(rgb - bg), axis=2) > 14
            rgba.putalpha(Image.fromarray(binary_fill_holes(body)))
    box = rgba.getbbox()
    if not box:
        raise ValueError("Empty alpha channel")
    rgba = rgba.crop(box)
    side = round(max(rgba.size) / (0.85 if sr else 1 / 1.2))
    image = Image.new("RGB", (side, side), (128 if sr else 255,) * 3)
    image.paste(rgba, ((side - rgba.width) // 2, (side - rgba.height) // 2), rgba)
    image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    image.save("input.png")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    with torch.no_grad():
        if sr:
            os.environ["OCTORIG_DINO_CONFIG"] = str(Path(cfg["weights"]) / "dino-config.json")
            from tsr.system import TSR
            from tsr.utils import to_gradio_3d_orientation
            model = TSR.from_pretrained(cfg["weights"], "config.yaml", "model.ckpt").to(device).eval()
            model.renderer.set_chunk_size(8192)
            codes = model([image], device=device)
            mesh = model.extract_mesh(codes, has_vertex_color=True)[0]
            to_gradio_3d_orientation(mesh)
            mesh.apply_transform(np.diag([-1., 1., -1., 1.]))
        else:
            if device != "cuda":
                raise RuntimeError("TripoSG requires CUDA")
            from triposg.pipelines.pipeline_triposg import TripoSGPipeline
            pipe = TripoSGPipeline.from_pretrained(cfg["weights"], local_files_only=True,
                                                    use_safetensors=True).to(device, torch.float16)
            result = pipe(image=image, generator=torch.Generator(device=device).manual_seed(42),
                          num_inference_steps=50, guidance_scale=7.0, use_flash_decoder=False,
                          dense_octree_depth=7, hierarchical_octree_depth=9)
            mesh = result.meshes[0]
    if mesh.is_empty or not np.isfinite(mesh.vertices).all():
        raise ValueError("Reconstruction has no usable surface")
    if mesh.volume < 0:
        mesh.invert()
    geometry = {"components": int(mesh.body_count), "watertight": bool(mesh.is_watertight),
                "consistent_winding": bool(mesh.is_winding_consistent)}
    Path("geometry.json").write_text(json.dumps(geometry), encoding="utf-8")
    mesh.export("mesh.glb", include_normals=True)
    if device == "cuda":
        print("Peak torch allocated bytes:", torch.cuda.max_memory_allocated())


if __name__ == "__main__":
    generate()
