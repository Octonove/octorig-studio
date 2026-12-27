# Give a model a skeleton

```console
python -m octorig rig hero.glb --output results
```

`results/hero-rigged.glb` has a 52-bone skeleton, its skin weights and six
clips: `idle`, `wave`, `run`, `jump`, `punch` and `approach`. The command only
needs Python and Node.js. On a desktop PC a model of 600,000 triangles takes
six seconds.

[Install OctoRig](../README.md#install) first.

## Prepare the model

- **One standing character on two legs**, with the arms a little away from the
  body. An A-pose or a T-pose works best.
- **One `.glb` file** with its textures inside, up to 128 MB.
- **Any skeleton it already has is replaced.** OctoRig reads the pose you see
  in the file. To keep your own rig and add clips to it, use
  [the Blender actions](BODY.md).

| Option | What it does |
| --- | --- |
| `--actions idle run` | Only the clips you name. All six by default. |
| `--height 1.2` | Height in metres, from 0.4 to 2.2. 1.78 by default. |
| `--output results` | Folder for the result. The current folder by default. |

## Use the result

**In a game**, each action is a separate clip with the usual bone names
(`Hips`, `Spine`, `LeftArm`, `LeftHandIndex1`...). `idle` and `run` loop. `run`
stays in place: move the character forward 0.9 times its height per second so
that the feet grip the floor.

**In Blender**, use *File › Import › glTF 2.0*. Every clip is an action you can
edit.

**From an AI assistant**, ask for it in plain words. The tool is `octorig_rig`.
[Connect your assistant](TALK.md#from-an-ai-assistant)

## Make a heavy model lighter

Models from image-to-3D tools often have hundreds of thousands of triangles.
This writes a lighter copy with the same textures:

```console
python -m octorig prepare --blender "BLENDER" --input original.glb --triangles 40000 --output jobs/lighter.glb
```

Replace `BLENDER` with the path to your Blender executable. The copy is centered
and three units tall. Look at the face and the fingers before you go on, and
raise the number of triangles if they lose detail.

## Check a GLB

```console
python -m octorig inspect examples/wave.glb
```

It reports vertices, triangles, bones, skin weights and the duration of each
clip, and says if something is wrong. Add `--out report.json` to save it.

To see it move, open the local viewer:

```console
python -m http.server 5211 --bind 127.0.0.1 --directory viewer
```

Go to `http://127.0.0.1:5211/` and choose a GLB, such as
`examples/wave.glb`. The file stays in your browser.

[![Ayame turns with a fan on the left as Balam leaps and lands on the right](media/brawliseum-motion.gif)](https://nomteck.com/tools/octorig)

This is how we check the characters of Brawliseum before each release.
Ayame, 15,593 triangles and 27 clips, and Balam, 17,042 triangles and 27 clips,
passed with their 51 bones each.
[Watch both with sound](https://nomteck.com/tools/octorig)

## Predict the skeleton with UniRig

For bodies with another structure, such as creatures with wings or several
arms, OctoRig includes [UniRig](https://github.com/VAST-AI-Research/UniRig), a
neural network that predicts the bones. It needs an NVIDIA GPU and its own
Python environment.

1. Install the environment by following the
   [UniRig instructions](https://github.com/VAST-AI-Research/UniRig), with CUDA
   and PyTorch.
2. Download the skeleton and skin checkpoints from the
   [official model repository](https://huggingface.co/VAST-AI/UniRig). Save them
   as `skeleton.ckpt` and `skin.ckpt` in one folder.
3. Copy `runtime.example.json` to `.local/runtime.json`. Write in it the paths
   of that Python, Blender and the checkpoint folder, and the SHA-256 of each
   checkpoint.

Check the setup and predict the skeleton:

```console
python -m octorig doctor --runtime .local/runtime.json
python -m octorig infer skeleton --runtime .local/runtime.json --input your-model.glb --job jobs/example
```

Open the predicted skeleton in Blender and adjust it if you want. Then approve
that exact file with its SHA-256 and compute the skin weights:

```console
python -m octorig infer approve --job jobs/example --sha256 REVIEWED_HASH
python -m octorig infer skin --job jobs/example
```

The approval ties the weights to the skeleton you reviewed, so a later change
never goes unnoticed.
