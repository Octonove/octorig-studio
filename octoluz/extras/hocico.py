# SPDX-License-Identifier: MIT
"""Analiza un retrato oscuro a partir de dos narinas y bordes de órbita.
El observador recibe un fotograma sin puntos proyectados ni datos del rig."""
import cv2 as cv
import numpy as np

def morro(im):
    if im.shape != (512,512,3):return
    l=cv.cvtColor(im,cv.COLOR_RGB2GRAY).astype(np.float32)
    if np.median(l[160:335,218:294])>87 or l.std()<4:return
    g=cv.GaussianBlur(l,(5,5),1.)
    valle=cv.GaussianBlur(g,(0,0),6)-g
    y,x=np.where((valle==cv.dilate(valle,np.ones((9,9),np.uint8)))&(valle>6))
    candidatos=sorted([(float(valle[j,i]),int(i),int(j)) for j,i in zip(y,x)
                 if 133<i<379 and 207<j<397 and g[j,i]<80],reverse=True)[:30]
    # Respuesta de un borde curvo por semicírculos. Evita seguir líneas de
    # la cornamenta que atraviesan la ventana sin delimitar una región.
    sobel=np.hypot(cv.Sobel(g,-1,1,0),cv.Sobel(g,-1,0,1))
    e=cv.GaussianBlur(np.minimum(sobel,54),(0,0),2)
    opciones=[]
    for a,u,v in candidatos:
        for b,w,h in candidatos:
            d=w-u
            if not 19<=d<=78 or abs(v-h)>.21*d or abs(w+u-512)>1.65*d or min(a,b)<.41*max(a,b):continue
            cx=(u+w)//2;cy=(v+h)//2
            # Buscar el borde transversal de la boca bajo el hocico.
            ancho=round(.41*d);ini=cy+round(.45*d);fin=min(501,cy+round(1.38*d))
            region=g[ini:fin,cx-ancho:cx+ancho]
            if len(region)<7:continue
            perfil=np.median(region,axis=1)
            k=int(np.argmin(perfil))
            if float(np.percentile(perfil,80)-perfil[k])<6 or k<2 or k>=len(perfil)-1:continue
            for sep in np.arange(1.4,2.52,.1):
                r=max(3,round(.2*d))
                izquierda=cx-round(.5*d*sep);derecha=cx+round(.5*d*sep)
                ys=np.arange(max(64,cy-round(3.2*d)),cy-round(1.58*d),2)
                if not len(ys):continue
                arcos=[]
                for x0 in [izquierda,derecha]:
                    anillo=[]
                    for t in np.arange(0,6.27,.7854):
                        anillo.append(e[ys+round(.84*r*np.sin(t)),x0+round(r*np.cos(t))])
                    arcos.append(np.mean(anillo,axis=0)-.44*e[ys,x0])
                puntuacion=np.minimum(*arcos)-.14*np.abs(arcos[1]-arcos[0])-.051*abs(ys-cy+2.35*d)
                i=int(np.argmax(puntuacion));y0=int(ys[i])
                if puntuacion[i]<3.8 or min(g[y0,izquierda],g[y0,derecha])<12:continue
                puntos=[[izquierda,y0],[derecha,y0],[cx,ini+k]]
                valor=min(a,b)+puntuacion[i]-.38*abs(v-h)-.15*abs(cx-256)-2*abs(sep-1.83)
                opciones.append((float(valor),dict(metodo='Narinas, surco y órbitas',distancia=derecha-izquierda,centros=puntos)))
    return max(opciones,key=lambda q:q[0])[1] if opciones else None
