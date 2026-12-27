// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {continuidadOral} from '../src/face-tissues.js'
import {labios} from '../src/oral-tejido.js'

const boca={center:[0,1.58,.1],width:.062,height:.013,kind:'lips'}
function ejemplo(){
  const labio=[.006,1.571,.099],frente=[.006,1.68,.099]
  const datos={
    POSITION:{a:[labio,labio,labio,frente,frente,[.006,1.571,.09901]].flat()},
    TEXCOORD_0:{a:[.72,.92,.17,.12,.43,.72,.01,.61,.53,.73,.11,.44]},
    JOINTS_0:{a:[[1,2,0,0],[2,1,7,0],[1,3,0,0],[1,2,0,0],[1,2,0,0],[1,2,0,0]].flat()},
    WEIGHTS_0:{a:[[.73,.27,0,0],[.27,.73,0,0],...Array(4).fill([.73,.27,0,0])].flat()}
  }
  return {labio,datos,factor:new Float32Array([1,.57,.72,.2,1,.65])}
}

test('la influencia es común en una costura UV aunque estén permutados los cuatro pesos',()=>{
  const {datos,labio,factor}=ejemplo(),copia=structuredClone(datos)
  const [giro]=labios(boca,labio,-1,1)
  const separacion=()=>Math.hypot(...giro)*Math.abs(factor[0]-factor[1])
  assert.ok(separacion()>.004)
  const r=continuidadOral(datos,boca,factor,factor.keys())
  assert.equal(r.grupos,1)
  assert.equal(r.corregidos,1)
  assert.equal(separacion(),0)
  assert.deepEqual(datos,copia)
  assert.equal(continuidadOral(datos,boca,factor,factor.keys()).corregidos,0)
})

test('dos anclajes distintos, un punto cercano y una costura de la frente permanecen independientes',()=>{
  const {datos,factor}=ejemplo(),antes=factor.slice()
  continuidadOral(datos,boca,factor,factor.keys())
  assert.deepEqual(factor.slice(2),antes.slice(2))
})

test('igualar influencia conserva la abertura de la incisión y sus dos signos',()=>{
  const p=boca.center
  const factor=new Float32Array([.6,.9]),datos={POSITION:{a:[...p,...p]}}
  continuidadOral(datos,boca,factor,factor.keys())
  const y=signo=>labios(boca,p,signo,1)[0][1]
  assert.equal(factor[0],factor[1])
  assert.ok(factor[0]*y(1)>0&&factor[1]*y(-1)<0)
})
