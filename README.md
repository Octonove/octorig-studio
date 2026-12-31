# OctoRig Studio

**Make your 3D character talk.** Give it a character in a `.glb` file and a
voice recording. One command returns a finished video and an animated GLB,
on your own computer.

[![A guitarist, an explorer, a mechanic and a jaguar introduce themselves, one line each. Open the video with sound.](docs/media/talk.gif)](https://github.com/user-attachments/assets/c46ccf7b-b7f1-4374-8a88-0fe0c1a0d56d)

**[Watch it with sound](https://github.com/user-attachments/assets/c46ccf7b-b7f1-4374-8a88-0fe0c1a0d56d)** · [Install](#install) · [Guide](docs/TALK.md) · [Use it from an AI assistant](#use-it-from-an-ai-assistant)

```console
python -m octorig talk examples/talk/guitarist.glb examples/talk/line.mp3 --text "This morning I was a still model in a folder. Then somebody gave me a voice."
```

The four characters in the video are public domain models that came without a
skeleton. Each one needed a single command like this. The guitarist is in the
repository, so you can run it as soon as you install OctoRig.

## Direct a reaction

[![A backlit hand in Huésped, the guitarist reacting in OctoRig and a silhouette in Anfitrión](docs/media/suspense.jpg)](https://nomteck.com/tools/octorig#suspense)

**[Watch the two shorts and the guitarist with sound](https://nomteck.com/tools/octorig#suspense)** · [Make the shot yourself](docs/SUSPENSE.md)

Move the scare from second four to second six. The guitarist looks at his
hand, holds his breath and flinches. One timing curve drives both the
chest and the sound. Try it on the GLB from the command above.

```console
python -m octorig suspense guitarist-talk.glb --reveal 4 --output first
```

The two Blender shorts inspired the timing. The seven-second performance
is the OctoRig result. Use `octorig_suspense` in your AI assistant or open
the [editable Blender portrait](docs/SUSPENSE.md#build-the-blender-shot).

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

## Actions for a rigged character

[![The orc shifts his weight to wave, runs in place and lands a jump on a stone platform.](docs/media/orc-actions.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/orc-actions.mp4)

Add six actions to a rigged humanoid with Blender: idle, wave, run, jump,
punch and approach. You get an editable `.blend` file and a GLB with one clip
per action.

```console
python -m octorig animate --blender "BLENDER" --input hero.glb --actions idle wave run jump punch approach --output jobs/hero
```

[Check the skeleton it needs](docs/BODY.md) ·
[Watch three actions at 30 fps](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/orc-actions.mp4)

## A scene directed shot by shot

[![Lucio smirks, jumps over a barrel and faces a spring-loaded training dummy. Open the full scene with English audio.](docs/media/lucio.gif)](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)

**[Best of Three · 21 seconds with sound](https://raw.githubusercontent.com/Octonove/octorig-studio/main/docs/media/lucio.mp4)**
uses the Blender tools: movement clips sampled from a game, a facial
performance baked over them and a voice directed line by line on a local GPU.
[See how the voice and the face were made](docs/FACE.md#direct-a-local-voice)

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
