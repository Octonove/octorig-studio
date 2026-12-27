# SPDX-License-Identifier: MIT
"""Busca dos regiones oscuras compactas y un morro alargado en una foto sin marcas."""
import cv2 as cv
import numpy as np

def perfil(rgb):
    if rgb.shape!=(512,512,3):return
    l=cv.GaussianBlur(cv.cvtColor(rgb,cv.COLOR_RGB2GRAY).astype(np.float32),(3,3),.68)
    fondo=np.linalg.norm(rgb.astype(np.float32)-[16,23,33],axis=2)<3
    centros=[]
    t=np.arange(20)*np.pi/10
    for radio in [5,7,9,12,16,20]:
        n=radio*2+1
        g=cv.GaussianBlur(l,(n,n),.4*radio)
        anillo=cv.GaussianBlur(l,(0,0),1.45*radio)
        d=anillo-g
        y,x=np.where((d==cv.dilate(d,np.ones((9,9),np.uint8)))&(d>18)&(g<85))
        for u,v in zip(x,y):
            if not (60<u<452 and 59<v<278):continue
            borde=np.rint(v+1.18*radio*np.sin(t)).astype(int),np.rint(u+1.53*radio*np.cos(t)).astype(int)
            if np.mean(fondo[borde])>.19:continue
            p=l[borde]-g[v,u]
            if np.mean(p>17)<.68:continue
            fuerza=float(d[v,u]+np.percentile(p,26)*.55)
            centros.append((fuerza,int(u),int(v),radio))
    candidatos=[]
    centros=sorted(centros,reverse=True)[:55]
    for a,x,y,r in centros:
        for b,u,v,s in centros:
            d=u-x
            if not 6.4*max(r,s)<d<17*min(r,s) or not 54<d<182:continue
            if abs(y-v)>.093*d or abs(r-s)>.42*max(r,s):continue
            cx=(x+u)//2;cy=(y+v)//2
            # Buscar un núcleo pigmentado rodeado de piel y el valle bajo el hocico.
            if cy+d*1.22>=493:continue
            alto=round(d*.86)
            ancho=round(d*.39)
            z=l[cy+alto:min(cy+2*d,500),cx-ancho:cx+ancho]
            if z.size==0:continue
            p=cv.blur(z,(round(d*.27),round(d*.31)))
            g=cv.blur(z,(round(d*.31),3))
            paso=round(d*.056)
            surco=.5*(np.roll(g,paso,axis=0)+np.roll(g,-paso,axis=0))-g
            yy,xx=np.indices(z.shape)
            largo=(yy+alto)/d
            # La frontera de la mejilla puede ser más oscura que la costura.
            val=surco-.69*abs(xx-ancho)-19*abs(largo-1.42)
            nariz=np.roll(p,round(.31*d),axis=0)
            val[(nariz>76)|(largo<1.17)|(largo>1.91)|(abs(xx-ancho)>.20*d)|(yy>=len(z)-paso)]=-100
            h,k=map(int,np.unravel_index(val.argmax(),val.shape))
            if val[h,k]<3:continue
            bloque=z[:max(1,round(.33*d)),ancho-round(.16*d):ancho+round(.16*d)]
            if not bloque.size:continue
            nota=-.62*float(bloque.std())-.25*float(bloque.mean())+min(a,b)+.17*max(a,b)-.50*abs(y-v)-.18*abs(cx-256)+.21*val[h,k]-.55*abs(r-s)
            if nota<40:continue
            candidatos.append((float(nota),[[x,y],[u,v],[cx-ancho+k,cy+alto+h]]))
    if candidatos:
        valor,pts=max(candidatos)
        from borde_labial import primer_surco
        x,y=pts[0];u,v=pts[1]
        borde=primer_surco(l,pts[2][0],(y+v)//2,u-x,pts[2][1])
        if borde is not None:pts[2][1]=borde
        return dict(metodo='Órbitas compactas y perfil nasal',centros=pts,distancia=pts[1][0]-pts[0][0],nota=round(valor,3))
