// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {esferas,esferaTriangulo,proyectarFinal} from '../src/ccd.js'

const O=[0,0,0],T=[O,[4,0,0],[0,4,0]]
const cerca=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} frente a ${b}`)
const vector=(v,q)=>q.forEach((x,i)=>cerca(v[i],x))
const desplazar=(tri,z)=>tri.map(([x,y])=>[x,y,z])

test('Dos esferas se atraviesan sin solape en extremos, con movimiento relativo',()=>{
  const c=esferas([-4,0,0],[4,2,0],.25,[1,0,0],[-1,2,0],.75)
  cerca(c.t,.4)
  vector(c.normal,[-1,0,0])
  vector(proyectarFinal(c),[-6,0,0])
  vector(proyectarFinal(c,.1),[-6.1,0,0])
  vector(proyectarFinal(null),O)
})
test('Roce exacto, paso libre, reposo y contacto de salida',()=>{
  cerca(esferas([-1,1,0],[2,1,0],.5,O,O,.5).t,1/3)
  assert.equal(esferas([-1,1.00001,0],[2,1.00001,0],.5,O,O,.5),null)
  assert.equal(esferas([3,0,0],[3,0,0],1,O,O,1),null)
  assert.equal(esferas([3,0,0],[2.001,0,0],1,O,O,1),null)
  cerca(esferas([3,0,0],[2,0,0],1,O,O,1).t,1)
  const c=esferas(O,O,.5,O,O,1)
  cerca(c.t,0)
  cerca(c.profundidad,1.5)
  vector(proyectarFinal(c),[1.5,0,0])
  vector(proyectarFinal(esferas([1,0,0],[2,0,0],.5,O,O,.5)),O)
})
test('Cara a doble cara y triángulo móvil, sin depender del orden de vértices',()=>{
  const a=[1,1,0],l=desplazar(T,-3),h=desplazar(T,2)
  const c=esferaTriangulo(a,a,.2,l,h)
  cerca(c.t,.56)
  vector(c.normal,[0,0,1])
  vector(c.pesos,[.5,.25,.25])
  vector(proyectarFinal(c),[0,0,2.2])
  const d=esferaTriangulo(a,a,.2,h.toReversed(),l.toReversed())
  cerca(d.t,.36)
  vector(d.normal,[0,0,-1])
})
test('Cruce estrecho de arista, vértice, tangencia y fallo junto a la esquina',()=>{
  const c=esferaTriangulo([2,-.3,6300],[2,-.3,-3700],.5,T,T)
  cerca(c.t,.62996)
  vector(c.normal,[0,-.6,.8])
  vector(c.pesos,[.5,.5,0])
  const d=esferaTriangulo([-1,-1,1],[-1,-1,-1],1.5,T,T)
  cerca(d.t,.25)
  vector(d.pesos,[1,0,0])
  cerca(esferaTriangulo([2,-.5,1],[2,-.5,-2],.5,T,T).t,1/3,1e-6)
  assert.equal(esferaTriangulo([-1,-1,1],[-1,-1,-1],1,T,T),null)
})
test('Deformación independiente de vértices, cara móvil y contacto puntual',()=>{
  const l=desplazar(T,-1),h=[[0,0,0],[4,0,2],[0,4,2]],a=[1,1,0]
  const c=esferaTriangulo(a,a,0,l,h)
  cerca(c.t,.5)
  vector(c.normal,[-1/Math.sqrt(18),-1/Math.sqrt(18),4/Math.sqrt(18)])
  vector(c.pesos,[.5,.25,.25])
  // Plano z = t(x+y)/2 + t - 1. Distancia del centro en t=1/4.
  const radio=.5/Math.sqrt(1+1/32)
  const d=esferaTriangulo(a,a,radio,l,h)
  cerca(d.t,.25)
  vector(d.normal,[-1/Math.sqrt(66),-1/Math.sqrt(66),8/Math.sqrt(66)])
  const fin=a.map((x,i)=>x+proyectarFinal(d)[i])
  assert.equal(esferaTriangulo(fin,fin,radio*.999,h,h),null)
})
test('El barrido contra un triángulo puntual coincide con la solución analítica a distintas escalas',()=>{
  for(const s of [1e-10,.001,1,1000,1e10]){
    const b0=[s,2*s,-s],b1=[0,s,s]
    for(const f of [.15,.3,.45,.6,.75]){
      const a0=[-s,2*s,-s],a1=[s,(1+f)*s,s],r=.4*s
      const c=esferas(a0,a1,r,b0,b1,0)
      const d=esferaTriangulo(a0,a1,r,[b0,b0,b0],[b1,b1,b1])
      if(!c)assert.equal(d,null)
      else {cerca(d.t,c.t);vector(d.normal,c.normal)}
    }
  }
})
test('Colapso en segmento o punto, solape inicial y reposo separado',()=>{
  for(const tri of [[O,[0,2,0],[0,-1,0]],[O,O,[0,1,0]],[O,O,O]]){
    const c=esferaTriangulo([-2,0,0],[2,0,0],.2,tri,tri)
    cerca(c.t,.45)
    vector(c.normal,[-1,0,0])
    assert.equal(esferaTriangulo([2,0,0],[2,0,0],1,tri,tri),null)
    vector(proyectarFinal(esferaTriangulo(O,O,.4,tri,tri)),[.4,0,0])
  }
  cerca(esferaTriangulo([1,1,.1],[1,1,.1],.2,T,T).profundidad,.1)
  assert.equal(esferaTriangulo([1,1,.20001],[2,1,.20001],.2,T,T),null)
})
test('Los valores incompatibles no pasan por ausencia de contacto',()=>{
  assert.throws(()=>esferas(O,O,-1,O,O,1),RangeError)
  assert.throws(()=>esferaTriangulo([NaN,0,0],O,1,T,T),TypeError)
  assert.throws(()=>esferaTriangulo(O,O,1,[O,O],T),TypeError)
})
