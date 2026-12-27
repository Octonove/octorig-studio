# Experimental reconstruction from one image

Use this for rough volumes and prototypes. A single view leaves the back,
hands and hidden surfaces uncertain. If you have a finished character GLB,
[start with that mesh](RIGGING.md). TRELLIS.2
is opt-in through its own runtime. The animation commands never invoke it.

The optional `from-image` command reconstructs one subject on your own machine.
It runs a separate Python process, with automatic Hub downloads disabled.
Your source image and generated files stay local. Model files and third-party
software are installed separately. No OctoRig account or metered API is used.

| Choose | What you get | Where to look closely |
| --- | --- | --- |
| TripoSR | Fast preview with vertex colours | Fingers, eyes, overlapping straps, side profile |
| TripoSG | A more detailed, untextured surface | Thin edges, separate parts, the invented back |
| TRELLIS.2 | UV-mapped mesh with embedded PBR textures | Small details, back, seams and triangle count |

Start with one full-body PNG, arms slightly out, visible feet and room around
the silhouette. Transparent backgrounds work best. For opaque inputs the
worker only removes a uniform outer border. Check `input.png` if a background
became a solid wall or a light-coloured edge disappeared. Photographs with
cluttered backgrounds need a separate cutout. Single-frame PNG, JPEG and
WebP inputs up to 32 MP and 8192 pixels per side are accepted.

## Prepare one optional engine

