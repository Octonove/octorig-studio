# SPDX-License-Identifier: MIT
"""Medición de bordes horizontales sobre el fotograma, sin referencia 3D."""
import numpy as np
import cv2 as cv

def primer_surco(g,cx,cy,d,y_inicial):
    # Separar el borde inferior de la nariz, el pelo claro y el primer
    # surco de la boca. No saltar hasta el mentón ni la sombra del cuello.
    ancho=round(.18*d)
    if ancho<6 or cx-2*ancho<0 or cx+2*ancho>=g.shape[1]:return
    y0=cy+round(.46*d);y1=min(g.shape[0],cy+round(1.7*d))
    if y1-y0<d:return
    perfil=g[y0:y1,cx-ancho:cx+ancho].astype('float32')
    curva=cv.GaussianBlur(np.mean(perfil,axis=1),(1,7),1.3).ravel()
    nariz=int(curva[:round(.42*d)].argmin())
    if curva[nariz]>74:return
    a=nariz+round(.12*d);b=min(len(curva)-4,round(.91*d))
    for k in range(a,b):
        if curva[k]<max(83,curva[nariz]+46) or not curva[k-1]<=curva[k]>=curva[k+1]:continue
        for t in range(k+3,min(len(curva)-3,k+round(.30*d))):
            if curva[k]-curva[t]<35:continue
            if curva[t-1]>=curva[t] and curva[t]<=curva[t+1]:
                # Medir en la línea de contacto o a mitad de la discontinuidad
                # en apertura. Los dientes pueden cortar la banda de sombra.
                u=t
                while u+1<min(len(curva),t+round(.17*d)) and curva[u+1]<curva[t]+19:u+=1
                y=y0+round((t+u)*.5)
                if .98*d<y-cy<1.6*d and abs(y_inicial-y)<.47*d:return y
