// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {cadena} from '../src/secundario.js'
import {planificar,local,reunir} from '../src/reparto.js'
import {silhueta} from '../src/conducta.js'
import {cicloHumano} from '../src/bipedo-accion.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}
const tomas=[45,120,67,81].map((n,i)=>({
 report:{falloCorporal:'prueba de reloj',tiempo:{frames:n+96,inicioVoz:48,finVoz:48+n,fps:24}},
 wav:Buffer.alloc(44+(n+96)*2000).fill(i+1,96044,96044+n*2000),cues:{energy:Array(96+n).fill(i)}
}))
test('Reloj compartido sin voces solapadas ni retornos al principio',()=>{
 const {plan:p,wav}=reunir(tomas)
 for(const [i,t] of p.turnos.entries()){
    let a=-1
    for(let f=0;f<p.frames;f++){
      const b=local(t,f)
      assert.ok(b>=a&&b<tomas[i].report.tiempo.frames)
      a=b
    }
    assert.equal(local(t,t.habla),48)
    assert.equal(wav[44+t.habla*2000],i+1)
    assert.equal(wav[43+t.habla*2000],0)
    assert.equal(wav[44+t.fin*2000],0)
    assert.equal(wav[43+t.fin*2000],i+1)
 }
 assert.equal(wav.length,44+p.frames*2000)
 assert.throws(()=>planificar(tomas.slice(1)))
})
test('Movimiento secundario amortiguado y contacto en subpasos',()=>{
 const base=Array.from({length:200},(_,i)=>[0,0,i===5?1:0])
 const a=cadena(base,24,1.8)
 assert.ok(a.max>0&&a.contactos>0&&a.max<.12)
 assert.ok(Math.abs(a.serie.at(-1)[0])<1e-5)
 assert.equal(cadena(base.slice(8),24,1.8).max,0)
})
test('Rechazar secuencias vacías, inmóviles y cortes de silueta',()=>{
 const a=[0,1,1,0,0],b=[1,1,0,0,0],c=[0,0,0,1,1]
 assert.ok(silhueta([a,a],5).alerta)
 assert.ok(silhueta([a,c],5).alerta)
 assert.ok(silhueta([[0,0]],2).alerta)
 assert.ok(!silhueta([a,b,a],5).alerta)
})
test('Las tres capturas generan ciclos periódicos con componentes dinámicas',()=>{
 for(const r of Object.values(ciclos)){
   const c=cicloHumano(r)
   assert.deepEqual(c.muestra(0),c.muestra(2))
   assert.ok(c.muestra(.5).every((v,i)=>Math.abs(v-c.muestra(0)[i])>1e-5))
 }
 assert.ok(ciclos['09_01'].paso<ciclos['07_01'].paso)
})