For TRELLIS.2, go directly to the [dedicated setup](#trellis2).

Work from the OctoRig repository root. Use a dedicated Python 3.11 environment
with a CUDA build of PyTorch suited to your hardware. Our Windows test used an
RTX 3090, torch 2.7.0+cu128 and torchvision 0.22.0+cu128. Install the matching
pair using the [PyTorch instructions](https://pytorch.org/get-started/previous-versions/).
The remaining packages used in the test were:

```console
python -m pip install numpy==1.26.4 scipy==1.17.1 pillow==11.3.0 trimesh==5.1.1 einops==0.8.2 omegaconf==2.4.0 scikit-image==0.25.2 transformers==4.51.3 huggingface-hub==0.36.2 imageio==2.38.1
```

For TripoSG also install:

```console
python -m pip install diffusers==0.35.0 safetensors==0.8.0 jaxtyping==0.3.11 typeguard==4.4.2
```

Only use code, local runtimes and weights that you trust. A runtime file selects
an executable and Python source. Offline flags prevent automatic Hub lookups
but cannot sandbox third-party code. The preparation tool checks the upstream
commit and clean tree and writes a separate compatibility copy with the original
license. The destination must be new.

### TripoSR

```console
git clone https://github.com/VAST-AI-Research/TripoSR .local/TripoSR
git -C .local/TripoSR checkout 107cefdc244c39106fa830359024f6a2f1c78871
python tools/prepare_image_runtime.py TripoSR .local/TripoSR .local/sr
```

Place these three files in a dedicated `.local/weights-sr` directory. Use
the original bytes. The first two come from [TripoSR on Hugging Face](https://huggingface.co/stabilityai/TripoSR/tree/5b521936b01fbe1890f6f9baed0254ab6351c04a).
Save [the DINO config](https://huggingface.co/facebook/dino-vitb16/resolve/main/config.json)
as `dino-config.json`. No separate DINO weights are needed.

Save the following as `.local/sr.json` with your **absolute** ML Python path.

```json
{
  "engine": "triposr",
  "python": "/absolute/path/to/ml/python",
  "software": "sr",
  "weights": "weights-sr",
  "sha256": {
    "config.yaml": "74ca708ce086bf68e97709ea6b3d91f14717921c04691e84043f0eb8fcc68e62",
    "dino-config.json": "b87c0270b97db085fd82cf114a761fd0f62ae7914fbd407c752a2260646b689c",
    "model.ckpt": "429e2c6b22a0923967459de24d67f05962b235f79cde6b032aa7ed2ffcd970ee"
  }
}
```

The portable copy uses scikit-image marching cubes instead of a compiled
torchmcubes extension, loads DINO configuration locally and restricts the
checkpoint loader to weights. The worker uses a 256 grid and 8192-point chunks.

### TripoSG

```console
git clone https://github.com/VAST-AI-Research/TripoSG .local/TripoSG
git -C .local/TripoSG checkout fc5c40990181e2a756c4e0b1c2f4d6b5202faf8c
python tools/prepare_image_runtime.py TripoSG .local/TripoSG .local/sg
```

Copy the JSON and safetensors files from [this TripoSG revision](https://huggingface.co/VAST-AI/TripoSG/tree/2c1c516d22d58db486a058d98d31bb6177344e06)
to `.local/weights-sg`, retaining all subdirectories. Keep downloader metadata
outside that directory. Save this as `.local/sg.json` with your Python path.

```json
{
  "python": "/absolute/path/to/ml/python",
  "software": "sg",
  "weights": "weights-sg",
  "engine": "triposg",
  "sha256": {
    "model_index.json": "750af638d10fc67a5f43d19ef0a0d1d3d446174e24b73bddd0a49226016c80c2",
    "feature_extractor_dinov2/preprocessor_config.json": "14e780d86fa1861f8751f868d7f45425b5feb55c38ca26f152ca5097ab30f828",
    "image_encoder_dinov2/config.json": "8ed81b0d5ffd2c8b2cecd7dc1326d3eefa409bc9d525537b6b2a3c70a992fd02",
    "image_encoder_dinov2/model.safetensors": "399fba97a95f22c36834418bc69373364a99af3a1153da1c0fb31db567c92e23",
    "scheduler/scheduler_config.json": "ea7c9b4d502dcaba97cd85291cfd7dbd3c6c82cbc4c775af5c6d9224864279c9",
    "transformer/config.json": "54ad779e68f9bc7303122cdf291f6db48dec7c67e41d28c05ac359daf914128a",
    "transformer/diffusion_pytorch_model.safetensors": "9192b5923f7b605b394192809aa2ceb73bf0f4009674d8e3b999b45bb97d4bf2",
    "vae/config.json": "2fb6ba9b364d42c9681879dca0f7edcb978f2db974a1ca4b15d28f9b15a5baed",
    "vae/diffusion_pytorch_model.safetensors": "a2e667c24927a5a35e5f19fcb4c75890e9399aa966b6db8131d7df733a750c8b"
  }
}
```

This route uses CUDA, FP16, seed 42, 50 steps, guidance 7 and hierarchical
decoding at depths 7 and 9. It skips the optional flash decoder, so it does
not need diso. Neither Tripo workflow invokes a separate background model or
the upstream example download scripts. The original licenses and model terms
still apply. Check them before sharing assets.

### TRELLIS.2

Use a separate environment for [TRELLIS.2](https://github.com/microsoft/TRELLIS.2/tree/75fbf0183001ed9876c8dbb35de6b68552ee08bd).
This route needs CUDA, the native extensions (including CuMesh, FlexGEMM and
o-voxel) and a Transformers build with DINOv3 support. The Windows setup used
Python 3.11, PyTorch 2.7.0+cu128, Transformers 4.57.1, xFormers 0.0.30 and
Triton Windows 3.3.1.post21 on an RTX 3090. The Tripo preparation script and
package pins above apply only to TripoSR and TripoSG.

Prepare these directories under `.local/weights` before running offline.
Keep the upstream filenames and check the files against their trusted sources.

- [microsoft/TRELLIS.2-4B](https://huggingface.co/microsoft/TRELLIS.2-4B/tree/af44b45f2e35a493886929c6d786e563ec68364d)
  contains `pipeline.json`. Read `args.models` and include the JSON and
  safetensors pair for each local `ckpts/` entry used by your resolution.
- [microsoft/TRELLIS-image-large](https://huggingface.co/microsoft/TRELLIS-image-large/tree/25e0d31ffbebe4b5a97464dd851910efc3002d96)
  supplies the shared sparse decoder pair referenced by that pipeline.
- [facebook/dinov3-vitl16-pretrain-lvd1689m](https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m)
  needs `config.json` and `model.safetensors`. Obtain access from the publisher
  before downloading. Keep credentials and weights outside version control.

Run this once from the repository root with the prepared environment active
and the TRELLIS.2 checkout at `.local/TRELLIS.2`. This records the trusted
files for future checks. Investigate any change before updating hashes.

```python
import sys
from pathlib import Path
from octorig.jobs import save_json, sha256

weights = Path(".local/weights")
manifest = {p.relative_to(weights).as_posix(): sha256(p)
            for p in weights.rglob("*") if p.is_file()}
save_json(".local/trellis2.json", dict(engine="trellis2", python=sys.executable,
          software="TRELLIS.2", weights="weights", resolution=1024, sha256=manifest))
```

Use a cutout or a flat border. OctoRig centres it on black and runs a single
view with seed 42. A resolution of 1024 (default) yields 4096 px colour and
metallic/roughness maps. Choose 512 for 2048 px maps. Only the matching flow
models are loaded. The exporter remeshes with a target of 500,000 triangles.
The topology report joins vertices at texture seams on a temporary copy.
Inspect the hidden side, simplify as needed and review before rigging.

## Generate, inspect, then decide

```console
python -m octorig from-image --runtime .local/sr.json --input character.png --job jobs/preview
python -m octorig inspect jobs/preview/mesh.glb
python -m octorig from-image --runtime .local/sg.json --input character.png --job jobs/detail
python -m octorig from-image --runtime .local/trellis2.json --input character.png --job jobs/textured
```

Use a fresh job directory each time. Relative paths inside each JSON file
are resolved against that file. Optional `dependencies` can be a path or an
ordered list of extra Python package directories. The command checks the entire
weights directory against the supplied manifest before loading any model.

Open `mesh.glb` in the [local viewer](RIGGING.md#check-a-glb).
Check the silhouette from four sides, finger separation, shoulder clearance
and connected components. The command reports the number of connected bodies,
whether the surface is watertight and whether face winding is consistent.
Inspect every extra part before rigging. The mesh is never silently repaired.
These checks alone cannot establish anatomical quality.
TripoSR colours require a viewer with vertex colour support. TripoSG supplies
geometry only. TRELLIS.2 embeds textures. All three produce static meshes. If the mesh
is suitable and the character stands on two legs, [`octorig rig`](RIGGING.md)
gives it a skeleton and six actions in seconds. For other bodies,
[configure UniRig](RIGGING.md#predict-the-skeleton-with-unirig) and
pass the mesh to `infer skeleton` with a **different job directory**. Review and
approve that skeleton before skinning. Local logs, input paths and outputs
belong in your private job folder.
