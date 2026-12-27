# SPDX-License-Identifier: MIT
"""Observación independiente de tres imágenes RGB. Nunca lee metadatos de la malla."""
import numpy as np
import cv2 as cv
import sys,json
cv.setNumThreads(1)
def gris(im):
    return cv.GaussianBlur(cv.cvtColor(im,cv.COLOR_RGB2GRAY),(5,5),1.2)
def clasico(im):
    g=gris(im)
    if g.std()<5:return
    haar=cv.CascadeClassifier(cv.data.haarcascades+'haarcascade_frontalface_default.xml')
    cajas=haar.detectMultiScale(g,scaleFactor=1.09,minNeighbors=5,minSize=(92,92))
    if len(cajas):
        x,y,w,h=map(float,max(cajas,key=lambda q:q[2]*q[3]))
        cx=x+w*.5;cy=y+h*.415;ancho=w*.41;tipo='Haar y surcos'
    else:
        cx=256.;cy=220.;ancho=112.;tipo='Contraste bilateral'
    # Máximos de contraste que no coincidan con un borde del fondo plano.
    f=g.astype('float32')
    d=cv.GaussianBlur(f,(0,0),12)-cv.GaussianBlur(f,(0,0),2.3)
    y,x=np.mgrid[:512,:512]
    rango=(abs(y-cy)<ancho*(.4 if len(cajas) else 1.19))&(abs(x-cx)<ancho*1.1)
    neutro=(im==[16,23,33]).all(axis=2)
    valido=cv.erode((~neutro).astype('uint8'),np.ones((13,13),'uint8'))>0
    j,i=np.where((d==cv.dilate(d,np.ones((13,13),'uint8')))&(d>11)&rango&valido)
    puntos=sorted([(float(d[v,u]),int(u),int(v)) for u,v in zip(i,j)],reverse=True)[:110]
    pares=[]
    for a,l,t in puntos:
        for b,r,h in puntos:
            sep=r-l
            if not (.54*ancho<sep<1.94*ancho and abs(h-t)<.23*sep and l<cx+.09*sep and r>cx-.09*sep):continue
            u,v=(l+r)/2,(h+t)/2
            razon=abs(sep-ancho)/ancho
            nota=min(a,b)+.35*max(a,b)-.28*abs(a-b)-.93*abs(t-h)-.48*abs(u-cx)
            nota-=(148 if len(cajas) else 32)*razon+(1.33 if len(cajas) else .14)*abs(v-cy)
            pares.append((nota,l,t,r,h))
    if not pares:return
    nota,l,t,r,h=max(pares)
    if nota<0:return
    sep=r-l;u=int((l+r)/2);v=int((h+t)/2)
    # Valle alargado horizontal. La boca no se busca sobre la diferencia con el gesto.
    delta=max(3,int(.07*sep))
    banda=cv.blur(f,(max(5,int(.45*sep)),3))
    surco=(np.roll(banda,-delta,0)+np.roll(banda,delta,0))*.5-banda
    yy,xx=np.mgrid[:512,:512]
    rojo=im[:,:,0].astype('float32')-im[:,:,1].astype('float32')
    score=surco+.17*cv.blur(rojo,(17,9))-.33*abs(xx-u)-(.63 if len(cajas) else .24)*abs(yy-v-1.0*sep)
    score[(abs(xx-u)>.29*sep)|(yy<v+.73*sep)|(yy>v+1.6*sep)|(yy>=510-delta)|(~valido)]=-1e6
    py,px=np.unravel_index(score.argmax(),score.shape)
    if score[py,px]<2:return
    return dict(metodo=tipo,centros=[[l,t],[r,h],[int(px),int(py)]],distancia=sep)
def hallar(im):
    from lengua import lengua
    visible=lengua(im)
    if visible:return visible
    from rostro_oscuro import buscar
    from apariencia import lateral,labios_rgb
    par=lateral(im)
    if par:return par
    r=clasico(im)
    from hocico import morro
    from iris import par_humano,anillos
    segundo=buscar(im)
    if r and r['metodo']=='Haar y surcos':
        if segundo and segundo['metodo']=='Reflejos y trufa':
            if r['centros'][0][1]>segundo['centros'][0][1]+segundo['distancia'] or abs(r['centros'][0][1]-segundo['centros'][0][1])<.1*segundo['distancia']:return segundo
        par=par_humano(im,r)
        return labios_rgb(im,par) if par else r
    from perfil import perfil
    return anillos(im) or perfil(im) or morro(im) or segundo or r
