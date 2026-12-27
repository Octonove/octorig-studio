// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {referencia10,generarPerfil10} from '../src/modelo10.js'
import * as ref from '../src/referencias09.js'

const leer=r=>JSON.parse(readFileSync(new URL(r,import.meta.url)))
const datos=leer('../data/generador10/modelo.json')
const plan=(mezcla=.75,zancada=.5,talon=.5)=>({
 biomecanica:{perfil:{piernaM:.9},controles:{zancada,talon}},ajuste:{mezcla}
})
const rejilla=Array.from({length:501},(_,i)=>i/500)
const acotada=v=>Number.isFinite(v)&&v>=0&&v<=1

test('10 · Procedencia de los ciclos y exclusión por toma completa',()=>{
 const ciclos=leer('../src/ciclos-cmu.json')
 const previas=leer('../data/referencias09/capturas.json').muestras
 assert.equal(new Set(Object.values(datos.huellas)).size,13)
 for(const [id,x] of Object.entries(ciclos))assert.equal(datos.huellas[id],x.sha256)
 for(const v of previas)assert.equal(datos.huellas[v.fuente.split(' ')[1]],v.sha256)
 for(const [k,n] of [['marcha',12],['paso',13],['recepcion',4]]){
  const m=datos[k]
  assert.equal(m.muestras.length,n)
  assert.equal(m.ejemplos,n)
  assert.equal(m.bases.length,2)
  assert.equal(m.bases[0].length,33)
  assert.equal(m.validacion.reduce((s,v)=>s+v.ejemplos,0),n)
  for(const v of m.validacion){
   assert.match(datos.huellas[v.reservada],/^[a-f0-9]{64}$/)
   const muestras=m.muestras.filter(x=>x.fuente===v.reservada)
   assert.equal(muestras.length,v.ejemplos)
   for(const a of muestras){
    assert.ok(a.inicio>=2&&a.inicio<a.fin)
    assert.ok(Math.abs((a.fin-a.inicio)/120-a.x[0])<.00001)
   }
  }
 }
})

test('10 · Se aplica el condicionamiento sólo si reduce el error de validación',()=>{
 for(const familia of ['paso','marcha','recepcion']){
  const campo=datos[familia]
  const error=campo.validacion.reduce((s,v)=>s+v.rmse-v.rmseMedia,0)
  const a=generarPerfil10(familia,.3,.2),b=generarPerfil10(familia,.7,.4)
  assert.equal(a.condicionada,error<0)
  if(familia==='recepcion'){
   assert.equal(a.condicionada,false)
   assert.deepEqual(a.pesos,[0,0])
   assert.deepEqual(a.curva,b.curva)
  }else{
   assert.equal(a.condicionada,true)
   assert.notDeepEqual(a.curva,b.curva)
  }
 }
})

test('10 · Perfiles acotados, sin rebotes y reproducibles en los extremos',()=>{
 for(const familia of ['paso','marcha','recepcion']){
  for(const t of [-1,.2,.4,.5,.6,2])for(const h of [-1,.2,.4,1]){
   const x=generarPerfil10(familia,t,h)
   assert.deepEqual(x, generarPerfil10(familia,t,h))
   assert.ok(x.curva.every(acotada))
   assert.equal(x.curva[0],0)
   assert.equal(x.curva.at(-1),familia==='recepcion'?1:0)
   const k=x.curva.indexOf(1)
   assert.ok(k>0)
   for(let j=1;j<x.curva.length;j++)assert.ok(j<=k?x.curva[j]>=x.curva[j-1]:x.curva[j]<=x.curva[j-1])
  }
 }
})

test('10 · Mezcla cero conserva la referencia y el modelo responde al control',()=>{
 const previo=referencia10(ref,plan(0)),corto=referencia10(ref,plan(1,.1,.2)),largo=referencia10(ref,plan(1,.9,.9))
 assert.notEqual(corto.elevacionLibre(.25),largo.elevacionLibre(.25))
 for(const u of rejilla){
  assert.equal(previo.elevacionLibre(u),ref.elevacionLibre(u))
  assert.equal(previo.compresionAterrizaje(u),ref.compresionAterrizaje(u))
  for(const modelo of [corto,largo]){
   assert.ok(acotada(modelo.elevacionLibre(u)))
   for(const muestra of [ref.referenciaSalto,ref.biblioteca09.frontal])assert.ok(acotada(modelo.compresionAterrizaje(u,muestra)))
  }
 }
 assert.throws(()=>referencia10(ref,plan(NaN)))
 assert.throws(()=>generarPerfil10('desconocido',.5,.4))
 assert.throws(()=>generarPerfil10('paso',Infinity,.4))
 assert.throws(()=>corto.elevacionLibre(NaN))
})
