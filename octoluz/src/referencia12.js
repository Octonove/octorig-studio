// SPDX-License-Identifier: MIT
// Evaluador separado del entrenamiento y de la selección. Los dos relojes se
// alinean por el instante físico de contacto, sin deformar la fase intermedia.
import {Vector3} from 'three'
import {perfilPaso11,huesos11} from './contraste11.js'
const escalas={rodilla:25,codo:25,muslo:20,brazo:20,tobillo:.15,tronco:12,pelvis:.04}
const nombres=Object.keys(escalas)
const rms=v=>Math.sqrt(v.reduce((s,n)=>s+n*n,0)/v.length)
const media=v=>v.reduce((s,n)=>s+n,0)/v.length
const izq='Left',der='Right'
const opuesto=n=>n.replace(/Left|Right/,x=>x===izq?der:izq)
export function extraerPaso12(posar,a,b,lado,fps){
 const perfil=perfilPaso11(posar,a,b,lado)
 const inicial=posar(a),final=posar(b)
 const frente=final.Hips.clone().sub(inicial.Hips).setY(0).normalize()
 const x=new Vector3(frente.z,0,-frente.x)
 const largo=media([izq,der].map(l=>inicial[l+'UpLeg'].distanceTo(inicial[l+'Leg'])+inicial[l+'Leg'].distanceTo(inicial[l+'Foot'])))
 const origen=inicial[lado+'Foot'].y
 const puntos=Array.from({length:25},(_,k)=>{
  const p=posar(a+(b-a)*k/24)
  return huesos11.map(n=>{
   const v=p[lado===izq?n:opuesto(n)],d=v.clone().sub(p.Hips)
   return [(lado===izq?1:-1)*d.dot(x)/largo,(v.y-origen)/largo,d.dot(frente)/largo]
  })
 })
 return {perfil,puntos,duracion:(b-a)/fps,velocidad:final.Hips.clone().sub(inicial.Hips).setY(0).length()*fps/(b-a)}
}
export function resumir12(pasos){
 if(!pasos.length)throw Error('Faltan zancadas')
 const perfil=Object.fromEntries(nombres.map(k=>[k,pasos[0].perfil[k].map((_,i)=>media(pasos.map(p=>p.perfil[k][i])))]))
 const puntos=pasos[0].puntos.map((pose,i)=>pose.map((v,j)=>v.map((_,k)=>Number(media(pasos.map(p=>p.puntos[i][j][k])).toFixed(5)))))
 return {cantidad:pasos.length,perfil,puntos,duracion:media(pasos.map(p=>p.duracion)),velocidad:media(pasos.map(p=>p.velocidad))}
}
export function medir12(pasos,testigo){
 if(!pasos.length)throw Error('Faltan pasos')
 const errores=Object.fromEntries(nombres.map(k=>[k,rms(pasos.flatMap(p=>p.perfil[k].map((v,i)=>v-testigo.perfil[k][i])))]))
 const coste=rms(nombres.map(k=>errores[k]/escalas[k]))
 if(!Number.isFinite(coste))throw Error('Falta una medida')
 return {coste,errores}
}
export function bvh12(t){
 const eventos=[]
 for(let a=1;a<t.frames.length;a++)for(const [i,lado] of [izq,der].entries()){
  if(t.frames[a].contacto[i]&&!t.frames[a-1].contacto[i])eventos.push({a,lado})
 }
 const posar=f=>{
  const i=Math.floor(f),j=Math.ceil(f)
  return Object.fromEntries(huesos11.map(n=>[n,new Vector3(...t.frames[i].p[n]).lerp(new Vector3(...t.frames[j].p[n]),f-i)]))
 }
 return eventos.slice(0,-1).flatMap(({a,lado},i)=>{
  const {a:b,lado:otro}=eventos[i+1]
  return otro!==lado&&(b-a)*t.dt>.2&&(b-a)*t.dt<.5?[extraerPaso12(posar,a,b,lado,1/t.dt)]:[]
 })
}
