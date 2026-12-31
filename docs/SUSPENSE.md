# Direct a reaction with OctoRig

[Watch the 7-second performance and the two films](https://nomteck.com/tools/octorig#suspense) · [Ver en español](https://nomteck.com/es/tools/octorig#suspense)

The guitarist sees something in his palm. His eyes turn first, his breath
stops, then his fingers curl from the little finger to the index. Listen for
the difference between inhaling, holding and exhaling. The first flash is a
hint. The second catches him off guard.

## Recreate the portrait

[Install the checkout](../README.md#install) and run these from its root.
Use an empty destination for each take. The bundled recording lets
`talk` build facial controls. Only the new breath and impact effects are
heard in the portrait.

```console
python -m octorig talk examples/talk/guitarist.glb examples/talk/line.mp3 --text "This morning I was a still model in a folder. Then somebody gave me a voice." --no-video --output actor
python -m octorig suspense actor/guitarist-talk.glb --reveal 4 --output first
python -m octorig inspect first/suspense.glb
```

With a character already prepared by `octorig rig`, skip the first command.
A body-only rig can turn its head and flex its fingers. Eye and jaw motion
require the corresponding face shapes. Use a self-contained native OctoRig
humanoid with a single skin and the standard 52 joints. An arbitrary rig
with different local axes needs retargeting first.

| File in first/ | How to use it |
| --- | --- |
| `suspense.glb` | Select the new **suspense** clip. Existing actions, including **talk**, remain separate and intact. |
| `breath.wav` | Start at time zero. Mono PCM, 24 kHz. Keep it next to the model for editing. |
| `timing.json` | Air keys, the event time and one sample per frame including the end key. Drive light strength with `light` or read `change` to reveal a prop. |

### Build the Blender shot

From the same directory, replace `blender` with the path to your Blender
executable if needed. Tested with Blender 5.2.2. Use takes you generated
yourself. The helper starts a fresh background session and saves
`first/portrait.blend`, with the action selected, a camera move, lights,
timeline markers and a sound strip. It refuses to overwrite an existing
portrait. The framing is designed for standing people. Adjust the camera
after checking the silhouette on your own model.

```console
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools/suspense_shot.py -- first
```

Open that file and press Space. The reveal at second 4 falls on frame 96.
For a vertical MP4, render the frames and join the WAV with FFmpeg.

```console
blender -b first/portrait.blend --disable-autoexec -o //frames/shot-#### -F PNG -a
ffmpeg -n -framerate 24 -start_number 0 -i first/frames/shot-%04d.png -i first/breath.wav -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart first/portrait.mp4
```

### Try a second reading

```console
python -m octorig suspense actor/guitarist-talk.glb --reveal 6 --intensity 0.55 --output second
```

Compare the two takes with the sound on. Reveal time is rounded to the
nearest frame at 24 fps and can range from 3 to 12 seconds. The recovery
lasts three seconds. Intensity (0.1 to 1) changes the flinch, the grip and
the impact sound. The actor can wait longer without slowing down the flinch.

To direct the breathing, save the following as `air.json`. The two matching
values at 2.5 and 4 seconds make a long, quiet hold.

```json
[[0,0.18],[1,0.65],[1.8,0.22],[2.5,0.9],[4,0.9],[4.3,0.16],[5,0.74],[6.8,0.18]]
```

```console
python -m octorig suspense actor/guitarist-talk.glb --air air.json --output hold
```

You can also edit the `air` field in a copy of `timing.json` and supply
that file. Each pair is [seconds, lung volume from 0 to 1]. Start at zero,
space the 2–64 keys by at least 80 ms and stay inside the new take.
Explicit air keys use absolute seconds. If you move the reveal, adjust your
custom pause too. Without custom keys the pause follows the reveal.

### Use a shape you made

If your character has a named morph such as `HiddenEye`, add
`--morph HiddenEye`. The shape must exist on exactly one mesh node. Its
weight rises from zero to one over 0.32 s and stays open. Model and texture
the hidden detail yourself. The command animates an existing shape.

## Ask Claude Code or Codex

[Connect the local server](../README.md#use-it-from-an-ai-assistant), then try this.

> Use the sample guitarist and the included line recording with octorig_talk.
> Keep its GLB. Call octorig_suspense twice on that GLB, first with reveal
> 4 and then with reveal 6 and intensity 0.55. Wait for job_status after
> each job. Keep the GLB, WAV and timing JSON from both takes. Use the
> Blender helper on separate folders with those files named suspense.glb,
> breath.wav and timing.json. Check the hand and gaze at the first flash.

The MCP fields are `character` (absolute GLB path), `reveal`, `intensity`,
`morph` and `air` (the array). Only the character is required.

## Where the timing came from

*Huésped* and *Anfitrión* are original Blender shorts scripted with Claude
Code. They predate this command. The first informed the staggered finger
response, the second the shared breath curve. Separate Codex experiments
informed the timing of the gaze before the torso turns. The guitarist is
the reproducible OctoRig shot.

The [score](../octoluz/src/suspense.js) feeds the [existing body solver](../octoluz/src/motion.js).
The solver handles the two feet, the arm reach and coupled fingers.
The derivative of the lung volume controls filtered noise. Its sign
distinguishes inhalation from exhalation. A flat curve produces silence
after the short room tail. The camera and cue light are editable Blender
tracks, independent of the GLB.
