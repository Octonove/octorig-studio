# Direct a crew on a moving deck

[Watch First watch with sound](https://raw.githubusercontent.com/Octonove/deck-scenes/main/media/watch.mp4) · [Open the editable ship and cast](https://github.com/Octonove/deck-scenes)

After [installation](../README.md#install), start from the OctoRig project root. With no character file the command directs a three-actor scene and writes a portable timeline. Use a fresh output folder for each take.

~~~console
python -m octorig crew --sea 0.84 --alarm 3 --fps 24 --output watch
~~~

Copy `watch/crew.json` into a working copy of Deck Scenes. In that copy, run `npm ci` and `npm start`. Play the scene at the local address it prints. The ship, costumes, prop meshes, playback and generated effects live in Deck Scenes. The only exchange file is the JSON timeline.

## Use your own characters

Start with a standing biped that has the native 52-bone OctoRig skeleton. Use `python -m octorig rig hero.glb` first for a static model. Three calls with identical sea, alarm and fps settings give you clips on the same clock.

~~~console
python -m octorig crew hero-rigged.glb --role lookout --output take-a
python -m octorig crew hero-rigged.glb --role port --output take-b
python -m octorig crew hero-rigged.glb --role starboard --output take-c
~~~

Import lookout.glb, port.glb and starboard.glb into Blender. Start each crew action on frame 1. Each actor has a moving parent. Preserve the parent and don't apply the ship transform twice. For consistent spacing use rigs of the same height and rest proportions. Existing clips stay in the file. Always start with the source rig. Custom GLBs contain the body animation. Props, scarf geometry and set dressing are separate. If the hands miss the grip on an unusually proportioned character, check arm reach and fit the prop to the wrist sockets.

To add performance accents, pass `--run-bvh run.bvh --dodge-bvh dodge.bvh` to a runner. The reader samples local X rotation relative to the first frame from Spine, LeftArm and RightArm. Use one complete running cycle and one dodge. The blend preserves the generated contact paths. It does not retarget a complete skeleton or infer motion from video.

## Ask an assistant

With the [MCP server](../README.md#use-it-from-an-ai-assistant) connected, ask it to use `octorig_crew`.

> Direct the lookout and two sailors on a rough sea. Ring the alarm at 3.2 seconds. Set sea to 0.95 and export the 24 fps timeline. Tell me the absolute path to crew.json and the time of the first footfall for each runner.

The tool accepts optional absolute paths in `character`, `run_bvh` and `dodge_bvh`. Roles are lookout, port and starboard. With a native character, it also returns glb and clip metrics. File paths in tool requests stay local. The timeline contains animation data only. Check redistribution rights before sharing motion derived from your own captures.

## Timing contract

- `octorig-crew/1` uses metres, seconds, Y up, Z forward. The default 12-second take samples 24 fps plus an inclusive endpoint. For video encode frames 0 through 287. FPS may range from 24 to 60.
- The alarm can move from 2.6 to 3.5 seconds. The runners enter 0.16 and 0.47 seconds later. Impact follows the alarm by 3.68 seconds. Sea scales the deck motion between 0 and 1.
- Apply actor origin to local joint positions, rotate the entire deck in YXZ order by yaw, pitch and roll in radians and add heave. Foot support is measured in deck space. The reported GLB foot error measures the IK endpoint on the tested rig.
- Each actor has simultaneous hip, chest, head, limb, gaze, grip, support and scarf data. The lookout's two grip points follow one binocular frame. The scarf uses a damped spring.
- Shots use seconds, eye and end positions, target and vertical field of view in degrees. Events mark the alarm, foot contacts and wave. Renderers choose how to light and sound the scene.

This release contains one scored action and three roles. It is an animation template for period scenes. It does not model naval dynamics or establish historical facts.
