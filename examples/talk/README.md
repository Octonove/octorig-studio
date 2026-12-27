# The guitarist

```console
python -m octorig talk examples/talk/guitarist.glb examples/talk/line.mp3 --text "This morning I was a still model in a folder. Then somebody gave me a voice."
```

Run it from the root of the repository. It leaves `guitarist-talk.mp4` and
`guitarist-talk.glb` in the current folder.

- `guitarist.glb` is [Guitarist by Grab3D](https://grab3d.com/models/characters/guitarist/),
  public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
  This copy is reduced to 140,000 triangles and 2048 px textures.
- `line.mp3` is a voice designed for this example with
  [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS). It is offered under CC0 1.0
  too, so you can reuse both files in your own tests.
