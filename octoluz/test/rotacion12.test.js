// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {esqueletoNativo,resolverPoseNativa} from '../src/motion.js'
import {masaArticulada,segmentos} from '../src/body-segments.js'
import {centroDinamico,giroBalistico} from '../src/dinamica05.js'
import {giro12} from '../src/rotacion12.js'
import {giro11} from '../src/rotacion11.js'

// Humanoide sintético con proporciones distintas de las de los actores.
function figura(){
 const nodes=[]
 function cadena(padre,lista){
  for(const [name,x,y,z=0] of lista){
   if(padre!=null)nodes[padre].children.push(nodes.length)
   padre=nodes.length
   nodes.push({name,translation:[x,y,z],children:[]})
  }
  return padre
 }
 const raiz=cadena(null,[['Hips',0,1.113]])
 const hombros=cadena(raiz,[['Spine',0,.12],['Spine1',0,.1],['Spine2',0,.14]])
 cadena(hombros,[['Neck',0,.13],['Head',0,.13]])
 const lados=['Left','Right']
 for(const [i,l] of lados.entries()){
  const s=i?-1:1
  cadena(raiz,[[l+'UpLeg',s*.105,-.06],[l+'Leg',0,-.49],[l+'Foot',0,-.47],[l+'ToeBase',0,-.085,.15]])
  const mano=cadena(hombros,[[l+'Shoulder',.08*s,.06],[l+'Arm',.15*s,0],[l+'ForeArm',.29*s,0],[l+'Hand',.25*s,0]])
  for(const [j,n] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
   cadena(mano,[1,2,3].map(k=>[l+'Hand'+n+k,.04*s,0,k===1?.017*(2-j):0]))
  }
 }
 return esqueletoNativo({nodes,skins:[{joints:nodes.map((_,i)=>i)}],meshes:[{extras:{munecasFijas:lados}}]})
}

const inicio=2,fin=22,fps=24
function salto(dz=0){
 return Array.from({length:25},(_,f)=>{
  const u=(f-inicio)/(fin-inicio),t=u*(fin-inicio)/fps
  const y=4.905*t*((fin-inicio)/fps-t),z=dz+3*t,s=Math.sin(u*Math.PI)**2
  return {root:[0,y-.28,z],hips:[0,0,0],torso:[28+24*s,0,0],look:[0,0,0],
   feet:[1,-1].map(()=>({p:[0,y+.28*s,z+.12],pitch:0})),
   hands:[1,-1].map(sign=>({forward:0,lift:0,target:[.5*sign,-.6,.15],pole:[.3*sign,-.2,-1]}))}
 })
}

function medir(rig,m,a){
 resolverPoseNativa(rig,m)
 const cm=centroDinamico(rig)
 const girar=p=>p.clone().sub(cm).applyAxisAngle(new Vector3(0,1,0),a)
 return {cm,masas:masaArticulada(rig.bones).map(girar),
   pies:rig.limbs.map(l=>girar(l.leg[2].p).add(cm))}
}

test('12 · despliegue de pirueta conserva ambos apoyos, centro, giro y momento vertical',()=>{
 const rig=figura(),m=salto(),antes=structuredClone(m)
 const ref=giro11(rig,antes,inicio,fin,fps,'y')
 const g=giro12(rig,m,inicio,fin,fps,'y')
 assert.ok(g.despliegue)
 assert.ok(g.despliegue.ultimoGrados<=g.despliegue.ultimoAntesGrados)
 assert.deepEqual(m.slice(0,fin-7),antes.slice(0,fin-7))
 assert.deepEqual(m.slice(fin),antes.slice(fin))
 assert.equal(g.angulos[fin],2*Math.PI)
 const poses=m.map((p,f)=>medir(rig,p,g.angulos[f]))
 const base=antes.map((p,f)=>medir(rig,p,ref.angulos[f]))
 for(let f=inicio+1;f<=fin;f++){
  assert.ok(g.angulos[f]>g.angulos[f-1])
  assert.ok(poses[f].cm.distanceTo(base[f].cm)<1e-8)
  let momento=0
  for(const [j,p] of poses[f].masas.entries()){
   const q=poses[f-1].masas[j]
   momento+=fps*(q.z*p.x-q.x*p.z)*segmentos[j>>1].masa/2
  }
  assert.ok(Math.abs(momento-g.momentoYPorKg)<1e-8)
 }
 for(const i of [0,1]){
  const velocidad=p=>p[fin].pies[i].distanceTo(p[fin-1].pies[i])*fps
  assert.ok(velocidad(poses)<velocidad(base))
  assert.ok(poses[fin-1].pies[i].y>poses[fin].pies[i].y)
 }
})
test('12 · la trayectoria es invariante al origen longitudinal',()=>{
 const rig=figura()
 const a=giro12(rig,salto(),inicio,fin,fps,'y'),b=giro12(rig,salto(31),inicio,fin,fps,'y')
 assert.ok(a.angulos.every((x,f)=>Math.abs(x-b.angulos[f])<1e-8))
})
test('12 · un mortal conserva exactamente el despliegue anterior',()=>{
 const rig=figura(),a=salto(),b=salto()
 assert.deepEqual(giro12(rig,a,inicio,fin),giro11(rig,b,inicio,fin))
 assert.deepEqual(a,b)
})
test('12 · bloquear la mano o acortar el vuelo impide alterar la pirueta',()=>{
 const rig=figura()
 for(const n of [10,20]){
  const m=salto(),antes=salto()
  if(n===20)for(const poses of [m,antes]){
   resolverPoseNativa(rig,poses[fin-3])
   Object.assign(poses[fin-3].hands[0],{pesoApoyo:1,muñeca:rig.bones.LeftHand.p.clone()})
  }
  const args=[rig,m,inicio,inicio+n,fps,'y']
  assert.deepEqual(giro12(...args),giroBalistico(...args))
  assert.deepEqual(m,antes)
 }
})
