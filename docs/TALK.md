# Make a character talk

`octorig talk` takes a character and a recording and returns a finished video
and an animated GLB.

```console
python -m octorig talk hero.glb line.wav --text "We leave at dawn." --output results
```

[Install OctoRig](../README.md#install) first. To see a complete run, use the
[guitarist in this repository](../examples/talk/README.md).

## Prepare the character

- **The whole body, standing.** Arms a little away from the torso, as in an
  A-pose. Animals stand on their four legs.
- **A clear face.** Eyes open, mouth closed, looking to the front. OctoRig opens
  the lips and models the gums, the teeth and the tongue. An animal opens along
  the groove between its lips, so pick a model that has it sculpted.
- **One `.glb` file.** One character, with its textures inside, up to 128 MB.

It can have a skeleton or none. OctoRig reads the pose you see in the file and
builds its own skeleton, so models from any program work the same way.

## Prepare the voice

- **Up to 26 seconds** in `.wav`, `.mp3`, `.m4a`, `.ogg`, `.opus` or `.flac`.
- **One speaker**, with little background noise, in English or Spanish.
- **The exact words** in `--text`. The text and the sound together decide each
  mouth shape and its timing.

For a longer speech, split it into sentences and run the command once per
sentence.

## Options

| Option | What it does |
| --- | --- |
| `--text "..."` | The words spoken in the recording. Required. |
| `--lang es` | For a recording in Spanish. English by default. |
| `--output results` | Folder for the two files. The current folder by default. |
| `--height 1.2` | Height in metres, from 0.4 to 2.2. By default 1.78 for people and 1.15 for animals. |
| `--mood cheerful` | `cheerful`, `calm` or `attentive`. By default it comes from the voice and the text. |
| `--no-video` | Only the animated GLB. Faster, and it does not open a browser. |
| `--face 262,398 506,398 386,600` | Pixels of both eyes and the mouth. Use it when the command asks for them. |
| `--home folder` | Library with your characters and takes. `~/octorig` by default. |

The command prints the path of each file, the `record` that identifies the
take and any `warnings`.

## What you get

**The video**, `hero-talk.mp4`, is 1280 × 720 at 24 fps with your recording.
It opens on the whole character, moves in for the line and closes on the set.
The guitarist's scene, nine and a half seconds long, takes about a minute and a
half on a desktop PC with an RTX 3090.

**The GLB**, `hero-talk.glb`, has one clip called `talk` with the body and the
face. People get 52 bones with the usual names (`Hips`, `Spine`, `LeftArm`,
`LeftHandIndex1`...). Four-legged animals get up to 26, tail included.

The face uses 17 shapes. Right and left are the character's own.

| Shapes | What they do |
| --- | --- |
| `jawOpen` `jawOpenArc` | Open the mouth along the path of the jaw |
| `mouthRound` `mouthStretch` | Lips forward for "oo", wide for "ee" |
| `mouthFV` `mouthPress` | Lower lip to the teeth for f and v, lips together for m, b and p |
| `mouthSmile` `browUp` | Expression |
| `blinkRight` `blinkLeft` `blinkArcRight` `blinkArcLeft` | Close each eyelid around the eye |
| `lookRight` `lookLeft` `lookUp` `lookDown` | Move the eyes |
| `tongue` | The tongue, on characters that show it |

**In Blender**, use *File › Import › glTF 2.0* and play the timeline. The
shapes are in *Object Data › Shape Keys*.

**On a web page**, Three.js plays the body and the face together:

```js
const {scene, animations} = await new GLTFLoader().loadAsync('hero-talk.glb')
const mixer = new THREE.AnimationMixer(scene)
mixer.clipAction(animations[0]).play()
```

## From an AI assistant

`octorig studio` is an MCP server that runs on your computer. Claude Code:

```console
claude mcp add octorig -- python -m octorig studio
```

Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.octorig]
command = "python"
args = ["-m", "octorig", "studio"]
```

Claude Desktop, Cursor and other clients that use JSON:

```json
{
  "mcpServers": {
    "octorig": {
      "command": "python",
      "args": ["-m", "octorig", "studio"]
    }
  }
}
```

If you installed OctoRig in a virtual environment, write the full path to the
Python of that environment instead of `python`.

Then ask, for example:

> Make C:/models/hero.glb say hero.wav. The words are "We leave at dawn".
> Look at the result and improve the mouth if it needs it.

| Tool | What the assistant does with it |
| --- | --- |
| `octorig_talk` | Character and voice in, video and animated GLB out |
| `job_status` | Follows the work in progress |
| `octorig_diagnosticar` | Checks a take and looks at a contact sheet of the face |
| `octorig_corregir` | Retries the mouth, eyes, hands, skin or walk and says which take is better |
| `octorig_observar` | Looks at the character from the front to mark its eyes and mouth |
| `octorig_rig` | Gives a static character a skeleton and six ready-made actions |
| `asset_list` | Lists the characters in the library |
| `scene_help` `scene_read` `scene_edit` | Builds a scene with objects, cameras, lights and materials |
| `render_preview` `cinema_render` | Takes a quick picture or films the scene |

Add `--all-tools` to offer the rest: two or more characters in the same scene,
walking and jumping, props, mesh editing and lighting studies.

Every character and take stays in `~/octorig`, so the assistant can come back
to it another day. Delete that folder to free the space.

## Get the best result

| You see | Do this |
| --- | --- |
| The face was not found | The command saves a front picture next to the results. Open it, note the pixels of both eyes and the mouth, and repeat the command with `--face`. An assistant does this on its own with `octorig_observar`. |
| The feet do not show which way the character faces | Export it facing +Z, the usual front in glTF. |
| The arms move the torso or the clothes | Export it with the arms further from the body. |
| The text does not match the recording | Write only the words you hear, without directions in brackets. |
| A textured part has no UV map | Bake its colour to a texture on the first UV map and export again. |
| The model is compressed | Export the GLB without Draco or meshopt compression. |
| Closed or simplified hands | The fingers move together. Separate them in the model to move each one. |

OctoRig tries up to three takes when the first one can improve and keeps the
best. [Open an issue](https://github.com/Octonove/octorig-studio/issues) with
the message you get if a character does not work.
