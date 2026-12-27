// SPDX-License-Identifier: MIT
import {Matrix4,Vector3} from 'three'
import {abrirGLB} from './face-glb.js'
import {check} from './motion-glb.js'
import {cajas,resumenChoques} from './motion-contact.js'
import {arbol,actualizar,interior,masa} from './quad-walk.js'
import {distribuir} from './body-forces.js'
import {segmentosQ,presionQ,relieveQ} from './quad-direction.js'
import {medirFuerzas} from './body-forces.js'
import {auditarFisica} from './body-coupled.js'
const V=(...x)=>new Vector3(...x)
const uno=V(1,1,1)

// Intervalo de tiempo de penetración de una trayectoria lineal por una caja.
// Un solo contacto tangencial no equivale a entrar en su interior.
export function cruzarCaja(x0,y0,z0,x1,y1,z1,{min,max}){
  let a=0,b=1
  for(let i=0;i<3;i++){
    const v=i===0?x0:i===1?y0:z0,fin=i===0?x1:i===1?y1:z1,d=fin-v
    if(Math.abs(d)<1e-14){
      if(v<=min[i]||v>=max[i])return null
      continue
    }
    const p=(min[i]-v)/d,q=(max[i]-v)/d
    a=Math.max(a,Math.min(p,q))
    b=Math.min(b,Math.max(p,q))
    if(a>=b)return null
  }
  return [a,b]
}

const balance=()=>({marcha:{medidos:0,fuera:0,max:0},voz:{medidos:0,fuera:0,max:0},sinPoligono:0})
function evaluar(resultado,voz,apoyos,x,z){
  const p=interior(apoyos,x,z)
  if(!p){resultado.sinPoligono++;return}
  const a=voz?resultado.voz:resultado.marcha
  a.medidos++
  if(p.d>1e-7)a.fuera++
  a.max=Math.max(a.max,p.d)
}

