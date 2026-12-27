// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {contactoFacial} from '../src/face-contact.js'
import {separarMalla,resumenMalla,medirBanda} from '../src/face-mesh.js'

test('El mapa tridimensional separa labios superpuestos, descarta el reverso y respeta islas',()=>{
  const pos=new Float32Array([0,1,1, 0,-1,1, 1,1,.97, 0,1,.1, 0,1,.97])
  const datos={POSITION:{a:pos},NORMAL:{a:new Float32Array(Array(5).fill([0,0,1]).flat())}}
  const vista={px:100,cx:0,top:2,z:new Float32Array(448*448).fill(1)}
  const mapa=new Uint8Array(448*448).fill(6)
  const indices=[0,1,2],f=separarMalla(datos,indices,{mouthWidth:1},()=>0,{vista,mapa})
  assert.deepEqual([...f.clase],[6,11,0,0,0])
  assert.equal(resumenMalla(f.clase,indices).vertices[0],3)
})
test('Las etiquetas avanzan hacia vértices cercanos conectados, nunca al componente de atrás',()=>{
  const datos={POSITION:{a:[0,0,1,.01,0,1,.01,.01,.98,.01,.01,.98]},NORMAL:{a:Array(4).fill([0,0,1]).flat()}}
  const vista={px:100,cx:0,top:2,z:new Float32Array(448*448).fill(1)}
  const f=separarMalla(datos,[0,1,2],{mouthWidth:1},()=>0,{vista,mapa:new Uint8Array(448*448).fill(3)})
  assert.deepEqual([...f.clase],[3,3,3,0])
  assert.equal(f.medidas.propagados,1)
})
test('Un solape labial se corrige también al mezclar las formas',()=>{
  const c=contactoFacial({mode:'closed'},.001,new Float32Array([.6,.4,0,0,0,0,0,0,0,0,0]))
  const inferior=[[0,-.002,0],[0,.003,0]],superior=[[0,.001,0],[0,-.001,0]]
  c.par([0,0,0],inferior,superior)
  assert.equal(c.info.correcciones,1)
  assert.equal(c.info.muestras,8)
  assert.equal(c.info.cruces,0)
  assert.equal(inferior[1][1],superior[1][1])
})
test('La arcada se retira de una mejilla cóncava y se evita el cruce entre incisivos',()=>{
  const vista={z:new Float32Array(448*448).fill(-.007),px:1000,top:.22}
  const c=contactoFacial({mode:'closed',mouth:[0,0,0]},.001,null,vista)
  c.par([0,0,0],[],[])
  const a={c:[0,1,0],r:[2,2,2],d:[]},b={c:[0,-1,0],r:[2,2,2],d:[]}
  c.separarArcadas(a,b)
  assert(a.c[1]-b.c[1]>4)
  c.dental(a.c,a.r,a.d,1)
  assert(a.c[2]+2< -7)
  assert.equal(c.info.dientesAjustados,1)
})
test('El esmalte se mantiene sobre la costura, el vello de mentón no decide una barba',()=>{
  const p={regions:{mouth:{labios:500,support:19}},mouth:[0,0,0],mouthWidth:48,mode:'beard',exposedTeeth:true}
  const m=new Uint8Array(448*448)
  for(let y=192;y<212;y++)for(let x=162;x<=286;x++)m[448*y+x]=y<204?7:8
  medirBanda(p,{top:100,px:2},m)
  assert.equal(p.mode,'closed')
  assert.equal(p.regions.mouth.band.length,61)
  assert(p.regions.mouth.contact[12]<-1)
})
