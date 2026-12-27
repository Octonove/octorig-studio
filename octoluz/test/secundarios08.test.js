// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {Vector3,Quaternion} from 'three'
import {abrirGLB} from '../src/face-glb.js'
import {prepararPielParkour} from '../src/auditar-parkour.js'
import {oscilador08,secundarios08} from '../src/secundarios08.js'

const opciones={hz:4.7,perdida:.47,radio:.01,ganancia:.29}
const V=(...x)=>new Vector3(...x)
const trayectoria=(fn,n=100)=>Array.from({length:n},(_,f)=>({p:fn(f),q:new Quaternion()}))
test('Inercia 08 · ni la pose inmóvil ni el movimiento uniforme generan oscilación',()=>{
 for(const vel of [0,.5]){
  const a=trayectoria(f=>V(vel*f,1,-vel*f))
  assert.ok(oscilador08(a,24,opciones).pesos.every(x=>x.length()===0))
 }
})
test('Inercia 08 · reacción a un impulso, recorrido acotado y disipación',()=>{
 const a=trayectoria(f=>V(Math.min(f,4)*.3,1,0))
 const {pesos}=oscilador08(a,24,opciones)
 assert.ok(pesos[4].x>0)
 assert.ok(pesos.every(p=>p.y===0&&p.z===0&&p.length()<=1.00001))
 assert.ok(pesos.at(-1).length()<1e-8)
 assert.throws(()=>oscilador08(a,0,opciones),/inválido/)
})
test('Inercia 08 · la gravedad depende de la orientación de la piel',()=>{
 const a=trayectoria(()=>V())
 a.forEach(p=>p.q.setFromAxisAngle(V(0,0,1),Math.PI/2))
 const v=oscilador08(a,24,opciones).pesos.at(-1)
 assert.ok(v.x<0&&v.y>0&&Math.abs(v.z)<1e-6)
})

const referencia=process.env.OCTORIG_TEST_REFERENCIA07
for(const i of [0,1,2])test('Inercia 08 · variación de superficie sin alterar apoyo ni cara '+i,{skip:!referencia},()=>{
 const d=JSON.parse(fs.readFileSync(path.resolve(referencia,'Control','accion-'+i+'-es.json')))
 const original=fs.readFileSync(path.resolve(referencia,'assets',d.actor.file))
 const {bytes,informe}=secundarios08(original,d.accion)
 const zonas=informe.campos.map(g=>g.zona)
 for(const nombre of ['Cintura','BrazoRight','BrazoLeft',...(i?['Nuca']:['BrazalLeft','BrazalRight'])])assert.ok(zonas.includes(nombre))
 const entrada=abrirGLB(original),salida=abrirGLB(bytes)
 const curva=({doc,leer})=>{
  const c=doc.animations[0],s=c.samplers[c.channels.find(k=>k.target.path==='weights').sampler]
  return leer(s.output,'SCALAR')
 }
 const a=curva(entrada),b=curva(salida),n=entrada.doc.meshes[0].weights.length,m=salida.doc.meshes[0].weights.length
 assert.equal(m-n,3*zonas.length)
 for(let f=0;f<=348;f++)assert.deepEqual(a.subarray(f*n,(f+1)*n),b.subarray(f*m,f*m+n))
 for(const primitiva of salida.doc.meshes[0].primitives){
  const j=salida.leer(primitiva.attributes.JOINTS_0,'VEC4',[5121,5123]),w=salida.leer(primitiva.attributes.WEIGHTS_0,'VEC4')
  assert.ok(j.every((v,k)=>w[k]!==0||v===0))
 }
 const piel=[original,bytes].map(b=>prepararPielParkour(b,348,24))
 const p=piel[0].partes[0],q=piel[1].partes[0]
 let max=0
 for(const f of [33,44,138,178,190,258]){
  for(const z of piel){
   z.clave(f,f,0)
   for(const parte of z.partes)parte.posar(f,f,0)
  }
  for(let k=0;k<p.N;k++)if(p.lista[k]){
   const d2=(q.q[3*k]-p.q[3*k])**2+(q.q[3*k+1]-p.q[3*k+1])**2+(q.q[3*k+2]-p.q[3*k+2])**2
   if(p.zona[k]>=1&&p.zona[k]<=4)assert.equal(d2,0)
   max=Math.max(max,d2)
  }
  for(let h=1;h<piel[0].partes.length;h++)assert.deepEqual(piel[0].partes[h].q,piel[1].partes[h].q)
 }
 assert.ok(Math.sqrt(max)>.001&&Math.sqrt(max)<.012)
 assert.throws(()=>secundarios08(bytes,d.accion),/ya se ha calculado/)
})
