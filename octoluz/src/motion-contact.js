// SPDX-License-Identifier: MIT
import {Vector3,Matrix4} from 'three'
import {abrirGLB} from './face-glb.js'
import {check} from './motion-glb.js'
import {regularCentro,evaluarZMP,profundidadBarrida,barrerCaja} from './body-dynamics.js'
import {vigilarTejido} from './body-sweep.js'
import {vigilarMuslos} from './body-thighs.js'
import {medirFuerzas} from './body-forces.js'
import {masaArticulada,medirSegmentos} from './body-segments.js'
import {auditarBipedo,centroCarga} from './bipedo-fisica.js'

const V=(...a)=>new Vector3(...a)
const lados=['Left','Right']
const acotar=(n,a,b)=>Math.max(a,Math.min(b,n))
const cuantila=(a,t)=>a.sort((x,y)=>x-y)[Math.floor((a.length-1)*t)]

export function cajas(obstaculos){
  const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
  check(Array.isArray(obstaculos)&&obstaculos.length<=16,'Admite hasta 16 obstáculos estáticos')
  return obstaculos.map(({id,min,max},i)=>{
    check(vector(min)&&vector(max)&&max.every((v,k)=>v>min[k]),'Cada obstáculo necesita min y max XYZ en metros')
    return {id:String(id??i).slice(0,100),min:[...min],max:[...max]}
  })
}
function separacionCaja(x,y,z,{min,max}){
  const dx=Math.max(min[0]-x,x-max[0]),dy=Math.max(min[1]-y,y-max[1]),dz=Math.max(min[2]-z,z-max[2])
  return Math.min(0,Math.max(dx,dy,dz))+Math.sqrt(Math.max(0,dx)**2+Math.max(0,dy)**2+Math.max(0,dz)**2)
}

