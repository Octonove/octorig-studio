# SPDX-License-Identifier: MIT
"""Puntos de contraste en una proyección local. No requiere red ni almacena imágenes."""
from pathlib import Path
import cv2 as cv
import sys, json, numpy as np
cv.setNumThreads(1)
imagen=np.frombuffer(sys.stdin.buffer.read(512*512*3),np.uint8).reshape((512,512,3))
red=cv.FaceDetectorYN.create(str(Path(__file__).with_name('yunet.onnx')),'',(512,512),.7,.3,32)
_,caras=red.detect(cv.cvtColor(imagen,cv.COLOR_RGB2BGR))
print(json.dumps(caras.tolist() if caras is not None else []))
