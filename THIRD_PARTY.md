# Third-party software and data

The root `LICENSE` applies to original code without a different license header.
The following components keep their own licenses and notices.

## The engine in `octoluz/`

Its original code is MIT licensed. The copy in this repository includes:

- **Human face detector**, `octoluz/extras/yunet.onnx`:
  [YuNet from OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet),
  © 2020 Shiqi Yu, MIT. License in `octoluz/extras/yunet-license.txt`.
- **Animal landmarks**, `octoluz/extras/animal.onnx`: RTMPose Animal AP-10K by
  OpenMMLab, [converted by mlboydaisuke](https://huggingface.co/mlboydaisuke/RTMPose-Animal-AP10K-OpenVINO),
  Apache-2.0. License in `octoluz/extras/animal-license.txt`.
- **Movement data**, `octoluz/src/ciclos-cmu.json` and `octoluz/data/`: walking,
  running and jumping curves, 96 single steps and jumps from 47 recordings, and
  small models trained on them, all reduced from the
  [Carnegie Mellon motion capture database](http://mocap.cs.cmu.edu/),
  created with funding from NSF EIA-0196217, through the
  [BVH conversion by Bruce Hahne](https://github.com/una-dinosauria/cmu-mocap).
  Carnegie Mellon asks that the captured data is not resold on its own.
- **Dog gait averages**: adapted from
  [Kano et al., 2016, table 2](https://doi.org/10.1186/s12917-015-0631-2),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

`npm ci` installs these packages from npm, each one with its own license:

| Package | Version | License |
| --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.188.0 | MIT |
| [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk) | 1.32.3 | MIT |
| [playwright-core](https://github.com/microsoft/playwright) | 1.66.1 | Apache-2.0 |
| [zod](https://github.com/colinhacks/zod) | 4.6.7 | MIT |

The engine runs the FFmpeg, the browser and the Python packages (OpenCV, ONNX
Runtime, NumPy) that you install.

## The Blender tools in `octorig/`

- `prepare_mesh.py`, `retarget.py`, `body_motion.py`, `motion_presets.py`,
  `body_blender.py`, `face_math.py`, `speech.py` and `face_blender.py` are
  GPL-3.0-or-later. Their headers identify the license, reproduced in
  `LICENSES/GPL-3.0-or-later.txt`. Blender is a separate GPL-licensed program.
- `vendor/unirig` is an adapted copy of [UniRig](https://github.com/VAST-AI-Research/UniRig),
  commit `6793c6640ff01c8fb389f3993434124bb43d2933`; its MIT license is in
  `vendor/unirig/LICENSE`. The adaptations include SDPA attention, local OPT
  configuration and restricted checkpoint loading. It includes the separately
  licensed components below.
- Michelangelo code in `vendor/unirig/src/model/michelangelo` is GPL-3.0-or-later;
  its license and original headers are retained there.
- Pointcept code in `vendor/unirig/src/model/pointcept` carries its MIT notice.
  Some code includes adaptations from Detectron2 and OpenMMLab, whose
  notices remain in the relevant files; their upstream projects use Apache 2.0.
  A copy of that license is in `LICENSES/Apache-2.0.txt`.
- FlashAttention reference code retains its BSD-3-Clause license in
  `vendor/unirig/src/model/flash-attention-LICENSE`.
- The viewer contains [Three.js](https://threejs.org/) under MIT; its license
  is `viewer/vendor/three/LICENSE`.
- Speech timing optionally uses [Piper](https://github.com/OHF-Voice/piper1-gpl),
  [ONNX](https://onnx.ai/) and [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync).
  Install them separately and check the license of the voice you choose.
- Optional local voice direction uses [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS)
  and its separately downloaded [CustomVoice weights](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice).

The UniRig, TRELLIS.2, TripoSR, TripoSG and Qwen3-TTS weights are downloaded
from their own pages, under the terms you accept there.

## Sample files

`examples/talk/guitarist.glb` is public domain (CC0 1.0), by Grab3D.
[Credits of the example](examples/talk/README.md). The images and videos in
`docs/media/` have [their own terms](MEDIA_LICENSE.md). Your characters and
recordings stay yours.
