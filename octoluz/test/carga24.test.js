// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {limitarAceleracion} from '../src/bipedo-carga.js'
import {medirPinza,auditarPinza} from '../src/mano.js'

const v=(...p)=>new Vector3(...p)
test('El pico de aceleración incluye el peso y conserva ambas anclas',()=>{
  const ruta=Array.from({length:25},(_,i)=>v(i*.01,i===10?.014:0,0))
  const a=ruta[0].clone(),b=ruta.at(-1).clone()
  const t=limitarAceleracion(ruta,24,13)
  assert.ok(t.pasos>0&&t.pasos<=160)
  assert.deepEqual(ruta[0],a)
  assert.deepEqual(ruta.at(-1),b)
  for(let i=1;i<ruta.length-1;i++){
    const aceleracion=ruta[i-1].clone().add(ruta[i+1]).addScaledVector(ruta[i],-2)
      .multiplyScalar(24*24).add(v(0,9.81,0))
    assert.ok(aceleracion.length()<13.001)
  }
  assert.throws(()=>limitarAceleracion(ruta,0,13))
})
test('Una trayectoria holgada no se altera',()=>{
  const ruta=[v(0,0,0),v(0,0,1),v(0,0,2)]
  const copia=ruta.map(x=>x.clone())
  assert.equal(limitarAceleracion(ruta,30,11).pasos,0)
  assert.deepEqual(ruta,copia)
})
test('Dos falanges del mismo lado no constituyen una oposición',()=>{
  for(const s of [-1,1]){
    const puntos=[{id:'Thumb2',p:v(-.01,.007,0)},{id:'Index2',p:v(.01,s*.007,0)}]
    const l=medirPinza(puntos,v())
    assert.equal(l.oposicion,s)
    const pinza={fps:24,masaKg:.9,mu:.68,muestras:[]}
    const rig={limbs:[null,{arm:[]}],pinza:{medir:()=>puntos,centro:v()}}
    for(let i=0;i<3;i++)auditarPinza({mano:[[0,0,0],[0,0,0],[0,0,0]],inicio:0,fin:2,pinza},rig,i)
    assert.equal(pinza.resumen.viable,s===-1)
    assert.equal(pinza.resumen.sinFriccion,0)
    assert.equal(pinza.resumen.sinOposicion,s===-1?0:3)
  }
})
