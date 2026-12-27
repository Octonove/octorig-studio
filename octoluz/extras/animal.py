# SPDX-License-Identifier: MIT
"""Puntos AP-10K sin enviar datos fuera de la máquina."""
from pathlib import Path
import hashlib, sys, json
import numpy as np
import onnxruntime as rt

def modelo():
    p=Path(__file__).with_name('animal.onnx')
    if hashlib.sha256(p.read_bytes()).hexdigest()!='401a657ea5aefcef95ebf321fe62906fb9d9322a484e26dd2bb0b4f49438a91f':
        raise ValueError('Huella de pesos desconocida')
    opt=rt.SessionOptions()
    opt.intra_op_num_threads=3
    opt.inter_op_num_threads=1
    return rt.InferenceSession(str(p),sess_options=opt,providers=['CPUExecutionProvider'])

def inferir(net,imagen):
    datos=((imagen.astype('float32')/255-np.float32([.485,.456,.406]))/np.float32([.229,.224,.225])).transpose(2,0,1)
    x,y=net.run(None,{net.get_inputs()[0].name:datos[None]})
    puntos=np.stack((x.argmax(-1)*.5,y.argmax(-1)*.5,np.minimum(x.max(-1),y.max(-1))),axis=-1)
    return puntos[0].tolist()

if __name__=='__main__':
    tamaño=256*256*3
    entrada=sys.stdin.buffer.read(32*tamaño+1)
    if not entrada or len(entrada)%tamaño:raise ValueError('Tamaño de proyecciones incorrecto')
    red=modelo()
    print(json.dumps([inferir(red,img) for img in np.frombuffer(entrada,np.uint8).reshape(-1,256,256,3)],allow_nan=False))