# Body animation

## Six actions for simple humanoids

```console
python -m octorig animate --blender "BLENDER" --input hero.glb --actions idle run jump wave punch approach --output jobs/hero
```

Use a new folder. Choose one or more distinct names. In Blender coordinates,
the character must face −Y with Z up in an A or T pose. The matcher follows a
single root to the hips, two legs and spine, then a chest fork with a neck
and two shoulders. Each leg needs a forward toe. Extra control bones or a
different hierarchy can require a custom profile. On compatible hands the
punch curls the fingers.

The `approach` action runs for 7.5 seconds at 30 fps. The character shifts
weight to one leg before the other swings forward. The hips turn against
the shoulders, the second step finishes short of the first and one hand
opens as the character leans in. Keep its root motion on import. The
pelvis finishes about 44% of the hip-to-ankle height ahead of its start.

The same 3D leg solver handles `approach`, `wave`, `run` and `jump`.
It computes each knee relative to a target ankle while the hips shift,
pitch and rotate. A planted sole stays level until the foot rolls forward.

| Clip | Duration at 30 fps | What to check in Blender |
| --- | --- | --- |
| `wave` | 2.4 s · 72 frames | The weight shifts before the left elbow rises. The wrist follows the forearm. With mapped fingers the palm turns out. Both boots stay planted. |
| `run` | 0.8 s · 24 frames | The shoulders counter the hips. Each foot rolls off the toe, folds up and swings forward. Both feet clear the ground between strides. |
| `jump` | 1.6 s · 48 frames | The arms sweep back before takeoff. One knee leads in flight. Both feet land before the torso recovers. |

**Matching the run to the ground.** The clip runs in place. Move the
character forward by **2.4 times the hip-to-ankle height per cycle**.
For a one-metre hip-to-ankle height, that is 3 m/s. Measure from the hips
to the mean ankle height in the rest pose. The toe roll uses the forward
toe joint plus a shoe allowance of 9.5% of that height. Check unusually
long or short footwear in side view. The exported final key closes the
loop. When rendering a 24-frame cycle starting at frame 1, use frames 1–24
and leave the repeated key at 25 out of the video.

All presets assume flat ground and use the rest pose as the floor reference.
Check soles, knees and transitions on the target mesh. Uneven ground and
custom profiles need separate contact adjustments. Unreachable targets
stop the bake.

Inspect the generated `profile.json`, edit the poses and bake them again
with `--profile jobs/hero/profile.json` in place of `--actions …` using
a fresh output directory. Review the feet through a whole cycle and check
the fists and shoulders before sharing the result.

## Custom profiles

This experimental workflow bakes configurable rotations and translations onto
an existing rigged GLB. It uses the bone's rest orientation to translate
character-axis rotations into each bone's local space, samples poses on every
frame, preserves quaternion continuity, and exports named NLA tracks as GLB
animations. These are techniques used in the original animation workflow, now
driven by an explicit mapping and independent of any particular character.

**Status:** profile validation and sampling have automated Python tests. The
Blender checks reconstruct ankle positions from the sampled leg rotations
on two synthetic skeletons with different builds. The six clips have
also been exported on a 52-bone orc in Blender 5.2.2.

## Example

From the repository root, replace `BLENDER` with the path to Blender:

```sh
BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python octorig/body_blender.py -- --input examples/wave.glb \
  --profile octorig/body_example.json --output jobs/example-body
```

`jobs/example-body` must not exist. The script writes a new editable
`body-motion.blend`, `body-motion.glb`, and a small JSON result report there;
the source file is not modified. The example uses a synthetic two-bone model
and creates a single gentle loop. In a model with multiple armatures, pass
`--armature NAME`.

`octorig/body_humanoid_example.json` is a separate **starting template** for
Idle, Roar, and Slam body movements. Its sample bone names are placeholders:
edit the mapping, orientation, poses, and scale for the target model before
using it. These templates have not been tested on a real character. The Slam
does not plant hands or feet and does not guarantee contact with the ground.

## Using another character

Make a copy of `octorig/body_example.json`. Map each semantic role to an exact,
unique bone name in the model; the role labels are arbitrary. For each clip,
give a unique name, a duration in seconds, and poses at increasing `phase`
values from 0 to 1. Each pose maps roles to `rotation` and/or `translation`
vectors. An omitted role or component is zero at that pose. Rotations are XYZ
Euler angles in degrees from the rest pose; translations are in model units.
`rotation_scale` and `translation_scale` allow overall adjustments.

The vectors are expressed in character axes that initially match world XYZ.
`character_axes_degrees` rotates those axes relative to world XYZ, allowing a
different character orientation. Test each bone individually before composing a
clip: anatomy, bind pose, bone roll, joint limits, and front direction differ
across assets. Frame rate is an integer from 1 to 120 and clip duration must
align to a whole number of frames. Looping clips must end at the starting pose.

The tool does not discover a skeleton mapping, generate an animation from a
text prompt, solve IK, plant feet, or guarantee collision-free movement. It does
not create a facial rig. It replaces animation tracks on the chosen armature in
the exported copy, while leaving the original input file untouched. Review the
motion, floor contacts, other animated objects and deformation in Blender.

`motion_presets.py`, `body_motion.py` and `body_blender.py` are GPL-3.0-or-later; see
`LICENSES/GPL-3.0-or-later.txt`. They do not confer rights to input assets.
