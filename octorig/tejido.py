"""Ajuste local de la superficie en el espacio de enlace, guiado por varias poses."""
from pathlib import Path
import sys
import json
import numpy as np
from .glb import GLB


def magnitud(v):
    return np.linalg.norm(v,axis=-1)


def area(v):
    return np.cross(v[:,1]-v[:,0], v[:,2]-v[:,0])


def ajustar(g,clip):
    m=g.doc['meshes'][0]
    p=m['primitives'][0]
    node=next(i for i,n in enumerate(g.nodes) if n.get('mesh')==0)
    anim=g.animations[clip]
    ch=next(c for c in anim['channels'] if c['target']==dict(node=node,path='weights'))
    sam=anim['samplers'][ch['sampler']]
    ts=g.accessor(sam['input']).ravel()
    ws=g.accessor(sam['output']).reshape(len(ts),-1)
    pos=g.accessor(p['attributes']['POSITION']).astype(float)
    ids=g.accessor(p['attributes']['JOINTS_0']).astype(int)
    weights=g.accessor(p['attributes']['WEIGHTS_0'])
    skin=g.doc['skins'][g.nodes[node]['skin']]
    inv=g.accessor(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    ix=g.accessor(p['indices']).reshape(-1,3).astype(int)
    informe=[]
    binario=bytearray(g.binary)
    if clip=='parkour':
        # No separar costuras UV ni actuar sobre grupos rígidos. Esta máscara
        # afecta exclusivamente al corrector de codos y rodillas, nunca al labio.
        _,indice,cuenta=np.unique(pos,axis=0,return_inverse=True,return_counts=True)
        uniones=cuenta[indice.ravel()]>1
        rigidos=weights.max(axis=1)>=.985
        protegido=uniones|rigidos
    for nombre in m['extras']['octorig']['tejidos']:
        j=m['extras']['targetNames'].index(nombre['nombre'])
        k=p['targets'][j]['POSITION']
        soporte=magnitud(g.accessor(k))
        mask=soporte>.0005
        tri=ix[mask[ix].all(1)]
        vertices,orden=np.unique(tri,return_inverse=True)
        loc=orden.reshape(-1,3)
        xyz=pos[vertices]
        ref=magnitud(area(xyz[loc]))
        validos=ref>2e-10
        ref=ref[validos]
        loc=loc[validos]
        if len(ref)<100:
            raise ValueError('Banda de pesos insuficiente')
        poses=[]
        # Tres fases separadas de máxima flexión y una pose intermedia de contraste.
        for inicio,fin in [(0,len(ts)),(0,22),(22,46),(46,len(ts))]:
            i=inicio+int(ws[inicio:fin,j].argmax())
            if i in [x[0] for x in poses] or ws[i,j]<.02:
                continue
            mundo=g.pose(clip,float(ts[i]),surfaces=False)['world']
            matrices=np.asarray([mundo[l] for l in skin['joints']])@inv
            piel=np.einsum('nk,nkij->nij',weights[vertices],matrices[ids[vertices]])
            x=np.einsum('nij,nj->ni',piel[:,:3,:3],xyz)+piel[:,:3,3]
            poses.append((i,x,piel[:,:3,:3]*ws[i,j],area(x[loc])))
        def medir(delta):
            out=[]
            for i,x,jac,antes in poses:
                u=x+np.einsum('nij,nj->ni',jac,delta)
                normales=area(u[loc])
                r=magnitud(normales)/ref
                out.append(dict(frame=i,error=float(np.median(abs(1-r))),p10=float(np.percentile(r,10)),
                    media=float(np.mean(abs(1-r))),inversiones=int(np.sum((normales*antes).sum(1)<=0))))
            return out
        delta=np.zeros_like(xyz)
        base=medir(delta)
        seguro=np.clip((soporte[vertices]-.0005)/.001,0,1)[:,None]
        if clip=='parkour':
            seguro[protegido[vertices]]=0.
        # Proyección de restricciones de área. El gradiente se transporta por la
        # transpuesta de la matriz de piel para conservar la pose de enlace.
        for paso in range(14):
            acum=np.zeros_like(xyz)
            total=np.zeros((len(xyz),1))
            for i,x,jac,_ in poses:
                u=x+np.einsum('nij,nj->ni',jac,delta)
                tr=u[loc]
                normales=area(tr)
                largo=magnitud(normales)
                normales/=np.maximum(1e-12,largo[:,None])
                g0=np.cross(tr[:,1]-tr[:,2],normales)
                g1=np.cross(tr[:,2]-tr[:,0],normales)
                grad=np.stack([g0,g1,-g0-g1],axis=1)
                grad=np.einsum('naji,naj->nai',jac[loc],grad)
                error=(ref-largo)/np.maximum(1e-10,(grad**2).sum((1,2)))
                correccion=error[:,None,None]*grad
                for d in range(3):
                    np.add.at(acum,loc[:,d],correccion[:,d])
                    np.add.at(total,loc[:,d],1.)
            delta+=.76*seguro*acum/np.maximum(total,1.)
            delta*=np.minimum(1,.0025/np.maximum(magnitud(delta),1e-9))[:,None]
        # Evitar cambios de orientación en triángulos finos y conservar el contorno
        # de la banda para no abrir costuras con el tejido circundante.
        borde=np.unique(ix[mask[ix].any(1)&~mask[ix].all(1)])
        delta[np.isin(vertices,borde)]=0
        for paso in range(6):
            riesgo=np.zeros(len(loc),bool)
            for i,x,jac,antes in poses:
                u=x+np.einsum('nij,nj->ni',jac,delta)
                riesgo|=(area(u[loc])*antes).sum(1)<.25*(antes*antes).sum(1)
            if not np.any(riesgo):
                break
            delta[np.unique(loc[riesgo])]*=.25
        seleccionado=base
        escala=0
        for factor in (1.,.5,.25):
            prueba=medir(delta*factor)
            if all(p['inversiones']<=q['inversiones'] and p['media']<=q['media'] and p['error']<=q['error'] and p['p10']>=q['p10'] for p,q in zip(prueba,base)):
                seleccionado=prueba
                escala=factor
                break
        res=np.zeros_like(pos,dtype='<f4')
        res[vertices]=delta*escala
        acc=g.doc['accessors'][k]
        s=acc['sparse']
        if s['indices']['componentType']!=5125:
            raise ValueError('Se requieren índices uint32')
        def inicio(item):
            return g._view(item['bufferView'])[1]+item.get('byteOffset',0)
        ids_s=np.frombuffer(g.binary,'<u4',s['count'],inicio(s['indices']))
        valores=np.frombuffer(binario,'<f4',3*s['count'],inicio(s['values'])).reshape(-1,3)
        valores[:]=res[ids_s]
        acc['min']=res.min(0).tolist()
        acc['max']=res.max(0).tolist()
        if clip=='parkour' and np.any(res[protegido]):
            raise ValueError('Desplazamiento en una costura o grupo rígido')
        informe.append(dict(nombre=nombre['nombre'],caras=len(ref),escala=escala,antes=base,despues=seleccionado,
                            desplazamiento_mm=float(magnitud(res).max()*1000)))
        if clip=='parkour':
            informe[-1].update(costuras=int(uniones[vertices].sum()),rigidos=int(rigidos[vertices].sum()))
    return binario,informe


if __name__=='__main__':
    from .glb import write_glb
    origen,destino,clip=sys.argv[1:]
    g=GLB(origen)
    binario,info=ajustar(g,clip)
    if Path(destino).exists():
        raise FileExistsError(destino)
    write_glb(destino,g.doc,binario)
    print(json.dumps(info,allow_nan=False))