def observar(planos,res=None):
    res=res or hallar(planos[0])
    if not res:return dict(alertas=['El observador no confirma la cara'],penalizacion=3)
    a,b,c=map(lambda p:gris(p).astype(float),planos)
    d=res['distancia'];y,x=np.mgrid[:512,:512]
    avisos=[];ojos=[];coste=0
    for i,(u,v) in enumerate(res['centros']):
        radio=np.hypot((x-u)/d,(y-v)*1.5/d)
        recorte=radio<(.29 if i<2 else .46)
        señal=(b if i<2 else c)-a
        intensidad=float(np.percentile(abs(señal[recorte]),91))
        cambio=float(np.sum(np.abs(señal[recorte]))/max(1,np.sum(abs(señal))))
        if i<2:
            iris=recorte
            if res.get('metodo')=='Haar de rostro y dos ojos':
                from apariencia import nucleo
                punto=nucleo(a,u,v,d)
                if punto:
                    cx,cy=punto
                    iris=np.hypot(x-cx,2.25*(y-cy))<.192*d
            antes=np.percentile(a[iris],80)-np.percentile(a[iris],6)
            despues=np.percentile(b[iris],80)-np.percentile(b[iris],6)
            resto=float(despues/max(1,antes))
            if res.get('metodo')=='Órbitas compactas y perfil nasal':
                # En un iris oscuro, medir la supervivencia de la pupila.
                # La textura de piel a rayas conserva contraste tras el cierre.
                pupila=(radio<.12)&(a<np.percentile(a[recorte],24))
                if pupila.sum()>20:
                    umbral=np.percentile(a[pupila],85)+13
                    resto=float(np.mean(b[pupila]<=umbral))
            if res.get('metodo')=='Iris lateral y trufa':
                def pigmento(im):
                    r,g,b=im.astype(float).transpose(2,0,1)
                    return (r>g+6)&(g<31)&(b<30)&(r<50)
                region=(radio<.155)&pigmento(planos[0])
                if region.sum()>22:
                    intensidad=float(np.percentile(abs(señal[region]),91))
                    resto=float(pigmento(planos[1])[region].mean())
            ok=intensidad>8 and cambio>.065 and resto<.85
            ojos.append(dict(cierre=ok,cambio=round(intensidad,2),fraccion=round(cambio,3),resto=round(resto,3)))
            if not ok:avisos.append('Cierre visual dudoso '+str(i+1))
            coste+=min(1.5,resto)
        else:
            ok=intensidad>10 and cambio>.29
            boca=dict(visible=ok,cambio=round(intensidad,2),fraccion=round(cambio,3))
            if not ok:avisos.append('Movimiento oral insuficiente o desplazado')
            coste+=max(0,.5-cambio)+max(0,12-intensidad)/12
    return dict(**res,ojos=ojos,boca=boca,penalizacion=round(coste,3),alertas=avisos)
if __name__=='__main__':
    from perfil import perfil
    datos=sys.stdin.buffer.read(12*512*512*3+1)
    vistas=np.frombuffer(datos,np.uint8).reshape((-1,3,512,512,3))
    if len(vistas) not in [1,4]:raise ValueError('Número de vistas inválido')
    r=observar(vistas[0])
    if len(vistas)>1 and r['alertas']:
        # Puntuar únicamente imágenes neutras, antes de examinar los gestos.
        opciones=[(perfil(v[0]),j) for j,v in enumerate(vistas) if j]
        opciones=[(q['nota'],j,q) for q,j in opciones if q]
        if opciones:
            nota,j,ref=max(opciones)
            s=observar(vistas[j],ref)
            if nota>62 and len(opciones)>1:
                s.update(vista=j,frontal=r)
                r=s
    print(json.dumps(r,allow_nan=False))
