"""Bring a local, single-subject image into the static GLB review stage."""
import json
from pathlib import Path
import sys

ENGINES = {
    "triposr": "tsr/system.py",
    "triposg": "triposg/pipelines/pipeline_triposg.py",
    "trellis2": "trellis2/pipelines/trellis2_image_to_3d.py",
}
TRELLIS = "microsoft/TRELLIS.2-4B"
DINO = "facebook/dinov3-vitl16-pretrain-lvd1689m"


def trellis_spec(cfg):
    weights = Path(cfg["weights"])
    size = str(cfg.get("resolution", 1024))
    if size not in ("512", "1024"):
        raise ValueError("TRELLIS.2 resolution must be 512 or 1024")
    spec = json.loads((weights / TRELLIS / "pipeline.json").read_bytes())["args"]
    paths = {}
    for key in ("sparse_structure_decoder", "sparse_structure_flow_model",
                "shape_slat_decoder", "tex_slat_decoder",
                "shape_slat_flow_model_" + size, "tex_slat_flow_model_" + size):
        prefix = spec["models"].get(key)
        if not isinstance(prefix, str) or not prefix.startswith(("ckpts/", "microsoft/TRELLIS-image-large/ckpts/")):
            raise ValueError("Invalid TRELLIS.2 model path: " + key)
        rel = TRELLIS + "/" + prefix if prefix.startswith("ckpts/") else prefix
        if not all(rel + ext in cfg["sha256"] for ext in (".json", ".safetensors")):
            raise ValueError("Missing TRELLIS.2 checkpoint: " + key)
        paths[key] = str(weights / rel)
    return spec, paths, size


def trellis_mesh(cfg, image):
    import os
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("TRELLIS.2 requires CUDA")
    if sys.platform == "win32":
        from importlib.util import find_spec
        module = find_spec("triton")
        if module is None or not module.origin:
            raise RuntimeError("TRELLIS.2 on Windows requires Triton")
        triton = Path(module.origin).parent
        cc = triton / "runtime/tcc/tcc.exe"
        if cc.is_file():
            os.environ["CC"] = str(cc)
            os.environ["CUDA_PATH"] = str(triton / "backends/nvidia")
        os.environ["ATTN_BACKEND"] = "xformers"
        os.environ["FLEX_GEMM_AUTOSAVE_AUTOTUNE_CACHE"] = "0"
        from flex_gemm.ops import spconv
        from trellis2.modules.sparse.conv import config
        # The Windows Triton Split-K kernel fails to compile with bias=None.
        config.FLEX_GEMM_ALGO = spconv.Algorithm.MASKED_IMPLICIT_GEMM
    from trellis2 import models
    from trellis2.modules.image_feature_extractor import DinoV3FeatureExtractor
    from trellis2.pipelines import Trellis2ImageTo3DPipeline, samplers
    from o_voxel.postprocess import to_glb

    spec, paths, size = trellis_spec(cfg)
    encoder = DinoV3FeatureExtractor(str(Path(cfg["weights"]) / DINO))
    args = {"models": {k: models.from_pretrained(v) for k, v in paths.items()},
            "image_cond_model": encoder, "low_vram": True, "default_pipeline_type": size}
    for stage in ("sparse_structure", "shape_slat", "tex_slat"):
        key = stage + "_sampler"
        sampler = spec[key]
        args[key] = getattr(samplers, sampler["name"])(**sampler["args"])
        args[key + "_params"] = sampler["params"]
    for key in ("shape_slat_normalization", "tex_slat_normalization"):
        args[key] = spec[key]
    pipe = Trellis2ImageTo3DPipeline(**args)
    pipe.cuda()
    with torch.inference_mode():
        mesh = pipe.run(image, seed=42, preprocess_image=False, pipeline_type=size)[0]
        return to_glb(vertices=mesh.vertices, faces=mesh.faces, attr_volume=mesh.attrs,
                      coords=mesh.coords, attr_layout=mesh.layout, voxel_size=mesh.voxel_size,
                      aabb=[[-.5] * 3, [.5] * 3], decimation_target=500000,
                      texture_size=int(size) * 4, remesh=True)


