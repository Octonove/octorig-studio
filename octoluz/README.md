# The engine

This folder builds the skeletons, the faces and the scenes behind
`octorig talk`, `octorig rig` and `octorig studio`. It runs on Node.js and
Three.js, on your computer. [Start with the main guide](../README.md).

## Edit a scene by hand

Open the visual editor, in Spanish, to move the characters, the cameras and
the lights of a scene:

```console
npm start --prefix octoluz
```

It opens at the local address printed in the terminal.

## Check the installation

```console
npm run check --prefix octoluz
npm test --prefix octoluz
```

The first command builds a scene, exports an animated character and renders it.
The second runs the tests of the engine.

The original code is MIT licensed. The bundled models and data keep
[their own licenses](../THIRD_PARTY.md).