// Los radios se estiman con las superficies y la ropa de la malla de reposo.
// Se agrupan los vértices por hueso de influencia dominante. Las uniones
// contiguas no se enfrentan entre sí. Las esferas no son una prueba exacta
// de intersección entre triángulos.
export function volumenes(bytes,rig){
  const {doc,leer}=abrirGLB(bytes)
  const attrs=doc.meshes?.[0]?.primitives?.[0]?.attributes
  check(attrs,'Falta la primitiva corporal')
  const puntos=leer(attrs.POSITION,'VEC3'),pesos=leer(attrs.WEIGHTS_0,'VEC4'),ids=leer(attrs.JOINTS_0,'VEC4',[5121,5123])
  const h=doc.accessors[attrs.POSITION].max?.[1]
  const piel=doc.skins[0],nombres=piel.joints.map(i=>doc.nodes[i].name)
  const inversas=leer(piel.inverseBindMatrices,'MAT4')
  check(h>0&&inversas.length===16*nombres.length&&puntos.length*4===pesos.length*3&&pesos.length===ids.length,
    'Datos de piel incompatibles con la malla')
  const grupos=Object.fromEntries(nombres.map(n=>[n,[]]))
  const suelas=[[],[]],bajo=[Infinity,Infinity]
  const {bones:b}=rig
  const p=V()
  for(let i=0;i<puntos.length/3;i++){
    let k=4*i
    for(let d=0;d<4;d++){
      check(ids[4*i+d]<nombres.length,'Índice de hueso fuera de la piel')
      if(pesos[4*i+d]>pesos[k])k=4*i+d
    }
    const nombre=nombres[ids[k]]
    grupos[nombre].push(i)
    p.fromArray(puntos,3*i)
    const lado=p.x<0?1:0
    bajo[lado]=Math.min(bajo[lado],p.y)
  }
  for(let i=0;i<puntos.length/3;i++){
    const lado=puntos[i*3]<0?1:0
    if(puntos[i*3+1]<=bajo[lado]+h*.001)suelas[lado].push(i)
  }
  check(suelas.every(a=>a.length)&&bajo.every(y=>Math.abs(y)<h*.05),'No se distinguen ambas plantas')
  const formas=[]
  function esfera(tipo,lado,hueso,centro,radio){
    formas.push({tipo,lado,hueso,local:centro.clone().sub(b[hueso].rest),r:radio,p:V()})
  }

  for(const [i,lado] of lados.entries()){
    function segmento(inicio,fin,tipo,t0,radMin,radMax){
      const hueso=lado+inicio,a=b[hueso].rest,z=b[lado+fin].rest
      const dir=z.clone().sub(a).normalize()
      const longitud=a.distanceTo(z)
      const radio=grupos[hueso].filter(k=>{
        const t=p.fromArray(puntos,k*3).sub(a).dot(dir)/longitud
        return t>=t0-.13&&t<=1.05
      }).map(k=>{
        p.fromArray(puntos,k*3).sub(a)
        return p.addScaledVector(dir,-p.dot(dir)).length()
      })
      const r=acotar(cuantila(radio,.925)??h*radMin,h*radMin,h*radMax)
      const n=acotar(Math.ceil(a.distanceTo(z)*(1-t0)/r),2,8)
      for(let j=0;j<=n;j++)esfera(tipo,i,hueso,a.clone().lerp(z,t0+j*(1-t0)/n),r)
    }
    segmento('Arm','ForeArm','brazo',.59,.017,.05)
    segmento('ForeArm','Hand','brazo',.15,.016,.047)
    segmento('UpLeg','Leg','pierna',.31,.024,.062)
    segmento('Leg','Foot','pierna',.14,.017,.048)
    for(const [tipo,sufijo] of [['mano','Hand'],['pie','Foot']]){
      const hueso=lado+sufijo
      const lista=Object.keys(grupos).filter(n=>n.startsWith(hueso)||tipo==='pie'&&n===lado+'ToeBase').flatMap(n=>grupos[n])
      if(!lista.length)continue
      const centro=V()
      for(const k of lista)centro.add(p.fromArray(puntos,k*3))
      centro.divideScalar(lista.length)
      if(tipo==='pie'){
        // El largo de la bota excede a menudo la distancia entre piernas.
        // Distribuir por profundidad para no confundir punta y anchura.
        const zz=lista.map(k=>puntos[k*3+2])
        const lo=cuantila(zz,.02),hi=cuantila(zz,.98)
        const r=acotar(cuantila(lista.map(k=>Math.abs(puntos[3*k]-centro.x)),.98),h*.021,h*.071)
        const margen=Math.min(r,(hi-lo)*.5)
        for(let j=0;j<=4;j++)esfera(tipo,i,hueso,V(centro.x,centro.y,lo+margen+(hi-lo-2*margen)*j/4),r)
      }else{
        const r=cuantila(lista.map(k=>p.fromArray(puntos,3*k).distanceTo(centro)),.947)
        esfera(tipo,i,hueso,centro,acotar(r,h*.022,h*.068))
      }
    }

  }
  const tronco=['Hips','Spine','Spine1','Spine2','Neck']
  const indices=tronco.flatMap(n=>grupos[n])
  for(const nombre of tronco){
    const y=b[nombre].rest.y
    const fila=indices.filter(k=>Math.abs(puntos[3*k+1]-y)<.036*h)
    const z=fila.map(k=>puntos[k*3+2])
    const centroZ=fila.length?(cuantila(z,.015)+cuantila(z,.985))/2:b[nombre].rest.z
    const rx=cuantila(fila.map(k=>Math.abs(puntos[k*3])),.976)??h*.055
    const rz=cuantila(z.map(a=>Math.abs(a-centroZ)),.976)??h*.048
    // Cadena de esferas desplazadas para incluir anchura de abrigo
    // y asimetrías de volumen sin ensanchar todo el pecho en profundidad.
    const r=acotar(rz,h*.037,h*.133),off=acotar(rx-r,0,h*.09)
    esfera('tronco',-1,nombre,V(0,y,centroZ),r)
    if(off>.005)for(const s of [-1,1])esfera('tronco',-1,nombre,V(s*off,y,centroZ),r)
  }
  const cabeza=b.Head.rest.clone()
  cabeza.y=(cabeza.y+h)*.5
  esfera('cabeza',-1,'Head',cabeza,acotar(h-cabeza.y,h*.055,h*.13))
  const pares=[]
  for(let i=0;i<formas.length;i++)for(let j=i+1;j<formas.length;j++){
    const a=formas[i],c=formas[j]
    const brazo=f=>f.tipo==='brazo'||f.tipo==='mano'
    const pierna=f=>f.tipo==='pierna'||f.tipo==='pie'
    if(brazo(a)&&brazo(c)&&a.lado===c.lado)continue
    if(brazo(a)||brazo(c))pares.push([a,c])
    else if(pierna(a)&&pierna(c)&&a.lado!==c.lado)pares.push([a,c])
  }
  const matrices=nombres.map(()=>new Matrix4())
  const bind=nombres.map((_,i)=>new Matrix4().fromArray(inversas,i*16))
  const unidad=V(1,1,1)
  function actualizar(){
    for(const f of formas){
      const j=b[f.hueso]
      f.p.copy(f.local).applyQuaternion(j.w).add(j.p)
    }
  }
  function pielActual(){
    for(const [i,n] of nombres.entries()){
      const j=b[n]
      matrices[i].compose(j.p,j.w,unidad).multiply(bind[i])
    }
  }
  function vertice(i,q){
    q.set(0,0,0)
    for(let j=4*i;j<4*i+4;j++)if(pesos[j]){
      q.addScaledVector(p.fromArray(puntos,3*i).applyMatrix4(matrices[ids[j]]),pesos[j])
    }
    return q
  }
  return {formas,pares,suelas,puntos,pielActual,actualizar,vertice,doc,leer}
}

