# SPDX-License-Identifier: MIT
"""Pares de iris con reflejo y surco en una región de baja luminancia.
Solo recibe la fotografía. No usa puntos del rig ni diferencias temporales."""
import numpy as np
import cv2 as cv

def buscar(im):
    if im.shape != (512,512,3):return
    l=cv.cvtColor(im,cv.COLOR_RGB2GRAY).astype(np.float32)
    media=cv.GaussianBlur(l,(0,0),6)
    dif=cv.GaussianBlur(l,(3,3),.65)-media
    y,x=np.where((dif==cv.dilate(dif,np.ones((9,9),np.uint8)))&(dif>24)&(media<109))
    lista=sorted(((float(dif[j,i]),int(i),int(j)) for j,i in zip(y,x)
                  if 44<i<468 and 66<j<315),reverse=True)[:55]
    opciones=[]
    for a,u,v in lista:
        for b,w,h in lista:
            d=w-u
            if not 35<=d<=207 or abs(h-v)>.14*d or abs(w+u-512)>.6*d:continue
            if min(a,b)<.31*max(a,b):continue
            cx=(u+w)//2;cy=(v+h)//2
            # Ventanas sobre cada ojo y una franja delante del mentón.
            r=max(3,round(.13*d))
            if any(np.percentile(l[j-r:j+r,k-r:k+r],45)>74 for k,j in [(u,v),(w,h)]):continue
            t=round(d*.52)
            zona=l[cy+t:min(510,cy+round(1.49*d)),cx-t:cx+t]
            if zona.size==0:continue
            if np.median(zona)>65:
                # Dos reflejos rodeados de iris oscuro, trufa pigmentada y
                # surco transversal aislado bajo ella. Sólo imagen en reposo.
                if min(a,b)<58 or abs(h-v)>.055*d or abs(cx-256)>.24*d:continue
                nariz=cv.blur(zona,(max(3,round(.27*d)),max(3,round(.14*d))))
                q=max(2,int(.13*d))
                tramo=nariz[:round(.46*d),t-q:t+q]
                if tramo.min()>42:continue
                fondo=np.unravel_index(tramo.argmin(),tramo.shape)[0]
                banda=cv.blur(zona,(max(3,round(.25*d)),2))
                paso=max(3,round(.055*d))
                surco=.5*(np.roll(banda,paso,0)+np.roll(banda,-paso,0))-banda
                yy,xx=np.indices(banda.shape)
                surco-=.24*abs(xx-t)
                surco[(yy<fondo+.145*d)|(yy>=len(zona)-paso)|(abs(xx-t)>q)]=-100
                py,px=map(int,np.unravel_index(surco.argmax(),surco.shape))
                if surco[py,px]<24:continue
                score=min(a,b)+.5*surco[py,px]-abs(v-h)-abs(cx-256)
                opciones.append((score,dict(metodo='Reflejos y trufa',distancia=d,centros=[[u,v],[w,h],[cx-t+px,cy+t+py]])))
                continue
            # El surco de una boca estrecha puede ser más claro o más oscuro que el pelaje.
            c=im[cy+t:cy+t+len(zona),cx-t:cx+t].astype(np.float32)
            rojo=np.maximum(0,c[:,:,0]-c[:,:,1])
            señal=zona+.23*rojo
            base=cv.GaussianBlur(señal,(0,0),max(1.5,.075*d))
            borde=cv.blur(abs(señal-base),(max(3,round(d*.21)),1))
            yy,xx=np.indices(borde.shape)
            pun=borde-.10*abs(xx-t)-.055*abs(yy+t-d)
            pun[(abs(xx-t)>.23*d)|(yy+t<.66*d)|(yy+t>1.31*d)]=-100
            py,px=map(int,np.unravel_index(pun.argmax(),pun.shape))
            if pun[py,px]<2.8:continue
            score=min(a,b)+2*min(float(pun[py,px]),15)-abs(v-h)-.35*abs(cx-256)
            opciones.append((score,dict(metodo='Reflejos y surco local',distancia=d,centros=[[u,v],[w,h],[cx-t+px,cy+t+py]])))
    return max(opciones,key=lambda p:p[0])[1] if opciones else None