def from_image(runtime, source, job):
    from .glb import GLB, AssetError
    from .jobs import new_job, load_job, save_json, sha256
    from .unirig import _run

    config = Path(runtime).resolve()
    cfg = json.loads(config.read_text(encoding="utf-8"))
    if not isinstance(cfg, dict) or not isinstance(cfg.get("engine"), str) or cfg["engine"] not in ENGINES:
        raise ValueError("Expected an image runtime: " + ", ".join(ENGINES))
    engine = cfg["engine"]

    def runtime_path(key, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Missing runtime path: " + key)
        path = (config.parent / value).resolve()
        if not (path.is_file() if key == "python" else path.is_dir()):
            raise ValueError("Missing " + key)
        return str(path)

    for key in ("python", "software", "weights"):
        cfg[key] = runtime_path(key, cfg.get(key))
    deps = cfg.get("dependencies", [])
    if not isinstance(deps, list):
        deps = [deps]
    cfg["dependencies"] = [runtime_path("dependencies", d) for d in deps]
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
    required = {
        "triposr": {"config.yaml", "model.ckpt", "dino-config.json"},
        "triposg": {"model_index.json"},
        "trellis2": {TRELLIS + "/pipeline.json", DINO + "/config.json", DINO + "/model.safetensors"},
    }[engine]
    if not required <= files.keys() or files.keys() != expected.keys():
        raise ValueError("Unexpected model files")
    for name, path in files.items():
        if not path.resolve().is_relative_to(weights) or sha256(path) != expected[name]:
            raise ValueError("Model checksum mismatch: " + name)
    if engine == "trellis2":
        trellis_spec(cfg)
    root = new_job(job, source, cfg)
    out = root / "mesh.glb"
    _run(root, engine, [cfg["python"], "-I", "-B", Path(__file__).resolve()], out)
    record = load_job(root, verify_source=True)
    try:
        asset = GLB(out)
        validation = asset.validate()
        if not validation["valid"] or not validation["triangles"] or validation["bones"]:
            raise AssetError("Invalid static mesh: " + ", ".join(validation["errors"]))
        if engine == "trellis2":
            try:
                primitive = asset.doc["meshes"][0]["primitives"][0]
                uv = asset.accessor(primitive["attributes"]["TEXCOORD_0"])
                material = asset.doc["materials"][primitive["material"]]
                if uv.shape != (validation["vertices"], 2):
                    raise AssetError("Invalid TRELLIS.2 UV coordinates")
                for channel in ("baseColorTexture", "metallicRoughnessTexture"):
                    index = material["pbrMetallicRoughness"][channel]["index"]
                    image = asset.doc["textures"][index]["source"]
                    view = asset.doc["images"][image]["bufferView"]
                    if not asset._view(view)[2]:
                        raise AssetError("Empty TRELLIS.2 texture")
            except (KeyError, IndexError, TypeError) as exc:
                raise AssetError("Missing TRELLIS.2 textures or UV coordinates") from exc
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
    sys.path[:0] = [cfg["software"], *cfg["dependencies"]]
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
    trellis = cfg["engine"] == "trellis2"
    if trellis and rgba.getextrema()[3] == (255, 255):
        raise ValueError("TRELLIS.2 needs transparency or a flat background")
    rgba = rgba.crop(box)
    padding, background = {"trellis2": (1, 0), "triposr": (0.85, 128), "triposg": (1 / 1.2, 255)}[cfg["engine"]]
    side = round(max(rgba.size) / padding)
    image = Image.new("RGB", (side, side), (background,) * 3)
    image.paste(rgba, ((side - rgba.width) // 2, (side - rgba.height) // 2), rgba)
    image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    image.save("input.png")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    with torch.no_grad():
        if trellis:
            mesh = trellis_mesh(cfg, image)
        elif sr:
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
    surface = mesh
    if trellis:
        # UV seams duplicate positions. Weld only the topology probe, never the export.
        surface = mesh.copy()
        surface.merge_vertices(merge_tex=True, merge_norm=True)
    geometry = {"components": int(surface.body_count), "watertight": bool(surface.is_watertight),
                "consistent_winding": bool(surface.is_winding_consistent)}
    Path("geometry.json").write_text(json.dumps(geometry), encoding="utf-8")
    mesh.export("mesh.glb", include_normals=True)
    if device == "cuda":
        print("Peak torch allocated bytes:", torch.cuda.max_memory_allocated())


if __name__ == "__main__":
    generate()
