# OctoRig Studio

**Make your 3D character talk.** Give it a character in a `.glb` file and a
voice recording. One command returns a finished video and an animated GLB,
on your own computer.

[![Watch the 40-second OctoRig Studio film with sound. Lucio jumps, two fighters clash and a hand glows red in the dark.](docs/media/showreel.gif)](https://nomteck.com/art/octorig-showreel-40.mp4)

**[Watch with sound · 40 s](https://nomteck.com/art/octorig-showreel-40.mp4) · [Lucio · 21 s](#a-scene-directed-shot-by-shot) · [Horror shorts](https://nomteck.com/tools/octorig#suspense)** · [Install](#install) · [Guide](docs/TALK.md) · [Use it from an AI assistant](#use-it-from-an-ai-assistant)

Watch Lucio land a jump, follow the squad in Sector 09, then listen for a change in the breathing in *Anfitrión*. The two horror shorts inspired OctoRig’s suspense tools. [Sector 09 credits](https://nomteck.com/art/sector09-credits.txt)

For a first talking shot, try the sample bundled with the repository.

```console
python -m octorig talk examples/talk/guitarist.glb examples/talk/line.mp3 --text "This morning I was a still model in a folder. Then somebody gave me a voice."
```

## What you get

| File | What is inside |
| --- | --- |
| `guitarist-talk.mp4` | The finished scene in 720p, with your recording. It has a set, lights, an opening shot and a close-up while the character speaks. |
| `guitarist-talk.glb` | The character with a new 52-bone skeleton, 17 facial shapes and the whole performance in a clip called `talk`. Open it in Blender and keep working. |

The lips follow the words and the sound of your recording. The character also
blinks, looks around, moves its arms and shifts its weight.

Most models come with the mouth closed and nothing behind it. OctoRig opens the
lips and models the gums, the teeth and the tongue. On an animal it follows the
line of the muzzle back to the cheeks, swings the jaw from its hinge and adds
the fangs.

Bring a standing character, rigged or static, on two legs or four. It can have
several materials, long hair, a beard or a hat. The recording can last up to 26
seconds, in English or Spanish, and a voice note from your phone works.

## Install

You need [Python 3.11 or later](https://www.python.org/downloads/),
[Node.js 22.16 or later](https://nodejs.org),
[FFmpeg](https://ffmpeg.org/download.html) and Chrome, Edge or Chromium.

```console
git clone https://github.com/Octonove/octorig-studio
cd octorig-studio
python -m pip install -e ".[vision]"
npm ci --prefix octoluz
```

Run the guitarist to check the installation. Then try your own character:

```console
python -m octorig talk hero.glb line.wav --text "We leave at dawn."
```

[The guide](docs/TALK.md) explains how to prepare the model, every option and
the facial shapes you get.

## Rig a model for your game

[![The 52 bones of the guitarist turn on the left. Next to them he waves, runs, jumps and throws a punch.](docs/media/rig.gif)](docs/RIGGING.md)

A static character on two legs comes back with a 52-bone skeleton and six
clips: idle, wave, run, jump, punch and approach.

```console
python -m octorig rig hero.glb
```

It takes a few seconds and only needs Python and Node.js.
[Options and how to use the clips](docs/RIGGING.md)

## Use it from an AI assistant

OctoRig is also an MCP server. This adds it to Claude Code:

```console
claude mcp add octorig -- python -m octorig studio
```

In Codex, Cursor or any other client, add a local server with the command
`python` and the arguments `-m octorig studio`. Then ask in plain words:

> Make C:/models/hero.glb say hero.wav. The words are "We leave at dawn".

The assistant animates the character, looks at the pictures and retries the
mouth, the eyes or the walk when they can improve. It can also build a scene
with objects, cameras and lights, and film it.
[Set it up step by step](docs/TALK.md#from-an-ai-assistant)

## Transfer movement across a squad

[![Draco drops into a crouch, Lince runs and Quásar changes his magazine. Open the full clip for a closer look at the left hand.](docs/media/sector-09.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/sector-09.mp4)

**[Watch Sector 09 in 1080p](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/sector-09.mp4)** · [See the transfer settings](docs/RETARGET.md#sector-09) · [Watch in your browser](https://nomteck.com/tools/octorig#sector-09)

[![The squad passes a snow-covered building in Cumbre Norte. Watch the Umbral 37 footage in Godot.](https://nomteck.com/art/umbral-patrulla.webp)](https://nomteck.com/games#sector-09)

[**Sector 09 · Umbral 37 · 44 seconds in Godot**](https://nomteck.com/art/sector09-umbral37.mp4) · [Model and motion credits](https://nomteck.com/art/umbral37-credits.txt)

The first clip isolates the animation on the rig. The second follows the squad across three maps. At 0:29, watch Azor pass the same crates in Bronce 36 and Umbral 37. Compare the way his foot meets the ground and how far the rifle moves during each stride.

Watch the left glove follow the magazine. The operator, the carbine and the
magazine share one 38-joint skeleton. We transferred Lince’s actions
with OctoRig, then assigned a different clip to each operator in Blender.
The close-up shows the same reload on Lince.

To do this with your own two files, use clip names from your source GLB.
Both skeletons must match, including their rest poses.

```console
python -m octorig retarget --blender "BLENDER" --source actor.glb --target squad.glb --same-rig Carrera Recarga Agacharse --output jobs/squad
```

[Start with six built-in actions](docs/BODY.md) if you have a rig but no clips.

## Direct three characters on a moving deck

[![A lookout lowers his binoculars, two sailors move at the alarm and brace for the wave](https://raw.githubusercontent.com/Octonove/deck-scenes/main/media/preview.gif)](https://raw.githubusercontent.com/Octonove/deck-scenes/main/media/watch.mp4)

[Watch with sound · 12 s](https://raw.githubusercontent.com/Octonove/deck-scenes/main/media/watch.mp4) · [Change the timing or use a native GLB](docs/CREW.md) · [Open Deck Scenes](https://github.com/Octonove/deck-scenes)

Run this from the installed repository to get the editable three-actor timeline.

~~~console
python -m octorig crew --sea 0.84 --alarm 3 --output watch
~~~

Both sailors hear the same bell. One moves 0.31 seconds before the other. The feet stay planted relative to the rolling deck, and the lookout grips the binoculars with both hands. The timeline includes five camera shots, scarf motion and sound cues. Deck Scenes renders the ship and the crew. You can also use the **octorig_crew** MCP tool or pass a native GLB to export a single role.

## Direct a reaction

[![Three frames from Anfitrión. A man raises his head and the light reveals the outline of his ribs. Open the vertical film with sound.](docs/media/suspense.jpg)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/anfitrion.mp4)

**[Anfitrión · 27 seconds with sound](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/anfitrion.mp4)** · [Watch both original shorts](https://nomteck.com/tools/octorig#suspense) · [Direct a reaction in OctoRig](docs/SUSPENSE.md)

Listen before the light comes up. The motion of his chest and the sound
of each breath come from the same curve. The two Blender films, made with
Claude Code, inspired the `suspense` command. It coordinates the eyes,
fingers, posture and breath on your own rig. The creature design and
transformation in the film were created separately.

```console
python -m octorig suspense actor.glb --reveal 4 --output first
```

## A scene directed shot by shot

[![Lucio smirks, jumps over a barrel and faces a spring-loaded training dummy. Open the full scene with English audio.](docs/media/lucio.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)

**[Best of Three · 21 seconds with sound](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)**
uses the Blender tools: movement clips sampled from a game, a facial
performance baked over them and a voice directed line by line on a local GPU.
[See how the voice and the face were made](docs/FACE.md#direct-a-local-voice)

[Watch Brawliseum in five arenas](https://nomteck.com/art/brio-v.mp4) · [See the orc’s jaw in close-up](https://nomteck.com/art/grito.mp4)

## Choose where to start

| You have | Start here |
| --- | --- |
| A character and a recording | [Make it talk](docs/TALK.md) |
| A script and no recording | [Direct a local voice](docs/FACE.md#direct-a-local-voice) |
| A rigged character without animations | [Body actions](docs/BODY.md) |
| An animation on another character | [Transfer it](docs/RETARGET.md) |
| A Blender face to control by hand | [Jaw, expressions and lip sync](docs/FACE.md) |
| A static model that needs a skeleton | [Rig it in seconds](docs/RIGGING.md) |
| A heavy model from an image-to-3D tool | [Make it lighter](docs/RIGGING.md#make-a-heavy-model-lighter) |
| A GLB to check or play | [Inspect it and open the viewer](docs/RIGGING.md#check-a-glb) |
| One picture | [Reconstruct a draft model](docs/FROM_IMAGE.md) |

<a id="starting-with-a-static-model"></a><a id="configure-automatic-rigging"></a><a id="view-a-glb-locally"></a><a id="install-the-python-tools"></a>
Everything runs on your machine, without an account.

## License

Original code without a different header is MIT licensed. The Blender and
animation modules in `octorig/` are GPL-3.0-or-later. The engine in `octoluz/`
is MIT. Bundled components keep their own licenses, listed in
[THIRD_PARTY.md](THIRD_PARTY.md). The demonstration media have
[their own terms](MEDIA_LICENSE.md).