export function medirChoques(modelo,obstaculos,continuo=false){
  modelo.actualizar()
  let propio=0,externo=0,par,fuera,brazo=[0,0]
  function anotar(f,d){
    if(f.tipo==='mano'||f.tipo==='brazo')brazo[f.lado]=Math.max(brazo[f.lado],d)
  }
  for(const [a,b] of modelo.pares){
    const r=a.r+b.r,d2=a.p.distanceToSquared(b.p)
    if(d2>=r*r&&!continuo)continue
    const d=Math.max(continuo?profundidadBarrida(a,b):0,r-Math.sqrt(d2))
    if(d<=0)continue
    if(d>propio){propio=d;par=[a.hueso,b.hueso]}
    anotar(a,d);anotar(b,d)
  }
  for(const o of obstaculos)for(const f of modelo.formas){
    const d=f.r-separacionCaja(f.p.x,f.p.y,f.p.z,o)
    if(d>externo){externo=d;fuera=[f.hueso,o.id]}
    if(d>0)anotar(f,d)
  }
  if(continuo)for(const f of modelo.formas)(f.prev??=V()).copy(f.p)
  return {propio,externo,par,fuera,brazo}
}

export function resumenChoques(filas){
  const resumen={}
  for(const tipo of ['propio','externo']){
    let max=0,caso=null,frames=0
    for(const [frame,d] of filas.entries()){
      if(d[tipo]>0)frames++
      if(d[tipo]>max){
        max=d[tipo]
        caso={frame,par:tipo==='propio'?d.par:d.fuera}
      }
    }
    resumen[tipo]={max,frames,caso}
  }
  return resumen
}

