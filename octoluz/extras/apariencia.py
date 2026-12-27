# SPDX-License-Identifier: MIT
"""Medidas sobre RGB. Sin acceso a coordenadas, tiempo del clip o identidades."""
import numpy as np
import cv2 as cv

def nucleo(g,u,v,d):
    # Buscar un mínimo entre dos flancos claros a escala de la esclerótica.
    r=max(1,round(.028*d))
    s=cv.blur(g,(2*r+1,2*r+1))
    w=round(d*.135)
    yy,xx=np.mgrid[-round(.1*d):round(.1*d)+1,-round(.12*d):round(.12*d)+1]
    y=yy+v;x=xx+u
    if y.min()<0 or y.max()>=512 or x.min()<w or x.max()>=512-w:return
    q=np.minimum(s[y,x-w],s[y,x+w])-s[y,x]-.9*np.hypot(xx,yy)
    j=np.unravel_index(q.argmax(),q.shape)
    if q[j]>9:return int(x[j]),int(y[j])

def labios_rgb(im,r):
    a,b,m=r['centros'];d=r['distancia']
    x=round((a[0]+b[0])*.5);y=round((a[1]+b[1])*.5)
    g=cv.cvtColor(im,cv.COLOR_RGB2GRAY).astype(np.float32)
    l=cv.blur(g,(round(.46*d)|1,3))
    h=round(.105*d)
    yy,xx=np.mgrid[:512,:512]
    val=(np.roll(l,h,0)+np.roll(l,-h,0))*.5-l
    z=val-.58*abs(xx-m[0])-.42*abs(yy-y-1.11*d)
    z[(abs(xx-x)>.37*d)|(yy<y+.88*d)|(yy>y+1.48*d)|(yy>=512-h)]=-999
    v,u=np.unravel_index(z.argmax(),z.shape)
    if z[v,u]>9:r['centros'][2]=[int(u),int(v)]
    return r

def lateral(im):
    # Franja interorbital con dos regiones pigmentadas a los lados. Exigir
    # señal local de iris o brillo en cada lado y masa oscura bajo la nariz.
    g=cv.cvtColor(im,cv.COLOR_RGB2GRAY).astype(np.float32)
    _,l,stats,_=cv.connectedComponentsWithStats((g>174).astype(np.uint8))
    R,G,B=im.astype(np.float32).transpose(2,0,1)
    color=(R>G+6)&(G<31)&(B<30)&(R<50)
    brillo=g-cv.GaussianBlur(g,(0,0),3.7)
    for k,(i,j,w,h,a) in enumerate(stats):
        if not (k and 40<j<192 and 94<h<220 and 32<w<h*.8 and .11*h*h<a<.45*h*h and j+1.7*h<508):continue
        filas,cols=np.where(l[j:j+h,i:i+w]==k)
        eje=lambda t:round(i+float(np.median(cols[abs(filas-t*h)<.09*h])))
        if not np.any(abs(filas-.34*h)<.09*h) or not np.any(abs(filas-.86*h)<.09*h):continue
        x=eje(.34);u=eje(.86)
        if abs(x-256)>75 or abs(u-x)>.36*h:continue
        y=j+round(.37*h);d=round(h*.66)
        pts=[]
        for signo in [-1,1]:
            cx=x+signo*(d//2);r=round(.18*d)
            if np.mean(g[y-r:y+r,cx-r:cx+r]<75)<.54:break
            Y,X=np.mgrid[y-r:y+r,cx-r:cx+r]
            z=cv.blur(color.astype('float32'),(5,5))[Y,X]*38
            luz=np.where((g[Y,X]<164)&(g[Y,X]>32),np.clip(brillo[Y,X],0,46),0)
            s=np.maximum(z,luz)-1.12*np.hypot(Y-y,X-cx)
            ind=np.unravel_index(s.argmax(),s.shape)
            if s[ind]<7:break
            pts.append([int(X[ind]),int(Y[ind])])
        if len(pts)!=2 or abs(pts[0][1]-pts[1][1])>.18*d:continue
        distancia=pts[1][0]-pts[0][0]
        if not .77*d<distancia<1.24*d:continue
        # Buscar el límite inferior del hocico en bandas horizontales.
        v=j+h
        q=cv.blur(g,(round(.37*d)|1,5))
        Y,X=np.mgrid[v+round(.28*d):v+round(.85*d),u-round(.33*d):u+round(.33*d)]
        if np.percentile(g[v:v+round(.38*d),u-d//4:u+d//4],60)>83:continue
        z=q[Y,X]+.27*abs(X-u)-.09*(Y-v)
        if z.min()>42:continue
        ind=np.unravel_index(z.argmin(),z.shape)
        pts.append([int(X[ind]),int(Y[ind])])
        return dict(metodo='Iris lateral y trufa',centros=pts,distancia=distancia)
