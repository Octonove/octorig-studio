// SPDX-License-Identifier: MIT
// Fijar la pose de cada apoyo también entre las claves originales.
// La corrección de giro se hace en espacio mundial para preservar el
// plano real de rodilla/codo y trasladar únicamente el extremo necesario.
import {Quaternion,Vector3} from 'three'
import {abrirGLB} from './face-glb.js'

const exigir=(v,s)=>{if(!v)throw Error('Subclaves · '+s)}
const Q=()=>new Quaternion()
const V=()=>new Vector3()
const minima=(a,b)=>Q().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())

// Resuelve dos longitudes rígidas. La proyección del codo o rodilla
// interpolados sobre el círculo de soluciones elige el pliegue más cercano.
export function resolverIntermedio([a,b,c],objetivo){
 const u=b.p.clone().sub(a.p),v=c.p.clone().sub(b.p)
 const A=u.length(),B=v.length(),e=objetivo.p.clone().sub(a.p),D=e.length()
 exigir(A>1e-8&&B>1e-8&&D>1e-8,'Longitud de cadena degenerada')
 const d=Math.min(A+B,Math.max(Math.abs(A-B),D))
 e.normalize()
 const polo=u.clone().projectOnPlane(e)
 // Cuando el brazo está completamente recto la dirección del pliegue
 // es indeterminada. Se toma el polo registrado al entrar al contacto.
 if(polo.lengthSq()<1e-14&&objetivo.polo)polo.copy(objetivo.polo).projectOnPlane(e)
 if(polo.lengthSq()<1e-14)polo.set(0,0,1).projectOnPlane(e)
 if(polo.lengthSq()<1e-14)polo.set(0,1,0).projectOnPlane(e)
 const x=(A*A-B*B+d*d)/(2*d),y=Math.sqrt(Math.max(0,A*A-x*x))
 const inicial=e.clone().multiplyScalar(x).addScaledVector(polo.normalize(),y)
 const final=e.multiplyScalar(d).sub(inicial)
 const delta=minima(u,inicial),raiz=delta.clone().multiply(a.w)
 const giro=delta.clone().multiply(b.w)
 const media=minima(v.applyQuaternion(delta),final).multiply(giro)
 return {errorM:Math.abs(d-D),locales:[
  a.padre.clone().invert().multiply(raiz).normalize(),
  raiz.invert().multiply(media).normalize(),
  media.invert().multiply(objetivo.w).normalize()
 ]}
}

export function subclaves(bytes,r,plan){
 const {frames,fps}=plan,{apoyos,contactos}=r
 exigir(Number.isInteger(frames)&&frames>0&&frames===r.frames&&fps===r.fps,'Reloj incompatible')
 const {doc,leer,atributo,cerrar}=abrirGLB(bytes)
 const clip=doc.animations?.find(c=>c.name==='parkour')
 exigir(clip,'Falta la acción de parkour')
 const padres=new Map(),pistas=doc.nodes.map(()=>({}))
 for(const [k,n] of doc.nodes.entries())for(const h of n.children||[])padres.set(h,k)
 for(const {target,sampler}of clip.channels){
  if(target.path==='weights')continue
  const p=clip.samplers[sampler],esGiro=target.path==='rotation'
  exigir(esGiro||target.path==='translation','Solo se admite esqueleto nativo')
  exigir((p.interpolation??'LINEAR')==='LINEAR','Interpolación no soportada')
  const reloj=leer(p.input,'SCALAR')
  exigir(reloj.length===frames+1&&reloj.every((v,i)=>Math.abs(v-i/fps)<1e-5),'Se requiere el reloj original')
  const v=leer(p.output,esGiro?'VEC4':'VEC3')
  exigir(v.length===(esGiro?4:3)*reloj.length&&v.every(Number.isFinite),'Curva incompatible')
  pistas[target.node][target.path]={p,v}
 }
 const mundo=new Map()
 const estado=(id,f)=>{
  const k=2*f*doc.nodes.length+id
  if(mundo.has(k))return mundo.get(k)
  const n=doc.nodes[id],a=Math.floor(f),b=Math.ceil(f)
  exigir(n&&!n.matrix&&(!n.scale||n.scale.every(s=>Math.abs(s-1)<1e-7)),'Nodo general no rígido')
  const q=pistas[id].rotation?.v,t=pistas[id].translation?.v
  const p=t?V().fromArray(t,3*a).lerp(V().fromArray(t,3*b),f-a):V().fromArray(n.translation||[0,0,0])
  const local=q?Q().fromArray(q,4*a).slerp(Q().fromArray(q,4*b),f-a):Q().fromArray(n.rotation||[0,0,0,1])
  const arriba=padres.has(id)?estado(padres.get(id),f):{w:Q(),p:V()}
  const valor={p:p.applyQuaternion(arriba.w).add(arriba.p),w:arriba.w.clone().multiply(local).normalize(),padre:arriba.w,local}
  mundo.set(k,valor)
  return valor
 }
 const tiempos=atributo(Float32Array.from({length:2*frames+1},(_,i)=>i/(2*fps)),'SCALAR',{rango:true})
 const gestos=[]
 for(const lado of ['Left','Right'])for(const mano of [false,true]){
  const nombres=mano?['Arm','ForeArm','Hand']:['UpLeg','Leg','Foot']
  const ids=nombres.map(n=>doc.nodes.findIndex(k=>k.name===lado+n))
  exigir(ids.every((id,i)=>pistas[id]?.rotation&&(!i||padres.get(id)===ids[i-1])),'Cadena incompleta')
  const ventanas=(mano?contactos:apoyos).filter(v=>v.lado===lado)
  if(!ventanas.length)continue
  const datos=ids.map(()=>new Float32Array(4*(2*frames+1)))
  const informe={extremo:lado+nombres[2],apoyos:ventanas.length,subclaves:0,errorMaxMm:0,correccionMaxGrados:0}
  for(let f=0;f<=frames;f++){
   for(const [j,id] of ids.entries()){
    const original=pistas[id].rotation.v
    datos[j].set(original.subarray(4*f,4*f+4),8*f)
   }
   if(f===frames)continue
   const actual=ids.map(id=>estado(id,f+.5))
   const contacto=ventanas.find(v=>v.inicio<=f&&f+1<v.fin)
   let locales=actual.map(h=>h.local)
   if(contacto){
    const original=ids.map(id=>estado(id,contacto.inicio))
    const polo=original[1].p.clone().sub(original[0].p)
    const ajuste=resolverIntermedio(actual,{...original[2],polo})
    locales=ajuste.locales
    informe.subclaves++
    informe.errorMaxMm=Math.max(informe.errorMaxMm,1000*ajuste.errorM)
   }
   for(const [j,q] of locales.entries()){
    const previo=actual[j].local
    informe.correccionMaxGrados=Math.max(informe.correccionMaxGrados,previo.angleTo(q)*180/Math.PI)
    if(q.dot(previo)<0)q.set(-q.x,-q.y,-q.z,-q.w)
    q.normalize().toArray(datos[j],8*f+4)
   }
  }
  for(const [j,id] of ids.entries()){
   const p=pistas[id].rotation.p
   exigir(clip.channels.filter(c=>clip.samplers[c.sampler]===p).length===1,'Canal de giro compartido')
   const sustituir=p.output
   p.input=tiempos
   delete p.output
   p.output=atributo(datos[j],'VEC4',{sustituir})
  }
  gestos.push(informe)
 }
 return {bytes:cerrar(),informe:{metodo:'subclaves-cinematica/1',fpsBase:fps,fpsGiros:fps*2,gestos}}
}
