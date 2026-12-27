// SPDX-License-Identifier: MIT
// Carreras del circuito. Solo el reloj y los contactos provienen del plan.
import {Matrix4,Vector3} from 'three'
import {prepararPielParkour} from './auditar-parkour.js'
import patron from '../data/contraste11.json' with {type:'json'}

const lados=['Left','Right']
const articulaciones=['Arm','ForeArm','Hand','UpLeg','Leg','Foot']
export const huesos11=Object.freeze(['Hips','Neck',...lados.flatMap(l=>articulaciones.map(n=>l+n))])
const grados=180/Math.PI
const exigir=(ok,msg)=>{if(!ok)throw Error('Contraste de carrera · '+msg)}
const entre=(a,b)=>b.clone().sub(a)
const cantidad=13
const media=a=>a.reduce((s,v)=>s+v,0)/a.length
const rms=a=>Math.sqrt(media(a.map(v=>v*v)))
const escalas={rodilla:25,codo:25,muslo:20,brazo:20,tobillo:.15,tronco:12,pelvis:.04}
const nombres=Object.keys(escalas)
const flexion=(a,b,c)=>{
 const u=entre(a,b),v=entre(b,c)
 exigir(u.lengthSq()>1e-10&&v.lengthSq()>1e-10,'segmento degenerado')
 return u.angleTo(v)*grados
}

// Cada paso comienza con la pierna de apoyo. La otra se registra a continuación.
// El eje de avance se recupera del propio movimiento, sin asumir la orientación del BVH.
export function perfilPaso11(posar,a,b,lado){
 exigir(b>a&&lados.includes(lado),'intervalo o lado inválido')
 const inicial=posar(a),final=posar(b)
 const frente=entre(inicial.Hips,final.Hips).setY(0)
 exigir(frente.length()>1e-5,'avance nulo entre apoyos')
 frente.normalize()
 const longitud=media(lados.map(l=>inicial[l+'UpLeg'].distanceTo(inicial[l+'Leg'])+
    inicial[l+'Leg'].distanceTo(inicial[l+'Foot'])))
 exigir(longitud>1e-5,'pierna sin longitud')
 const perfil=Object.fromEntries(nombres.map(k=>[k,[]]))
 for(let i=0;i<cantidad;i++){
  const t=i/(cantidad-1),p=posar(a+(b-a)*t)
  const eje=entre(p.Hips,p.Neck)
  exigir(eje.lengthSq()>1e-10,'tronco degenerado')
  perfil.tronco.push(Math.atan2(eje.dot(frente),eje.y)*grados)
  perfil.pelvis.push((p.Hips.y-inicial.Hips.y*(1-t)-final.Hips.y*t)/longitud)
  const otro=lados[1-lados.indexOf(lado)]
  perfil.tobillo.push((p[otro+'Foot'].y-p[lado+'Foot'].y)/longitud)
  for(const l of [lado,otro]){
   const [h,c,m,u,r,f]=articulaciones.map(n=>p[l+n])
   const angulo=v=>Math.atan2(v.dot(frente),-v.y)*grados
   perfil.rodilla.push(flexion(u,r,f))
   perfil.codo.push(flexion(h,c,m))
   perfil.muslo.push(angulo(entre(u,r)))
   perfil.brazo.push(angulo(entre(h,c)))
  }
 }
 exigir(Object.values(perfil).every(v=>v.every(Number.isFinite)),'perfil no finito')
 return perfil
}

export function leerCuerpo11(bytes,r){
 const m=prepararPielParkour(bytes,r.frames,r.fps)
 const enlaces=huesos11.map(n=>{
  const k=m.nombres.indexOf(n)
  exigir(k>=0&&m.nombres.lastIndexOf(n)===k,'hueso ausente o ambiguo '+n)
  return [n,k,m.huesos[k].inv.clone().invert()]
 })
 const matriz=new Matrix4()
 return f=>{
  const i=Math.floor(f)
  m.clave(i,Math.ceil(f),f-i)
  const p={}
  for(const [n,k,enlace] of enlaces){
   matriz.fromArray(m.matrices,k*16).multiply(enlace)
   p[n]=new Vector3().setFromMatrixPosition(matriz)
  }
  return p
 }
}

export function compararPasos11(perfiles){
 exigir(perfiles.length>0,'faltan pasos')
 const errores=perfiles.map(p=>Object.fromEntries(nombres.map(k=>{
  const objetivo=patron.perfil[k]
  exigir(p[k]?.length===objetivo.length&&p[k].every(Number.isFinite),'perfil incompatible '+k)
  return [k,rms(p[k].map((x,i)=>x-objetivo[i]))]
 })))
 const coste=e=>rms(nombres.map(k=>e[k]/escalas[k]))
 const errorRMS=Object.fromEntries(nombres.map(k=>[k,rms(errores.map(e=>e[k]))]))
 return {coste:coste(errorRMS),errorRMS,porPaso:errores.map(coste)}
}

export function contraste11(bytes,r){
 exigir(Number.isSafeInteger(r?.frames)&&r.frames>0&&Number.isFinite(r.fps)&&r.fps>0,'reloj inválido')
 exigir(Array.isArray(r.apoyos)&&r.apoyos.length===28,'se esperan 28 apoyos del circuito')
 const apoyos=r.apoyos.slice().sort((a,b)=>a.inicio-b.inicio)
 const pasos=[]
 for(const [desde,hasta] of [[1,3],[5,8],[10,13],[22,24]]){
  for(let i=desde;i<hasta;i++){
   const {inicio,lado,fin}=apoyos[i],siguiente=apoyos[i+1]
   const b=siguiente.inicio
   exigir([inicio,fin,b].every(Number.isSafeInteger)&&inicio>=0&&inicio<fin&&fin<=b&&b<=r.frames&&
    lados.includes(lado)&&lados.includes(siguiente.lado)&&lado!==siguiente.lado,'apoyo incompatible '+i)
   pasos.push({inicio,fin:b,lado})
  }
 }
 const posar=leerCuerpo11(bytes,r)
 const {coste,errorRMS,porPaso}=compararPasos11(pasos.map(p=>perfilPaso11(posar,p.inicio,p.fin,p.lado)))
 return {coste,errorRMS,referencia:patron.fuente,pasos:pasos.map((p,i)=>({...p,coste:porPaso[i]}))}
}
