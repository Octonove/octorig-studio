# SPDX-License-Identifier: MIT
"""Localización a partir de una sola vista RGB, sin malla ni mapas de movimiento."""
import cv2 as cv
import numpy as np

def par_humano(im,r):
    g=cv.cvtColor(im,cv.COLOR_RGB2GRAY)
    cajas=cv.CascadeClassifier(cv.data.haarcascades+'haarcascade_eye.xml').detectMultiScale(
          g,scaleFactor=1.07,minNeighbors=4,minSize=(22,22))
    iz,de,boca=r['centros']
    x0=(iz[0]+de[0])*.5
    y0=(iz[1]+de[1])*.5
    d=r['distancia']
    candidatos=[(int(x+w//2),int(y+h//2),int(w)) for x,y,w,h in cajas]
    pares=[]
    for x,y,a in candidatos:
        for u,v,b in candidatos:
            s=u-x
            if not .63*d<s<1.38*d or abs(y-v)>.17*s or abs(a-b)>.33*s:continue
            if not .38*s<=min(a,b)<=max(a,b)<.94*s:continue
            e=abs(.5*(x+u)-x0);f=abs(.5*(y+v)-y0)
            if e>.3*d or f>.34*d or abs(boca[0]-.5*(x+u))>.39*s:continue
            if not .78*s<boca[1]-.5*(y+v)<1.65*s:continue
            pares.append((e+f+abs(a-b)+abs(y-v),x,y,u,v))
    if pares:
        _,x,y,u,v=min(pares)
        return dict(metodo='Haar de rostro y dos ojos',centros=[[x,y],[u,v],boca],distancia=u-x)

def anillos(im):
    if im.shape!=(512,512,3):return
    g=cv.GaussianBlur(cv.cvtColor(im,cv.COLOR_RGB2GRAY).astype(np.float32),(5,5),.95)
    color=cv.GaussianBlur(im.astype(np.float32),(5,5),1)
    # La pupila oscura debe estar rodeada por iris, contorno oscuro y piel.
    # Medimos la corona en un abanico inferior para admitir el párpado superior.
    vec=cv.GaussianBlur(g,(0,0),5)-g
    y,x=np.where((vec==cv.dilate(vec,np.ones((7,7),np.uint8)))&(vec>13)&(g<100))
    ok=(y>52)&(y<315)&(x>54)&(x<458)
    y=y[ok];x=x[ok]
    if not len(x):return
    t=np.linspace(.09,3.05,15)
    posibles=[]
    for radio in range(6,22):
        def ind(k):return (y[:,None]+np.rint(.78*radio*k*np.sin(t)).astype(int),x[:,None]+np.rint(radio*k*np.cos(t)).astype(int))
        centro=g[y,x][:,None]
        iris=g[ind(.75)];borde=g[ind(1.18)];piel=g[ind(1.6)]
        crom=color[ind(.75)]
        sat=np.median(crom.max(axis=2)-crom.min(axis=2),axis=1)
        calidad=np.median(np.minimum(iris-centro,iris-borde),axis=1)
        retorno=np.median(piel-borde,axis=1)
        puntos=np.where((sat>29)&(calidad>12)&(retorno>12))[0]
        for j in puntos:
            # Una franja escleral ayuda a separar el dibujo del pelaje del iris.
            blanco=np.percentile(color[ind(1.62)][j].min(axis=1),68)
            posibles.append((float(calidad[j]+.27*retorno[j]+.66*blanco),int(x[j]),int(y[j]),radio))
    pares=[]
    for a,x,y,r in posibles:
        for b,u,v,s in posibles:
            d=u-x
            if not 4.6*max(r,s)<d<12*min(r,s) or abs(y-v)>.2*d or abs(r-s)>.51*max(r,s):continue
            cx=(u+x)//2;cy=(v+y)//2
            # Mancha central sobre el surco, con bandas claras a ambos lados.
            k=round(.18*d)
            z=g[cy+round(.48*d):min(504,cy+round(1.52*d)),cx-2*k:cx+2*k]
            if len(z)<3*k or z.shape[1]!=4*k:continue
            nariz=cv.blur(z,(k,k))
            sim=(np.roll(nariz,-k,1)+np.roll(nariz,k,1))*.5-nariz
            sim[:, :k]=-100;sim[:,3*k:]=-100;sim[3*k:]=-100
            j,i=np.unravel_index(sim.argmax(),sim.shape)
            if sim[j,i]<19:continue
            valle=cv.blur(z,(k,3))
            paso=round(.085*d)
            contraste=(np.roll(valle,paso,0)+np.roll(valle,-paso,0))*.5-valle
            yy,xx=np.indices(z.shape)
            score=contraste-.31*abs(xx-i)
            score[(yy<j+1.11*k)|(yy>=len(z)-paso)|(abs(xx-i)>k)]=-100
            f,h=map(int,np.unravel_index(score.argmax(),score.shape))
            if score[f,h]<10:continue
            puntos=[[x,y],[u,v],[cx-2*k+h,cy+round(.48*d)+f]]
            pares.append((min(a,b)+.14*score[f,h]-abs(r-s)-.2*abs(y-v),puntos))
    if pares:
        pts=max(pares)[1]
        return dict(metodo='Pupila, corona y hocico',centros=pts,distancia=pts[1][0]-pts[0][0])