// Distribución aproximada para un bípedo. Su proyección horizontal se
// contrasta con la envolvente convexa de las muestras de apoyo. Es un
// indicador cuasiestático, no una prueba dinámica de estabilidad.
export function centroMasa(b){
  const c=V()
  for(const [nombre,peso] of [['Hips',.23],['Spine1',.12],['Spine2',.14],['Head',.08]]){
    c.addScaledVector(b[nombre].p,peso)
  }
  for(const lado of lados)for(const [nombre,peso] of [['ForeArm',.025],['Hand',.02],['UpLeg',.055],['Leg',.075],['Foot',.04]]){
    c.addScaledVector(b[lado+nombre].p,peso)
  }
  return c
}
function distanciaApoyo(puntos,c,ajuste){
  const cruz=(a,b,p)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x)
  const mitad=lista=>{
    const pila=[]
    for(const p of lista){
      while(pila.length>1&&cruz(pila.at(-2),pila.at(-1),p)<=0)pila.pop()
      pila.push(p)
    }
    return pila.slice(0,-1)
  }
  if(puntos.length<3)return null
  puntos.sort((a,b)=>a.x-b.x||a.z-b.z)
  const borde=[...mitad(puntos),...mitad(puntos.reverse())]
  if(borde.length<3)return null
  let fuera=false,min=Infinity
  for(let i=0;i<borde.length;i++){
    const a=borde[i],b=borde[(i+1)%borde.length]
    if(cruz(a,b,c)<0)fuera=true
    const x=b.x-a.x,z=b.z-a.z
    const t=acotar(((c.x-a.x)*x+(c.z-a.z)*z)/(x*x+z*z||1),0,1)
    const dx=a.x+t*x-c.x,dz=a.z+t*z-c.z,d=Math.hypot(dx,dz)
    if(d<min){
      min=d
      ajuste?.set(dx,0,dz)
    }
  }
  if(!fuera)ajuste?.set(0,0,0)
  return fuera?min:0
}

// Aproximación de equilibrio previa al horneado. Se desplaza la cadera
// hacia la base, preservando los anclajes y el avance monotónico de Z.
export function equilibrar(modelo,rig,planes,apoyos,fps,pose){
  const {puntos,suelas}=modelo
  const radio=Math.max(2,Math.round(.13*fps))
  const deltas=planes.map((m,f)=>{
    pose(rig,m)
    const soporte=[],delta=V()
    for(let i=0;i<2;i++){
      if(!apoyos.some(v=>v.lado===lados[i]&&v.inicio<=f&&f<v.fin))continue
      const offset=V(...m.feet[i].p).multiplyScalar(rig.scale)
      for(const k of suelas[i])soporte.push(V().fromArray(puntos,k*3).add(offset))
    }
    distanciaApoyo(soporte,centroMasa(rig.bones),delta)
    return delta.multiplyScalar(1.42/rig.scale).clampLength(0,.064)
  })
  let max=0
  const base=planes.map(m=>m.root[2])
  for(let f=1;f<planes.length-1;f++){
    const avance=base[f+1]-base[f-1]
    if(!avance)continue
    const d=V()
    let suma=0
    for(let j=-radio;j<=radio;j++){
      const peso=1+Math.cos(Math.PI*j/(radio+1))
      suma+=peso
      if(deltas[f+j])d.addScaledVector(deltas[f+j],peso)
    }
    d.divideScalar(suma)
    const root=planes[f].root
    root[0]+=d.x
    root[2]=acotar(base[f]+d.z,(base[f]+base[f-1])*.5,(base[f]+base[f+1])*.5)
    max=Math.max(max,Math.hypot(d.x,base[f]-root[2])*rig.scale)
  }
  return max
}

