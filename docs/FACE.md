# Facial controls for a rigged character

This experimental Blender workflow creates explicit jaw and shape-key controls
on a copy of a `.blend` file. It does not detect facial anatomy or automatically
animate an arbitrary face. Choose suitable landmarks, bone names, topology and
animation values for each character, then inspect the deformation in Blender.
It preserves unrelated vertex groups and does not weld, cut or re-topologize a
mesh. For lip sync, [generate timing data](#automatic-mouth-timing) before
running the face command.

The implementation draws on the project's earlier face-rig experiments: edge
distances for a jaw mask, a hinge bone and Gaussian landmark displacements for
expressions. Coordinates and animation below are illustrative **only**; never
reuse them as anatomical defaults. The Python modules implementing this workflow
are GPL-3.0-or-later; see `LICENSES/GPL-3.0-or-later.txt`.

## Inputs and preparation

1. Start with a local `.blend` file with a mesh skinned to an armature. Make a
   separate backup. The mesh must have an armature modifier referencing that
   armature. Linked objects and absolute shape keys are not supported.
2. For a new jaw, choose the head parent bone, jaw hinge and bone tail in
   **armature-local coordinates**, and the jaw's rotation axis in the armature
   rest coordinate system. The head vertex group must already contain weights.
   The new jaw takes only a fraction of that head group's weights; other bone
   groups are retained.
3. Identify jaw and stationary face vertex indices on the actual mesh. Distances
   travel along mesh edges; each connected component needs at least one seed of
   **each** type. Disconnected teeth, texture-seam splits and accessories may
   require manual mesh preparation or separate handling. The tool rejects
   disconnected components without coverage rather than guessing weights.
4. Choose shape-key landmark centers, radii and offsets in **mesh-local units**.
   Review the resulting shapes and adjust them for the character. Do not assume
   generic presets fit all faces. Existing shape keys must use relative mode,
   and new shape-key names must not already exist. To drive a sculpted
   shape, put `{"name":"Seal","existing":true}` in `expressions`. This
   entry reuses the named relative key. Omit `pushes` for it. A missing,
   muted or basis key stops the operation before the new file is saved.

## Configuration example

Save a JSON file and replace all names, positions and vertex indices with values
measured on your character. If a jaw bone and matching vertex group already exist,
use `"mode": "existing"` with `bone` and `axis`; that mode does not change weights.
An existing jaw must use Blender's quaternion rotation mode.

```json
{
  "schema": "octorig.face/1",
  "mesh": "CharacterMesh",
  "armature": "CharacterRig",
  "jaw": {
    "mode": "create",
    "bone": "Jaw",
    "parent_bone": "Head",
    "head": [0.0, 0.0, 0.0],
    "tail": [0.0, 0.1, 0.0],
    "axis": [1.0, 0.0, 0.0],
    "jaw_seeds": [0],
    "face_seeds": [10],
    "blend": [0.35, 0.65]
  },
  "expressions": [
    {
      "name": "Smile",
      "attenuate_jaw": true,
      "pushes": [{"center": [0.0, 0.0, 0.0], "radius": 0.05, "offset": [0.0, 0.0, 0.01]}]
    }
  ],
  "clips": [
    {
      "name": "ExpressionTest",
      "frames": [
        {"frame": 1, "jaw_degrees": 0, "expressions": {"Smile": 0}},
        {"frame": 12, "jaw_degrees": 12, "expressions": {"Smile": 0.7}},
        {"frame": 24, "jaw_degrees": 0, "expressions": {"Smile": 0}}
      ]
    }
  ]
}
```

`jaw_seeds` and `face_seeds` must be nonempty vertex-index lists. Seed locations,
hinge orientation and angle signs depend on the mesh and rig. `blend` controls
the transition from face to jaw. `attenuate_jaw` defaults to true, reducing a
shape-key displacement in vertices already affected by the jaw. Expressions
may have multiple pushes; their offsets are summed. Each frame is an integer,
strictly increasing, and missing expression values default to zero. Animation
speed comes from the Blender scene's existing frame rate.

## Animate a configured jaw from sound or timing data

```console
python -m octorig face --blender "BLENDER" --input bust.blend --config face.json --voice take.wav --output jobs/talking.blend
```

Use a new file and your existing facial setup. Add `"voice": {"rest": 0, "open": 12}`
to the top level of the configuration to tune the jaw angles in degrees.
The default values above depend on the orientation of your jaw. This adds
a muted `Voice` track. Unmute it in the NLA editor, align the corresponding
audio at frame 1 in your editor and review. Use an isolated, mono or stereo
PCM16 WAV (8–96 kHz, up to 120 seconds). Loudness drives opening only.
Passing a WAV directly to `face` uses its amplitude. Audio stays separate.

## Automatic mouth timing

Use one of these optional local engines with a new output directory.
Keep the speech isolated from music and effects.

### Direct a local voice

**First result** — a spoken line in `speech.wav` and timed mouth shapes in
`cues.json`. This step works before you have a character. The optional
`voice` extra installs the Qwen runtime. The [CustomVoice weights](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)
and [Rhubarb executable](https://github.com/DanielSWolf/rhubarb-lip-sync/releases/tag/v1.14.0)
are separate downloads. Once installed, generation and timing run locally.

#### 1. Set up the voice environment

Start at the repository root in an activated, clean Python 3.11 environment.
Keep this environment separate from UniRig. For a compatible NVIDIA driver
on Windows or Linux, the following matches the [PyTorch build](https://pytorch.org/get-started/previous-versions/)
we used. For other hardware, replace the first command with the matching
[torch and torchaudio pair](https://pytorch.org/get-started/locally/).

```console
python -m pip install torch==2.7.0 torchaudio==2.7.0 --index-url https://download.pytorch.org/whl/cu128
python -m pip install -e ".[voice]"
python -m pip check
python -c "import torch, torchaudio, qwen_tts; print(torch.__version__, torch.cuda.is_available())"
```

A final `True` means CUDA is available. Otherwise the command uses the CPU.
OctoRig uses PyTorch SDPA, so FlashAttention is optional.

#### 2. Download once

Use the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/guides/cli)
installed with the voice dependencies. Keep the entire folder, including
`speech_tokenizer/`, in the ignored `.local/` directory.

```console
hf download Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice --local-dir .local/Qwen3-TTS-12Hz-1.7B-CustomVoice
```

Extract the Rhubarb archive for your OS with its resources intact. Replace
`PATH_TO_RHUBARB` below with the path to the executable, including
`rhubarb.exe` on Windows. The model path is a **directory**. Use the
1.7B CustomVoice model to direct a preset speaker with `--instruct`.

#### 3. Make the first take

```console
python -m octorig speech --qwen ".local/Qwen3-TTS-12Hz-1.7B-CustomVoice" --rhubarb "PATH_TO_RHUBARB" --speaker Ryan --language English --text "Best of three?" --instruct "Sheepish, out of breath, asking for another chance." --seed 13 --output jobs/rematch
```

Listen to `jobs/rematch/speech.wav` and open `jobs/rematch/cues.json`.
Each entry in `mouthCues` gives a start and end in seconds and a shape
label. A fresh take needs a new output directory.

#### 4. Put the voice on a character

- **GLB with facial morphs.** Use the [mouth profile](#speech-on-a-glb-clip)
  below. Match the mesh node and expression names to your model. Use
  `inspect` to find the body clip name and check that its duration covers
  the line and a short return to rest. Adapt `hero.glb`, `Greeting` and
  `mouth.json` before running the commands.
- **Blender with a configured face.** Follow [Combine with movement](#combine-with-movement)
  using `jobs/rematch/cues.json` as the voice file and align the WAV to frame 1.
- **Body rig only.** Prepare [jaw controls and expressions](#inputs-and-preparation)
  first. The included `examples/wave.glb` checks body animation only.

```console
python -m octorig inspect hero.glb
python -m octorig lip-sync hero.glb --clip Greeting --profile mouth.json --cues jobs/rematch/cues.json --fps 30 --output jobs/speaking.glb
python -m octorig inspect jobs/speaking.glb
```

The GLB contains the animation. Play the separate WAV from time zero.
The character mesh, acting adjustments, lighting, cameras and soundtrack of
*Best of Three* belong to that production. Bring your own rig to this workflow.

#### 5. Direct a scene

For a scene, save a UTF-8 JSON list as `lines.json`. Each start is in seconds
from frame zero. Direct the actor separately for each line.

```json
[
  {"start": 0.56, "text": "This whole arena… for a training dummy?", "instruct": "Genuinely amazed, then amused."},
  {"start": 4.08, "text": "Ha! This'll be quick.", "instruct": "Short chuckle, playful and cocky."},
  {"start": 10.2, "text": "Hey!", "instruct": "A startled yelp."},
  {"start": 16.48, "text": "Okay…", "instruct": "Catching his breath."},
  {"start": 17.98, "text": "Best two out of three?", "instruct": "Trying to save face."}
]
```

```console
python -m octorig speech --qwen ".local/Qwen3-TTS-12Hz-1.7B-CustomVoice" --rhubarb "PATH_TO_RHUBARB" --speaker Ryan --language English --script lines.json --seed 37 --output jobs/scene
```

Choose an unused directory. Play `speech.wav` in sync from zero and use
`cues.json` for [a GLB clip](#speech-on-a-glb-clip) or Blender. The audio ends
after the last line. The total must fit in 120 seconds. If a line overlaps the
next, OctoRig reports its end time. Shorten the line or move the next start
and try again. A seed helps compare takes on the same setup. Always listen for
added words and missed syllables before rendering. If you edit the audio,
analyze the final dry recording again before adding music.

With `--language English`, the recognizer uses the script with PocketSphinx.
Other languages use phonetic analysis. Try `--language Spanish --speaker Aiden`
with Spanish dialogue. The accent varies by voice. Ryan and automatic language
detection are the defaults. We tested on Windows with Python 3.11, PyTorch
2.7.0 (CUDA 12.8), an RTX 3090 and Rhubarb 1.14.0. CPU inference can be slow.
The short film uses selected takes and hand-tuned mouth shapes. The example
above is a starting point for your own character.

For a worked Spanish example, try [three readings of the same line](../examples/acting-es/README.md). It includes per-line direction, a short audio edit and hand-adjusted mouth cues for comparison. [The director's track](../examples/acting-es/README.md#4-dale-al-director-una-voz-de-españa) uses a separate European Spanish Piper voice and a timed intercom effect. The [23-second performance](../examples/acting-es/README.md#5-interpreta-la-escena-de-23-segundos) shows how to trim lead-in phrases and retime the lip closures across three different readings.

### Piper and recorded audio

**Spanish text.** Install `piper-tts` (tested with 1.4.1) in the Python
environment running OctoRig. Choose a trusted voice that reports phoneme
durations and put its .onnx.json configuration next to the model. The tested
[davefx medium voice](https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/davefx/medium)
also needs the `onnx` package. For that specific model OctoRig reads an
internal duration output from an in-memory copy, leaving the file intact.

```console
python -m octorig speech --model voices/es_ES-davefx-medium.onnx --text "¿Me tienes miedo?" --output jobs/spanish
```

This produces `speech.wav` and `cues.json`. Each synthesized chunk must
have a matching sample count. Changing playback speed or adding pauses
requires moving the cues with the sound.

**Recorded voice.** Use a local [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync)
executable (tested with 1.14.0) and a PCM16 WAV within the limits above.
Phonetic recognition estimates mouth shapes. Check short consonants by ear.
This route writes `cues.json` and uses your original WAV for playback.

```console
python -m octorig speech --rhubarb "PATH_TO_RHUBARB" --input take.wav --output jobs/recording
```

### Combine with movement

Start with [a body animation](BODY.md) and a
face configuration made for that mesh. For recorded speech, replace
`jobs/spanish` below with `jobs/recording`.

```console
python -m octorig face --blender "BLENDER" --input jobs/hero/body-motion.blend --config face.json --voice jobs/spanish/cues.json --output jobs/performance.blend
```

In Blender enable one body track and the matching `Voice` tracks on the
armature and shape keys. Align the WAV at frame 1. To adjust the timing,
edit the cues and bake to a fresh output file.

Files marked `octorig.speech/1` blend the jaw and expression keys across
neighboring sounds. The mouth begins preparing for the next sound up to
85 ms early and retains up to 60 ms of the previous gesture. A brief A
closure takes priority. Gaps under 80 ms between phones carry the current
gesture into the next one. Longer pauses use the X pose, including any
lip weights you set for it.

If the rig has a blink shape, declare it in `expressions` and set
`"blink": "Blink"` inside `voice` using the exact shape name.
OctoRig places a fast close and slower release inside pauses of at least
280 ms, with a minimum interval of two seconds between closures. Omit
this setting if you already animate the eyes separately.

For lip detail define `voice.poses` for every label used, with your own
expressions. Use X for rest, A for closed lips (m, b, p), B for narrow
sounds, C and D for increasingly open vowels, E and F for rounded lips,
G for lip against teeth and H for the l sound. A model with a fixed grin
or tusks needs its own lip controls and a visual check at each closure.

## Speech on a GLB clip

Use a self-contained, uncompressed GLB with an animated body and a mesh
node whose `mesh.extras.targetNames` identify its morphs. Use distinct
names. The character artist supplies these shapes. A texture containing a
painted mouth alone cannot articulate.

```console
python -m octorig lip-sync hero.glb --clip Greeting --profile mouth.json --cues jobs/spanish/cues.json --fps 30 --output jobs/greeting.glb
```

For a mesh node called Face, use the actual morph names in `mouth.json`.
This sample covers the default labels and separates an /i/ from other
B sounds when the timing file contains individual phones.

```json
{
  "mesh": "Face",
  "voice": {
    "phones": {"i": "I"},
    "poses": {
      "X": {},
      "A": {"expressions": {"Press": 1}},
      "B": {"expressions": {"Open": 0.18}},
      "C": {"expressions": {"Open": 0.42, "Wide": 0.5}},
      "D": {"expressions": {"Open": 0.96}},
      "E": {"expressions": {"Round": 0.85}},
      "F": {"expressions": {"Round": 0.5}},
      "G": {"expressions": {"Press": 0.46}},
      "H": {"expressions": {"Open": 0.31}},
      "I": {"expressions": {"Wide": 0.94}}
    }
  }
}
```

An optional `voice.phones` entry matches a phone in `octorig.speech/1`
exactly. Otherwise the cue label applies. Keep A for closures. Missing
keys take their node or mesh defaults. Each authored frame adds
expressions only. The command keeps joint channels intact, refuses a
second weights track on that node and requires a fresh output path.
Allow enough time for speech and the return to rest in the body clip.
Play audio separately from time zero. Compress after baking.

## Custom cues

For specific shapes, pass `--voice cues.json` with intervals in seconds:

```json
{"mouthCues":[{"start":0.1,"end":0.3,"value":"A"}]}
```

Map each label in the face configuration, for example
`"voice": {"poses": {"A": {"jaw_degrees": 8, "expressions": {"Smile": 0.3}}}}`.
Use only expressions defined for this character. Intervals must be ordered,
non-overlapping and within 120 seconds. Gaps use the resting jaw.

## Run

From the repository root, set the executable and paths for your computer:

```console
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python octorig/face_blender.py -- --input character.blend --config face.json --output character-face.blend
```

The output must be a new `.blend` filename. The input is never saved over. The
created tracks are muted by default to avoid unexpectedly combining them with
existing animation. To inspect a clip, open the output in Blender and unmute the
matching track on both the armature and shape-key NLA stacks. Inspect the teeth,
lips, seams and all views between keys, then adjust or animate the controls as
needed. No final animation or collision quality is certified by this tool.

**Current verification status:** geometry helpers and input validation have
automated Python tests. In Blender 5.2.2, a generated synthetic mesh was rigged,
its facial tracks were activated through the NLA editor operations, and tests
confirmed jaw motion, expression values and deformation of mesh vertices.
A separate check activates the body, jaw and expression tracks together
using generated speech cues. The same check runs again using an existing
jaw and a previously created shape key.
Artistic quality and performance on diverse real-world models have not been
visually verified; treat the workflow as experimental.
