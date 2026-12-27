// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {presionQ,relieveQ} from '../src/quad-direction.js'
import {alternativa} from '../src/performance-review.js'
test('La resultante de cargas recoge giro y aceleración, sin alterar los apoyos',()=>{
 const puntos=(x)=>[{p:new Vector3(x,1,1),masa:.7},{p:new Vector3(-x,.5,1),masa:.3}]
 const quietos=presionQ(puntos(1),puntos(1),puntos(1),24)
 assert.ok(Math.abs(quietos.x-.4)<1e-8)
 assert.equal(quietos.z,1)
 const impulso=presionQ(puntos(1),puntos(1),puntos(1+1/576),24)
 assert.ok(Math.abs(impulso.x-(.4-.55/9.81))<1e-8)
})
test('El cambio de rasante llega a los dos niveles con tangente horizontal',()=>{
 const g=relieveQ({inicio:-1,fin:1,altura:.12})
 assert.equal(g(-2).y,0);assert.equal(g(0).y,.06)
 assert.equal(g(2).y,.12);assert.ok(Math.abs(g(1).pitch)<1e-9)
 assert.ok(g(.42).pitch<0)
 assert.throws(()=>relieveQ({inicio:1,fin:0,altura:.12}))
})
test('Sólo se reconsidera el gesto cuando lo justifica la observación',()=>{
 assert.equal(alternativa({cruces:0,ausentes:0,alertas:[]}),null)
 const a=alternativa({cruces:1,ausentes:0,exposicion:true,boca:{visible:true},alertas:[]})
 assert.equal(a.apertura,1);assert.ok(a.radioOcular>1)
 assert.ok(alternativa({ausentes:1,boca:{visible:false}}).apertura>1)
})