export function dinamica(modelo,rig,planes,apoyos,fps,pose){
  const filas=planes.map((m,f)=>{
    pose(rig,m)
    const puntos=[]
    modelo.suelas.forEach((lista,i)=>{
      if(!apoyos.some(v=>v.lado===lados[i]&&v.inicio<=f&&f<v.fin))return
      const centro=V()
      for(const k of lista)centro.add(V().fromArray(modelo.puntos,3*k))
      puntos.push(centro.divideScalar(lista.length).addScaledVector(V(...m.feet[i].p),rig.scale))
    })
    return {c:centroMasa(rig.bones),solo:puntos.length===1,centro:puntos.length?puntos.reduce((a,b)=>a.add(b),V()).divideScalar(puntos.length):null}
  })
  return regularCentro(filas,planes,fps,rig.scale)
}

// Lectura independiente de las pistas GLB y de la piel que recibe el visor.
// Omite los canales faciales y las primitivas adicionales en la auditoría corporal.
export function auditarClip(modelo,rig,report){
  const {doc,leer,suelas,pielActual,vertice,puntos}=modelo
  const clip=doc.animations?.find(c=>c.name==='actuacion')
  check(clip&&report?.name===clip.name,'Se necesita el clip y el registro de actuación')
  const {frames,apoyos}=report,obstaculos=cajas(report.colisiones.obstaculos)
  const grupos=Array.from(rig.joints.values())
  const equilibrio={marcha:{medidos:0,fuera:0,max:0},voz:{medidos:0,fuera:0,max:0},sinPoligono:0}
  const rotaciones=new Map()
  let raiz
  for(const {sampler,target} of clip.channels){
    if(target.path==='weights')continue
    const s=clip.samplers[sampler]
    check(doc.accessors[s.input].count===frames&&doc.accessors[s.output].count===frames,'Cantidad de claves inesperada')
    if(target.path==='rotation')rotaciones.set(target.node,leer(s.output,'VEC4'))
    else if(target.node===rig.bones.Hips.node&&target.path==='translation')raiz=leer(s.output,'VEC3')
  }
  check(raiz&&grupos.every(g=>rotaciones.has(g.node)),'Pistas corporales incompletas')
  const ventanas=apoyos.map(v=>({...v,deslizamiento:0,altura:0}))
  const choques=[],q=V(),centros=[V(),V()]
  let deslizamientoMax=0,alturaSuelaMax=0,errorAnclaMax=0,penetracionSuelo=0,muestras=0
  let verticesDentroMax=0,framesConVerticesDentro=0,profundidadMax=0,peorObjeto=null
  const referencias=new Map(),filas=[]
  const barrido=report.dinamico?vigilarTejido(modelo):null
  const muslos=report.dinamico?vigilarMuslos(modelo):null
  const previos=report.dinamico&&obstaculos.length?new Float32Array(puntos.length):null
  let impactos=0,primerImpacto=null
  for(let f=0;f<frames;f++){
    const soporte=[]
    for(const j of grupos){
      j.q.fromArray(rotaciones.get(j.node),4*f).normalize()
      if(j.parent){
        j.w.copy(j.parent.w).multiply(j.q)
        j.p.copy(j.offset).applyQuaternion(j.parent.w).add(j.parent.p)
      }else{
        j.w.copy(j.q)
        j.p.fromArray(raiz,3*f)
      }
    }
    pielActual()
    choques.push(medirChoques(modelo,obstaculos,!!report.dinamico))
    barrido?.paso(f)
    muslos?.paso(f)
    for(const [i,lado] of lados.entries()){
      const v=ventanas.find(g=>g.lado===lado&&g.inicio<=f&&f<g.fin)
      const c=centros[i].set(0,0,0)
      let y=Infinity
      for(const k of suelas[i]){
        c.add(vertice(k,q))
        y=Math.min(y,q.y)
        if(v)soporte.push(Object.assign(q.clone(),{pata:i}))
      }
      penetracionSuelo=Math.max(penetracionSuelo,-y)
      if(!v)continue
      muestras++
      c.divideScalar(suelas[i].length)
      if(!referencias.has(v))referencias.set(v,c.clone())
      const a=referencias.get(v)
      v.deslizamiento=Math.max(v.deslizamiento,Math.hypot(c.x-a.x,c.z-a.z))
      v.altura=Math.max(v.altura,Math.abs(y-(v.suelo??0)))
      errorAnclaMax=Math.max(errorAnclaMax,rig.bones[lado+'Foot'].p.distanceTo(V(...v.ancla)))
      deslizamientoMax=Math.max(deslizamientoMax,v.deslizamiento)
      alturaSuelaMax=Math.max(alturaSuelaMax,v.altura)
    }
    const masa=centroMasa(rig.bones)
    if(report.dinamico)filas.push({soporte,c:masa,masas:masaArticulada(rig.bones),carga:centroCarga(rig,report.interaccion)})
    const d=distanciaApoyo(soporte,masa)
    if(d===null)equilibrio.sinPoligono++
    else{
      const estado=f>=report.inicioVoz&&f<report.finVoz?equilibrio.voz:equilibrio.marcha
      estado.medidos++
      if(d>0)estado.fuera++
      estado.max=Math.max(estado.max,d)
    }
    if(!obstaculos.length)continue
    let num=0
    for(let k=0;k<puntos.length/3;k++){
      vertice(k,q)
      for(const caja of obstaculos){
        if(previos&&f&&Math.max(q.x,previos[k*3])>=caja.min[0]&&Math.min(q.x,previos[k*3])<=caja.max[0]){
          const t=barrerCaja(previos.subarray(k*3,k*3+3),q.toArray(),caja)
          if(t!==null){impactos++;if(!primerImpacto||f-1+t<primerImpacto.f)primerImpacto={f:f-1+t,id:caja.id,k}}
        }
        if(q.x<=caja.min[0]||q.x>=caja.max[0]||q.y<=caja.min[1]||q.y>=caja.max[1]||q.z<=caja.min[2]||q.z>=caja.max[2])continue
        num++
        const d=-separacionCaja(q.x,q.y,q.z,caja)
        if(d>profundidadMax){
          profundidadMax=d
          peorObjeto={frame:f,vertice:k,id:caja.id}
        }
      }
      if(previos)q.toArray(previos,k*3)
    }
    if(num)framesConVerticesDentro++
    verticesDentroMax=Math.max(verticesDentroMax,num)
  }
  const asiento=report.interaccion?.tipo==='sentarse'&&report.interaccion.apoyo?report.interaccion:null
  // Informar las dos hipótesis: solamente los pies y, por separado,
  // el apoyo de pelvis proyectado sobre el plano de referencia.
  let banco,conAsiento=filas
  if(asiento&&report.dinamico){
    conAsiento=filas.map((q,f)=>f<asiento.inicio||f>asiento.fin?q:{
      ...q,soporte:[...q.soporte,...asiento.apoyo.map(([x,z])=>({x,z,pata:2}))]
    })
    const contactos=[...lados,'asiento']
    banco={inicio:asiento.inicio,fin:asiento.fin,contactos,
      fuerzas:medirFuerzas(conAsiento,report.fps,contactos).resumen,
      segmentos:medirSegmentos(conAsiento,report.fps,contactos).resumen}
  }
  return {deslizamientoMax,alturaSuelaMax,errorAnclaMax,penetracionSuelo,muestras,equilibrio,
    ...(banco?{banco}:{}),
    ...(report.dinamico?{zmp:evaluarZMP(filas,report,distanciaApoyo),continuo:{impactos,primerImpacto,tejido:barrido.informe},
      muslos:muslos.informe,fuerzas:medirFuerzas(filas,report.fps,lados),
      segmentos:medirSegmentos(filas,report.fps,lados),fisica:auditarBipedo(conAsiento,report,rig.scale)}:{}),
    verticesSuela:suelas.map(a=>a.length),ventanas,envolventes:resumenChoques(choques),
    objetos:{verticesDentroMax,framesConVerticesDentro,profundidadMax,peorObjeto}}
}