export function medirCuadrupedo(bytes,report){
  const {doc,leer}=abrirGLB(bytes),rig=arbol(doc)
  const {frames,fps,inicioVoz,finVoz,apoyos}=report
  const nivel=relieveQ(report.terreno),datos=[]
  const clip=doc.animations?.find(c=>c.name==='actuacion')
  check(clip&&frames>1&&fps>0&&apoyos?.length,'Falta la actuación completa')
  const attrs=doc.meshes[0].primitives[0].attributes
  const P=leer(attrs.POSITION,'VEC3'),W=leer(attrs.WEIGHTS_0,'VEC4'),J=leer(attrs.JOINTS_0,'VEC4',[5121,5123])
  const bind=leer(doc.skins[0].inverseBindMatrices,'MAT4')
  const obstaculos=cajas(report.colisiones?.obstaculos||[])
  const rotaciones=new Map()
  let raiz
  for(const {target,sampler} of clip.channels){
    if(target.path==='weights')continue
    const s=clip.samplers[sampler]
    check(doc.accessors[s.input].count===frames&&doc.accessors[s.output].count===frames,'Cantidad de claves inesperada')
    if(target.path==='rotation')rotaciones.set(target.node,leer(s.output,'VEC4'))
    else if(target.node===rig.todos[0].node&&target.path==='translation')raiz=leer(s.output,'VEC3')
  }
  check(raiz&&rig.todos.every(b=>rotaciones.has(b.node)),'Pistas de rotación o traslación incompletas')
  const matrices=rig.todos.map(()=>new Matrix4())
  const inversas=rig.todos.map((_,j)=>new Matrix4().fromArray(bind,j*16))
  const ventanas=apoyos.map(v=>({...v,deslizamiento:0,altura:0}))
  const suelas=rig.patas.map(({huesos})=>{
    const id=huesos[3],indices=[]
    let min=Infinity
    for(let i=0;i<P.length/3;i++)if(J[4*i]===id&&W[4*i]>.8){
      min=Math.min(min,P[3*i+1])
      indices.push(i)
    }
    return indices.filter(i=>P[3*i+1]<=min+.009*rig.h)
  })
  const anterior=new Float64Array(P.length),actual=new Float64Array(P.length)
  const equilibrio=balance(),dinamico=balance(),contactos=[],muestrasMasa=[]
  const referencias=new Map()
  let deslizamientoMax=0,alturaSuelaMax=0,penetracionSuelo=0,errorAnclaMax=0,muestras=0
  let verticesDentroMax=0,framesConVerticesDentro=0,profundidadMax=0,peorObjeto=null
  let tramosConCruce=0,primerCruce=null,tramosSoloIntermedios=0
  const activos=rig.patas.map(({label})=>ventanas.filter(v=>v.lado===label))
  for(let f=0;f<frames;f++){
    for(const [j,b] of rig.todos.entries()){
      b.q.fromArray(rotaciones.get(b.node),f*4).normalize()
      if(!b.parent)b.pos.fromArray(raiz,f*3)
      actualizar(b)
      matrices[j].compose(b.pos,b.w,uno).multiply(inversas[j])
    }
    const alerta={propio:0,externo:0,par:null,fuera:null}
    let dentro=0,cruce=false,intermedio=false
    for(let j=0,k=0;j<P.length;j+=3,k+=4){
      const x=P[j],y=P[j+1],z=P[j+2]
      let a=0,b=0,c=0
      for(let m=0;m<4;m++){
        const w=W[k+m]
        if(!w)continue
        const e=matrices[J[k+m]].elements
        a+=w*(x*e[0]+y*e[4]+z*e[8]+e[12])
        b+=w*(x*e[1]+y*e[5]+z*e[9]+e[13])
        c+=w*(x*e[2]+y*e[6]+z*e[10]+e[14])
      }
      actual[j]=a;actual[j+1]=b;actual[j+2]=c
      penetracionSuelo=Math.max(penetracionSuelo,nivel(c).y-b)
      for(const caja of obstaculos){
        const {id,min,max}=caja
        if(f){
          const u=anterior[j],v=anterior[j+1],w=anterior[j+2]
          if(Math.min(a,u)>=max[0]||Math.max(a,u)<=min[0]||Math.min(b,v)>=max[1]||Math.max(b,v)<=min[1]
            ||Math.min(c,w)>=max[2]||Math.max(c,w)<=min[2])continue
          const t=cruzarCaja(u,v,w,a,b,c,caja)
          if(t){
            cruce=true
            if(!primerCruce)primerCruce={id,vertice:j/3,desde:f-1,intervalo:t}
            if(t[0]>0&&t[1]<1)intermedio=true
          }
        }
        const profundidad=Math.min(a-min[0],max[0]-a,b-min[1],max[1]-b,c-min[2],max[2]-c)
        if(profundidad<=0)continue
        dentro++
        if(profundidad>alerta.externo){
          alerta.externo=profundidad
          alerta.fuera=['malla',id]
        }
        if(profundidad>profundidadMax){
          profundidadMax=profundidad
          peorObjeto={id,frame:f,vertice:j/3}
        }
      }
    }
    if(obstaculos.length)anterior.set(actual)
    if(dentro){framesConVerticesDentro++;verticesDentroMax=Math.max(verticesDentroMax,dentro)}
    if(cruce)tramosConCruce++
    if(intermedio)tramosSoloIntermedios++
    const soporte=[]
    for(const [j,pata] of rig.patas.entries()){
      const v=activos[j].find(a=>a.inicio<=f&&a.fin>f)
      if(!v||!suelas[j].length)continue
      const centro=V()
      let bajo=Infinity
      for(const id of suelas[j]){
        const p=V().fromArray(actual,3*id)
        p.pata=j
        centro.add(p);soporte.push(p)
        bajo=Math.min(bajo,p.y-nivel(p.z).y)
      }
      muestras++
      centro.divideScalar(suelas[j].length)
      if(!referencias.has(v))referencias.set(v,centro.clone())
      const a=referencias.get(v)
      v.deslizamiento=Math.max(v.deslizamiento,Math.hypot(centro.x-a.x,centro.z-a.z))
      v.altura=Math.max(v.altura,Math.abs(bajo))
      errorAnclaMax=Math.max(errorAnclaMax,pata.cadena[3].pos.distanceTo(V(...v.ancla)))
      deslizamientoMax=Math.max(deslizamientoMax,v.deslizamiento)
      alturaSuelaMax=Math.max(alturaSuelaMax,v.altura)
    }
    for(const [j,p] of rig.patas.entries())for(let k=0;k<j;k++){
      const q=rig.patas[k]
      for(const i of [1,2,3]){
        const d=(p.ancho+q.ancho)*.36-p.cadena[i].pos.distanceTo(q.cadena[i].pos)
        if(d>alerta.propio){alerta.propio=d;alerta.par=[p.cadena[i].name,q.cadena[i].name]}
      }
    }
    const c=masa(rig),voz=f>=inicioVoz&&f<finVoz
    contactos.push(alerta)
    evaluar(equilibrio,voz,soporte,c.x,c.z)
    muestrasMasa.push({c,soporte,voz})
    datos.push(segmentosQ(rig))
  }
  for(const [i,{c,soporte,voz}] of muestrasMasa.entries()){
    if(i===0||i===frames-1)continue
    const acc=muestrasMasa[i+1].c.clone().add(muestrasMasa[i-1].c).addScaledVector(c,-2).multiplyScalar(fps**2)
    const zmp=c.clone().addScaledVector(acc,-c.y/9.81)
    evaluar(dinamico,voz,soporte,zmp.x,zmp.z)
  }
  const segmentos={resumen:{sinReparto:0,maxFuera:0},muestras:[]}
  for(let i=1;i<frames-1;i++){
    const {soporte}=muestrasMasa[i]
    const {x,z,f}=presionQ(datos[i-1],datos[i],datos[i+1],fps)
    const suma=f.y>0?distribuir(soporte,{x,z},4):null
    if(!suma)segmentos.resumen.sinReparto++
    const fuera=interior(soporte,x,z)?.d
    segmentos.resumen.maxFuera=Math.max(segmentos.resumen.maxFuera,fuera??0)
    segmentos.muestras.push({frame:i,f:f.toArray(),presion:[x,z],fuera,porPata:suma?.map(p=>p*f.y)??null})
  }
  // Vuelo libre sin apoyos. Se conserva el recuento general de presiones
  // inviables y se desglosa cuántas muestras son en el aire o en suelo.
  let salto
  if(report.direccion?.salto){
    const {inicio,fin}=report.direccion.salto
    const aire=segmentos.muestras.filter(q=>q.frame>inicio&&q.frame<fin)
    const enSuelo=segmentos.muestras.filter(q=>q.frame<=inicio||q.frame>=fin)
    salto={inicio,fin,vuelo:aire.length,contactoEnVuelo:aire.filter(q=>muestrasMasa[q.frame].soporte.length).length,
      residualVuelo:Math.max(0,...aire.map(q=>Math.hypot(...q.f))),
      sinRepartoEnSuelo:enSuelo.filter(q=>!q.porPata).length}
  }
  const sinSuela=rig.patas.filter((_,i)=>!suelas[i].length).map(p=>p.label)
  const vuelo=salto?Array.from({length:salto.vuelo},(_,k)=>k+salto.inicio+1):[]
  const fisica=auditarFisica(datos.map((s,i)=>({
    p:s.map(q=>q.p),pesos:s.map(q=>q.masa),soporte:muestrasMasa[i].soporte
  })),{fps,patas:4,vuelo})
  return {fisica,...(salto?{salto}:{}),deslizamientoMax,alturaSuelaMax,penetracionSuelo,errorAnclaMax,muestras,ventanas,verticesSuela:suelas.map(a=>a.length),sinSuela,
    equilibrio,dinamico,segmentos,fuerzas:medirFuerzas(muestrasMasa,fps,rig.patas.map(p=>p.label)),envolventes:resumenChoques(contactos),
    objetos:{verticesDentroMax,framesConVerticesDentro,profundidadMax,peorObjeto,tramosConCruce,primerCruce,tramosSoloIntermedios}}
}

