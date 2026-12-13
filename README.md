# OctoRig Studio

Turn a character GLB into editable Blender animation. Start with a rigged
humanoid or prepare a static model from a tool such as Magnific for UniRig.
Inspect the exported clips locally in your browser. The core workflow runs
on your machine without an OctoRig account or a paid generation service.

## Lucio takes on a training dummy

[![Lucio smirks, jumps over a barrel and faces a spring-loaded training dummy. Open the full scene with English audio.](docs/media/lucio.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)

**[Best of Three · English audio · 21 seconds · MP4](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)**

Watch the moment Lucio says “Hey!” and the pause before he asks for a rematch.
We reused the Brawliseum character and its movement clips. OctoRig sampled
those clips and baked the facial performance. We directed Ryan in Qwen3-TTS
on a local GPU, estimated mouth shapes with Rhubarb and adjusted them by hand
for the close-ups. The choreography, mechanical opponent, lighting, cameras
and final mix are specific to this scene. Blender rendered the 15 shots.

**[Try the voice workflow](docs/FACE.md#direct-a-local-voice)** · Install
`.[voice]`, download the Qwen3-TTS CustomVoice weights and unpack Rhubarb.
Generate a line and its mouth timings before you have a model. To animate
your own face, use named mouth shapes or a configured Blender jaw.

## Animate a rigged GLB

[![The orc shifts his weight to wave, runs in place and lands a jump on a stone platform.](docs/media/orc-actions.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/orc-actions.mp4)

**[Watch all three actions at 30 fps · silent MP4](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/orc-actions.mp4)** · [Timing and ground speed](docs/BODY.md#six-actions-for-simple-humanoids)

One 52-bone rig, three built-in actions. Watch the wrist turn after the
elbow rises, the heels lift as the feet roll forward, and the knees bend
to take the landing. The running clip stays in place. The floor moves
beneath it in this render. Blender Cycles adds the set, lighting and
volume-preserving skinning.

After [installing the tools](#install-the-python-tools), supply a compatible
rigged `hero.glb`, the full path to Blender and an unused output directory.
The character assets are private. The motion presets ship with OctoRig.

```console
python -m octorig animate --blender "BLENDER" --input hero.glb --actions idle wave run jump punch approach --output jobs/hero
python -m octorig inspect jobs/hero/body-motion.glb
```

Open `jobs/hero/body-motion.blend` for editing. The exported GLB has separate
clips. [Check the skeleton requirements](docs/BODY.md) first. For rigs with
different joint layouts, supply a pose profile or transfer an existing clip.

### Starting with a static model

```console
python -m octorig prepare --blender "BLENDER" --input original.glb --triangles 40000 --output jobs/lighter.glb
```

This creates a centered copy three Blender units tall. The triangle target
is optional and approximate. Inspect the face, fingers, UV seams and material
slots before [predicting a skeleton](#configure-automatic-rigging). On the orc
the copy went from 499,964 to 40,000 triangles, retaining three embedded
texture images. The animation above uses the separate 140,000-triangle rig.

## See it in action

| Facial performance | Body performance |
|:---:|:---:|
| ![Animated close-up of an orc showing facial expressions and jaw movement](docs/media/orc-facial.gif) | ![Animated full-body orc performing a roar and a ground strike](docs/media/orc-body.gif) |

This character showcases a workflow behind OctoRig. Its body skeleton and
skinning were generated with OctoRig and UniRig, then animated in Blender with
custom scripts. The facial close-up is a **separate bust** with a custom jaw
rig and expressions built in Blender. The techniques from those scripts have
been adapted into OctoRig's configurable body and facial tools. Character
modeling, materials, lighting and rendering were separate steps; these clips
are not the result of a one-click animation tool.

### Two characters from Brawliseum

[![Ayame turns with a fan on the left as Balam leaps and lands on the right](docs/media/brawliseum-motion.gif)](https://invokard.com/tools/octorig)

Watch Ayame's wrists as she sweeps her fan, then Balam's knees as he lands.
[Watch the full comparison with the orc and sound](https://invokard.com/tools/octorig).

The rigs and choreography come from Brawliseum. We used **OctoRig** to inspect
each character's mesh, skeleton, skin weights and embedded animation clips.
Here is what `python -m octorig inspect` reported for each GLB.

| Character | Vertices | Triangles | Bones | Clips in file | Validation |
|:--|--:|--:|--:|--:|:--|
| Ayame | 21,270 | 15,593 | 51 | 27 | Passed |
| Balam | 22,207 | 17,042 | 51 | 27 | Passed |

For this check we decoded the Meshopt geometry and converted WebP textures
to PNG in temporary, self-contained GLBs. The game adds movement at runtime.
The inspector checks the file. To judge timing and foot contact, play the
clip at normal speed.

[Run the same check on the included Wave sample](#install-the-python-tools).
The character previews are covered by [the media terms](MEDIA_LICENSE.md).
Their models, textures and game code stay private.

## What is included

- Rigging in stages. Predict a skeleton with UniRig, review it and approve
  its hash before computing skin weights. This requires a separate ML
  environment and checkpoints.
- [Body animation](docs/BODY.md) with six editable humanoid actions or
  custom bone and pose profiles.
- [Local voice direction](docs/FACE.md#direct-a-local-voice) with a preset speaker,
  timed lines and per-line acting instructions. Optional Qwen3-TTS and Rhubarb.
- [Facial controls](docs/FACE.md) with jaw landmarks, expression shapes,
  WAV-driven jaw motion and automatic mouth timing via optional local tools.
- [Retargeting](docs/RETARGET.md) for identical skeletons or explicitly
  mapped compatible joints.
- GLB inspection, comparison and a local viewer for existing animations.
- **Experimental** [single-image reconstruction](docs/FROM_IMAGE.md).
  TRELLIS.2, TripoSR and TripoSG are optional external engines for static
  prototypes. No weights or project models are bundled.

**Review before use.** Foot contact, finger placement, skin deformation and
expressions need an artist's eye. The [speech command](docs/FACE.md#automatic-mouth-timing)
uses Piper's phoneme durations or Rhubarb's estimates from a recording
or a Qwen3-TTS take. To combine speech with footsteps and a hand gesture, apply
the resulting cues to the Blender file with the `approach` action. It shifts
weight between planted feet and swings the arms opposite the legs. Reuse
sculpted mouth shapes and optionally trigger a blink during speech pauses.
Adjust lip shapes and jaw angles for each character.
If the character already has named morphs, [bake speech directly into a GLB
clip](docs/FACE.md#speech-on-a-glb-clip) with `lip-sync`. The evaluator blends
position morphs before skinning, including when a parent has zero scale.

## Install the Python tools

Use Python 3.11 or later. From a checkout of this repository:

```console
python -m venv .venv
```

Activate `.venv` for your operating system, then run:

```console
python -m pip install -e .
python -m octorig --help
python -m octorig inspect examples/wave.glb
python -m unittest discover -s tests -v
```

The package requires NumPy. Blender authoring requires a separate trusted
Blender installation; the repository checkout contains the viewer, UniRig
source and documentation. An installed Python wheel does not include them.

## Configure automatic rigging

Install a compatible UniRig ML environment separately, including its CUDA and
PyTorch dependencies; see [upstream UniRig](https://github.com/VAST-AI-Research/UniRig)
for guidance. The included dependency list is not a verified universal
installer. Obtain the skeleton and skin checkpoints from the
[official model repository](https://huggingface.co/VAST-AI/UniRig), review their
terms, and place them as `skeleton.ckpt` and `skin.ckpt` in one directory.
Checkpoint versions must match the bundled software. No checkpoints are
downloaded automatically.

Copy `runtime.example.json` to `.local/runtime.json`. Edit the paths to the
ML Python executable, Blender and checkpoint directory, and enter the SHA-256
hash of each checkpoint. Relative paths are resolved from the JSON file; the
example `../vendor/unirig` is relative to `.local/runtime.json`.

```console
python -m octorig doctor --runtime .local/runtime.json
python -m octorig infer skeleton --runtime .local/runtime.json --input your-model.glb --job jobs/example
```

Review the generated skeleton in Blender. Calculate the reviewed file's
SHA-256, then approve it with `python -m octorig infer approve --job
jobs/example --sha256 REVIEWED_HASH` before `python -m octorig infer skin --job
jobs/example`. Each job records local paths and hashes and is not automatically
portable to a different computer. Keep job folders and personal models private.
The inference workflow has been checked locally with a real character; skeleton
quality was checked structurally for that test, not approved visually.

## View a GLB locally

From the checkout root run:

```console
python -m http.server 5211 --bind 127.0.0.1 --directory viewer
```

Open `http://127.0.0.1:5211/` and choose a self-contained GLB, such as
`examples/wave.glb`. Your file is handled in your browser and external model
resources are rejected. The viewer plays existing animations.
We checked playback, clip switching and embedded textures with the orc and
Gribnak in Chromium.

## License

Original code without a different header is MIT licensed; selected Blender and
animation modules are GPL-3.0-or-later. Bundled dependencies have their own
licenses, and model checkpoints are separate. See [THIRD_PARTY.md](THIRD_PARTY.md)
and the notices distributed alongside those components.
