# SPDX-License-Identifier: MIT
"""Medida temporal independiente de huesos, marcas de color y metadatos de acción."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2 as cv
import numpy as np


def cuadros(ruta, silueta):
    cap = cv.VideoCapture(str(ruta))
    try:
        if not cap.isOpened() or abs(cap.get(cv.CAP_PROP_FPS)-24) > .001:
            raise ValueError(f"No se encontró vídeo compatible a 24 fps en {ruta}")
        while True:
            ok, a = cap.read()
            if not ok:
                break
            if silueta:
                if a.shape != (480,640,3):
                    raise ValueError("Se requiere una vista ortográfica de 640 × 480")
                azul,verde,rojo = cv.split(a)
                saturado = cv.max(cv.absdiff(azul,verde),cv.absdiff(verde,rojo))
                if cv.countNonZero(cv.inRange(saturado,60,255)) > 20:
                    raise ValueError("Color detectado en la silueta. Se requieren pases sin marcas")
                gris = cv.resize(verde, (320,240), interpolation=cv.INTER_AREA)
                yield cv.morphologyEx(cv.inRange(gris, 0, 183), cv.MORPH_CLOSE, NUCLEO)
            else:
                if a.shape[0]<180 or abs(a.shape[1]/a.shape[0]-400/180)>.03:
                    raise ValueError("El plano final debe tener proporción 20:9 y al menos 400 × 180")
                yield cv.cvtColor(cv.resize(a, (400,180), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY)
    finally:
        cap.release()


NUCLEO = np.ones((3,3), np.uint8)
ANGULOS = (np.arange(24)+.5)*np.pi/12
RAYOS = np.array([np.cos(ANGULOS),np.sin(ANGULOS)])


def resumen(v):
    return dict(media=float(np.mean(v)),p95=float(np.percentile(v,95)),pico=float(np.max(v)))


def destacados(valores, indices, cantidad=6):
    picos = []
    for i in np.argsort(-valores,kind="stable"):
        f = int(indices[i])
        if all(abs(f-p["f"]) > 3 for p in picos):
            picos.append(dict(f=f,valor=float(valores[i])))
            if len(picos) >= cantidad:
                break
    return picos


def medir(mascaras):
    # Soportes de la envolvente convexa en 24 direcciones. La unión de las
    # dos mitades evita asignar identidad izquierda/derecha en los cruces.
    cotas, retorno, alturas, bajos, centros, cambios = [], [], [], [], [], []
    a = b = None
    for f, c in enumerate(mascaras):
        puntos = cv.findNonZero(c)
        if puntos is None or len(puntos)<160 or len(puntos)>.50*c.size:
            raise ValueError(f"Figura ilegible en F{f}")
        x,y,w,h = cv.boundingRect(puntos)
        if min(x,y,c.shape[1]-x-w,c.shape[0]-y-h)<1:
            raise ValueError(f"Figura recortada en F{f}")
        cotas.append((cv.convexHull(puntos).reshape(-1,2) @ RAYOS).max(axis=0))
        alturas.append(h)
        bajos.append(y+h-1)
        centros.append(float(np.mean(puntos[:,0,1])))
        if b is not None:
            cambios.append(cv.countNonZero(cv.absdiff(c,b))/len(puntos))
        if a is not None:
            # Área que cambia y vuelve en un solo intervalo. Incluye
            # extremidades interiores que no alteran la envolvente.
            rev = cv.bitwise_and(cv.absdiff(b,c), cv.absdiff(a,b))
            retorno.append(cv.countNonZero(rev)/cv.countNonZero(b))
        a,b = b,c
    if len(cotas)<12:
        raise ValueError("Secuencia demasiado corta")
    escala = float(np.quantile(alturas,.85))
    cotas = np.array(cotas)
    acc = np.abs(np.diff(cotas, n=2, axis=0))*100/escala
    # Eje vertical positivo hacia abajo. Los sectores son espaciales, no anatómicos.
    inferior = np.mean(acc[:,:12],axis=1)
    superior = np.mean(acc[:,12:],axis=1)
    masa = np.abs(np.diff(centros,n=2))*100/escala
    eco = np.array(retorno)*100
    piso = np.asarray(bajos)>=np.percentile(bajos,95)-1
    impacto = (~piso[:-2]) & piso[1:-1] & piso[2:]
    contactos = np.flatnonzero(impacto)+1
    local = .36*inferior+.30*superior+.18*masa+.16*eco
    peso = lambda x: float(.45*np.mean(x)+.4*np.percentile(x,95)+.15*np.max(x))
    avisos = []
    if np.max(inferior)>9:
        avisos.append("suavizar_piernas")
    if np.max(superior)>8:
        avisos.append("suavizar_brazos")
    if np.any(impacto) and np.max(masa[impacto])>2.5:
        avisos.append("amortiguar")
    if np.max(eco)>22:
        avisos.append("revisar_salto")
    # El vídeo de un cuerpo inmóvil no puede ser el óptimo del buscador.
    inactivos = int(np.count_nonzero(np.array(cambios)<.002))
    valido = bool(np.mean(cambios)>.035 and inactivos<len(cotas)*.08)
    return dict(valido=valido,cuadros=len(cotas),coste=peso(local),recomendaciones=avisos,
                alturaReferencia=escala, casiInmoviles=inactivos, contactos=contactos.tolist(),
                inferior=resumen(inferior),superior=resumen(superior),vertical=resumen(masa),
                retorno=resumen(eco),picos=destacados(local,np.arange(1,len(cotas)-1)),
                serie=np.round(local,5).tolist()),np.asarray(bajos)


def firma(p):
    with Path(p).open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()


def analizar(lateral,oblicua):
    huellas = dict(lateral=firma(lateral),oblicua=firma(oblicua))
    if huellas["lateral"]==huellas["oblicua"]:
        raise ValueError("Se necesitan dos perspectivas diferentes")
    a,b = [medir(cuadros(p,True)) for p in (lateral,oblicua)]
    if len(a[1])!=len(b[1]) or len(a[1])!=348:
        raise ValueError("Se requieren 348 fotogramas por perspectiva")
    error = float(np.quantile(np.abs(a[1]-b[1]),.95))
    vistas = dict(lateral=a[0],oblicua=b[0])
    valido = bool(error<=2 and all(v["valido"] for v in vistas.values()))
    return dict(valido=valido,coste=float(np.mean([v["coste"] for v in vistas.values()])),
                recomendaciones=sorted(set(a[0]["recomendaciones"]+b[0]["recomendaciones"])),
                p95DesfaseVertical=error,vistas=vistas,sha256=huellas)


def corte(a,b):
    # Cambio de plano deducido exclusivamente de las imágenes.
    cambio = cv.inRange(cv.absdiff(a,b),33,255)
    bandas = cv.countNonZero(cambio[:,:110])+cv.countNonZero(cambio[:,-110:])
    if cv.countNonZero(cambio)<=.5*cambio.size or bandas<=.5*220*180:
        return False
    # Una textura fina que se desplaza puede sustituir más de la mitad
    # de los píxeles. Pedir evidencia también al promediar bloques 8 × 10.
    bajos = [cv.resize(x,(50,18),interpolation=cv.INTER_AREA) for x in (a,b)]
    return bool(cv.absdiff(*bajos).mean()>20)


def flujo_tripleta(a,b,c):
    # Salen del cuadro central dos trayectorias que comparten cada rasgo.
    # Compensar el movimiento común de las bandas exteriores de la cámara.
    semillas = cv.goodFeaturesToTrack(b, maxCorners=300,qualityLevel=.006,minDistance=5)
    if semillas is None:
        return None
    xy = semillas.reshape(-1,2)
    valido = np.ones(len(xy),dtype=bool)
    acc = np.zeros_like(xy)
    for destino in (a,c):
        q,estado,e = cv.calcOpticalFlowPyrLK(
            b,destino,xy,None,winSize=(15,15),maxLevel=2,
            criteria=(cv.TERM_CRITERIA_EPS|cv.TERM_CRITERIA_COUNT,12,.02))
        valido &= (estado.ravel()>0)&(e.ravel()<18)&(q>=0).all(1)&(q<[400,180]).all(1)
        acc += q-xy
    lateral = valido & (np.abs(xy[:,0]-200)>90)
    centro = valido & (np.abs(xy[:,0]-200)<59)
    if lateral.sum()<10 or centro.sum()<8:
        return None
    camara = np.median(acc[lateral],axis=0)
    residual = np.linalg.norm(acc[centro]-camara,axis=1)
    # P90 para evitar que una única correspondencia falsa domine un cuadro.
    p90 = np.quantile(residual,.9)
    region = np.s_[10:170,140:260]
    aa,bb,cc = a[region],b[region],c[region]
    retorno = cv.subtract(cv.min(cv.absdiff(bb,aa),cv.absdiff(bb,cc)),cv.absdiff(aa,cc))
    eco = float(np.mean(retorno>32))*100
    return dict(p90=float(p90),eco=eco,camara=float(np.linalg.norm(camara)),
                coste=float(.8*p90+.2*eco),rasgos=int(centro.sum()))


def medir_cine(imagenes):
    a = b = None
    cortes,congelados,medidas = [],[],[]
    n = 0
    for f,c in enumerate(imagenes):
        n = f+1
        if b is not None:
            if corte(b,c):
                cortes.append(f)
                a = b = None
            elif cv.absdiff(b,c).mean()<.35:
                congelados.append(f)
        if a is not None:
            m = flujo_tripleta(a,b,c)
            if m is not None:
                medidas.append(dict(f=f-1,**m))
        a,b = b,c
    if n<12 or not medidas:
        raise ValueError("No hay suficientes rasgos o fotogramas para medir la toma")
    planos = []
    for inicio,fin in zip([0]+cortes,cortes+[n]):
        filas = [m for m in medidas if inicio<=m["f"]<fin]
        cobertura = len(filas)/max(1,fin-inicio-2)
        tramo = dict(inicio=inicio,finIncluido=fin-1,cobertura=cobertura)
        if filas:
            for k in ("p90","eco","camara","coste"):
                tramo[k] = resumen([m[k] for m in filas])
            tramo["picos"] = destacados(np.array([m["coste"] for m in filas]),[m["f"] for m in filas],3)
        planos.append(tramo)
    valores = np.array([m["coste"] for m in medidas])
    picos = destacados(valores,[m["f"] for m in medidas],8)
    valido = not congelados and all(p["cobertura"]>=.8 for p in planos)
    return dict(valido=valido,cuadros=n,cortes=cortes,congelados=congelados,planos=planos,
                picos=picos,coste=float(.65*np.mean(valores)+.35*np.percentile(valores,95)),
                serie=medidas)


def cine(ruta):
    return dict(medir_cine(cuadros(ruta,False)),sha256=firma(ruta))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cine",action="store_true")
    parser.add_argument("videos",nargs="+",type=Path)
    parser.add_argument("salida",type=Path)
    args = parser.parse_args()
    if args.salida.exists() or len(args.videos)!=(1 if args.cine else 2):
        parser.error("Se esperan dos vistas o una película y una ruta de salida nueva")
    cv.setNumThreads(1)
    datos = cine(*args.videos) if args.cine else analizar(*args.videos)
    texto = json.dumps(datos,ensure_ascii=False,allow_nan=False,indent=2)
    with args.salida.open("x",encoding="utf-8") as f:
        f.write(texto)


if __name__=="__main__":
    main()
