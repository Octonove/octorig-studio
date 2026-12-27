// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {acuerdoHumano,humano} from '../src/semantic-human.js'

// Hipótesis sintéticas en coordenadas de la proyección canónica.
const opcion=(escala,y=257)=>({score:.81,nose:{d:escala,x:224,y,rise:.21,value:.89},
  eye:{d:100,x:224,y:207,score:.8},mouth:{y:303,score:.7}})
const relieve={dep:(x,y)=>y>240?56:x===224?34:14}
test('el relieve nasal y dos cuencas necesitan otro apoyo coherente',()=>{
  assert.equal(acuerdoHumano([opcion(100)],relieve),null)
  assert.equal(acuerdoHumano([opcion(100),opcion(100)],relieve),null)
  const a=acuerdoHumano([opcion(100),opcion(130)],relieve)
  assert.equal(a.apoyos,1)
  assert.ok(a.puente>0&&a.fondo>a.puente)
  assert.equal(acuerdoHumano([opcion(100),opcion(100,269)],relieve).apoyos,1)
})
test('los dibujos en plano y el relieve asimétrico no certifican un busto',()=>{
  const propuestas=[opcion(100),opcion(130)]
  assert.equal(acuerdoHumano(propuestas,{dep:()=>38}),null)
  assert.equal(acuerdoHumano(propuestas,{dep:(x,y)=>x>225?41:relieve.dep(x,y)}),null)
})
test('dos hipótesis discordantes de boca no se refuerzan',()=>{
  const a=opcion(100),b=opcion(132)
  b.mouth.y+=14
  assert.equal(acuerdoHumano([a,b],relieve),null)
})
test('sin pigmento o malla válida se omite la vía humana',()=>{
  assert.equal(humano({},Buffer.alloc(1)),null)
  assert.equal(humano({pos:[1,2,3],tri:[0,0,0]},Buffer.alloc(1)),null)
})
