// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {anden,expreso} from '../src/anden33.js'
import {glbInfo} from '../src/files.js'
import {planificar,crearEscena} from '../src/reparto.js'
import {tracksOf,sample} from '../src/scene.js'
for(const pieza of [anden,expreso]){
 test('Decorado GLB autónomo y determinista de '+pieza.name,()=>{
   const b=pieza()
   glbInfo(b)
   assert.ok(pieza().equals(b))
   const doc=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
   assert.ok(doc.materials.some(m=>m.emissiveFactor))
   assert.ok(doc.meshes.every(m=>m.primitives.every(p=>Number.isInteger(p.indices))))
 })
}
for(const duraciones of [[93,77,56,39],[67,68,62,37],[16,8,7,16]]){
 test('Expreso con voz variable de '+duraciones.join('/')+' cuadros',()=>{
  const tomas=duraciones.map((n,i)=>({report:{perfil:i>=2?'cuadrupedo':'bipedo',rig:{height:i>=2?1.15:1.78},
    tiempo:{fps:24,frames:n+96,inicioVoz:48,finVoz:48+n},movimiento:{raiz:Array(49).fill([0,0,0])}}}))
  const plan={...planificar(tomas),entorno:'expreso'}
  const [a,b]=[false,true].map(g=>crearEscena(tomas,[1,2,3,4].map(i=>'papel'+i+'.glb'),'viaje.wav',plan,g))
  assert.deepEqual(a.objects,b.objects)
  assert.deepEqual(a.keys.filter(k=>k.id!=='camera'),b.keys.filter(k=>k.id!=='camera'))
  const pista=(s,id,channel)=>tracksOf(s).find(t=>t[0].id===id&&t[0].channel===channel)
  const general=pista(b,'camera','fov'),cine=pista(a,'camera','fov'),tren=pista(a,'expreso','position')
  let pos=Infinity
  for(let f=0;f<a.frames;f++){
   assert.ok(sample(tren,f)[0]<=pos)
   pos=sample(tren,f)[0]
   assert.ok(sample(general,f)>30)
   assert.ok(Number.isFinite(sample(cine,f)))
  }
  for(const t of plan.turnos)assert.ok(sample(cine,t.habla+Math.floor((t.fin-t.habla)/2))<25)
 })
}
