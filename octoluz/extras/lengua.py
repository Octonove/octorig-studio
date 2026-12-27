# SPDX-License-Identifier: MIT
"""Pupilas con pigmento circular y lengua expuesta. Solo utiliza la imagen en reposo."""
import numpy as np
import cv2 as cv

def lengua(im):
    r,g,b=im.astype(np.float32).transpose(2,0,1)
    rosa=(r>96)&(r>1.31*g)&(b>.92*g)&(b>.4*r)&(b<.9*r)
    n,_,stats,cc=cv.connectedComponentsWithStats(rosa.astype(np.uint8))
    lenguas=[(float(x),float(y),int(w),int(h)) for (x,y),(u,v,w,h,a) in zip(cc[1:],stats[1:])
             if a>90 and h>=12 and .29*h<w<1.6*h and a>.39*h*w and 65<x<447 and 51<y<488]
    if not lenguas:return
    pigmento=(r>71)&(g>44)&(g>1.65*b)&(r>1.11*g)&(r<2.1*g)
    n,_,stats,cc=cv.connectedComponentsWithStats(pigmento.astype(np.uint8))
    candidatos=[]
    for (x,y),(u,v,w,h,a) in zip(cc[1:],stats[1:]):
        if not (a>32 and .47*h<w<1.65*h and 7<h<79 and 8<x<504 and 8<y<492):continue
        px,py=int(x+.5),int(y+.5)
        parche=g[py-2:py+3,px-2:px+3]
        if np.percentile(parche,30)>35:continue
        candidatos.append((px,py,int(h)))
    validos=[]
    for x,y,w,h in lenguas:
        for i,j,u in candidatos:
            for k,l,v in candidatos:
                d=k-i
                if d<30 or d>251 or abs(l-j)>.17*d or min(u,v)<.106*d or max(u,v)>.45*d:continue
                if max(u,v)>1.65*min(u,v) or abs((i+k)*.5-x)>.26*d or not .63*d<y-(l+j)*.5<2.27*d:continue
                if .14*d<w<.78*d and h<1.44*d:validos.append((abs((i+k)/2-x)+abs(j-l),i,j,k,l,x,y,h))
    if not validos:return
    _,i,j,k,l,x,y,h=min(validos)
    return dict(metodo='Pigmento circular y lengua',centros=[[i,j],[k,l],[int(x),round(y-.36*h)]],distancia=k-i)
