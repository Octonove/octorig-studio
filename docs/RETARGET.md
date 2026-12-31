# Transfer an animation between rigs

## Identical skeletons

```console
python -m octorig retarget --blender "BLENDER" --source actor.glb --target hero.glb --same-rig run idle --output jobs/hero-transfer
```

Use the exact source clip names. Both characters need one armature, the same
joint names, hierarchy and rest matrices. The tool samples at 120 fps to
preserve common 24 and 30 fps timings and copies joint translations as well
as rotations. The output is a new copy. Check contact and deformation.

Verified with two 51-bone Brawliseum characters in Blender 5.2.2. Running and
idle durations matched. Tests also cover rejection of different rest poses.

## Sector 09

[Watch the shot](media/sector-09.mp4). We fitted the operators to the
same 38-joint rig as Lince, including separate controls for the carbine,
magazine and slide. We ran the Blender transfer in same-rig mode at
120 samples per second. All 38 joints matched. The output retained
a 0.8 s run, a 2.4 s reload, a 2 s crouch and a 1.6 s aim.

For the wide shot we timed the crouch to last 2.4 s. That fits exactly
three strides through the run clip and one reload. The close-up isolates
the magazine. In your own shot, check that it stays in the supporting
hand until it locks into the weapon. Render at 30 fps by stepping through
every fourth sample. The private game models are not part of this package.

## Mapped skeletons

For compatible rigs with different proportions, use `--mapping` and review
the transferred motion in Blender. Ground and hand contacts can need edits.

## Requirements

- A trusted Blender installation with glTF import and export enabled.
- A source GLB with an armature and NLA tracks, and a target GLB with an
  armature. Rigs need compatible hierarchies, facing direction and rest poses.
- A JSON mapping with schema `octorig.retarget/1`, a `pairs` object from source
  bone names to target bone names, and the corresponding `root_source` and
  `root_target` pair. Target names must be unique.
- A **new** output directory; an existing directory is rejected.

From the repository root, use the path to your own Blender executable:

```console
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python octorig/retarget.py -- --source examples/wave.glb --target examples/static.glb --mapping examples/retarget-example.json --output jobs/retarget-demo
```

The synthetic example models are deliberately simple. The example is a
reproducible starting point, not proof that the transfer works on all models.
The script attempts to create `retarget.blend`, `retarget.glb` and
`retarget-report.json`. Review their motion from several angles before use.

`fps` must be between 24 and 240. `clips` optionally selects source NLA tracks;
if omitted, all source tracks are selected. `root_motion_scale` is optional:
when omitted, it uses the ratio between target and source bone heights. Use a
finite explicit value strictly between 0.1 and 10 if that ratio is unsuitable or
the source has zero vertical extent. Optional `attachments` can carry a rigid
mesh alongside a mapped bone, but release events are not supported and are
rejected instead of being silently treated as permanent attachment.

This script is GPL-3.0-or-later; see `LICENSES/GPL-3.0-or-later.txt`.
