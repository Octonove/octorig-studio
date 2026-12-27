// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {medirVolumen,medirBanda} from '../src/eye-medicion.js'
import {elevarBorde} from '../src/eye-clearance.js'
import {unirPiel} from '../src/eye-union.js'

test('El volumen de un tetraedro se conserva al trasladarlo y delata una dilatación',()=>{
  const xyz=[0,0,0,1,0,0,0,1,0,0,0,1],esclera=[0,1,2,1,2,3,2,3,0,3,0,1]
  const mover=xyz.map((v,k)=>v+7*(k%3)),hinchar=xyz.map(v=>v*2)
  const r=medirVolumen({xyz,esclera},[{p:mover}],.001)
  assert.ok(Math.abs(r.reposoMM3-1/6)<1e-10)
  assert.ok(r.variacionMax<1e-12)
  assert.ok(Math.abs(medirVolumen({xyz,esclera},[{p:hinchar}],.001).variacionMax-7)<1e-10)
  assert.equal(medirVolumen({xyz,esclera:[]},[],1),null)
  assert.equal(medirVolumen({xyz,esclera},[{p:[]}],1),null)
})

test('Un anclaje sigue el movimiento de su donante y cuantifica el deslizamiento relativo',()=>{
  const xyz=[0,0,0,1,0,0,0,1,0,.25,.25,.002]
  const m={xyz,banda:[3,3],epidermis:[0,1,2],esclera:[]}
  const p=xyz.map((x,k)=>x+k%3)
  assert.ok(medirBanda(m,[{p}],.04).derivaMaxMM<1e-10)
  p[9]+=.05
  const b=medirBanda(m,[{p}],.04)
  assert.ok(Math.abs(b.mediaMM-.08)<1e-9)
  assert.ok(Math.abs(b.derivaMaxMM-2)<1e-9)
  assert.equal(medirBanda({...m,esclera:[0,1,2]},[],.04).incompleto,true)
})

test('La elevación detecta obstáculos interiores y rechaza una raíz fija atravesada',()=>{
  const a={x:0,y:0,z:0,fijo:true},b={x:1,y:0,z:0,extra:0},c={x:0,y:1,z:0,extra:0}
  const f={a:0,b:1,c:2,x0:.2,y0:.2,x1:.3,y1:.3,ax:.2,ay:.2,u:.1,v:0,s:0,t:.1}
  const pos=[.2,.2,.04,.3,.2,0,.2,.3,0],registro={pruebas:0}
  const soporte=new Set()
  assert.equal(elevarBorde(a,b,c,[f],pos,0,registro,soporte),true)
  assert.equal(soporte.size,3)
  assert.ok(Math.abs(b.extra-.1)<1e-9)
  assert.equal(elevarBorde(a,b,c,[{...f,ax:0,ay:0,x0:0,y0:0}],pos,0,registro),false)
})

test('La banda incorpora pesos de tres vértices y conserva la raíz sin mover el tejido previo',()=>{
  const p=[-2,-2,0,2,-2,0,0,2,0,-.2,0,.01,0,-.2,.01,.2,0,.01,0,.2,.01]
  const datos={POSITION:{a:p},JOINTS_0:{a:[]},WEIGHTS_0:{a:[]}}
  const j=datos.JOINTS_0.a,w=datos.WEIGHTS_0.a
  for(let i=0;i<7;i++){j.push(i,0,0,0);w.push(1,0,0,0)}
  const o={x:0,y:0,z:0,w:1,h:1,aislado:()=>false}
  const rejilla=[[3,4,5],[3,6,5]].map(l=>l.map(i=>Array(5).fill(i)))
  const caras=[],apoyos=new Set(),previo=p.slice()
  const insertar=(_,a,b,t,v)=>{const n=p.length/3;p.push(...v);j.push(0,0,0,0);w.push(1,0,0,0);return n}
  const resolver=rayo=>unirPiel(datos,o,rejilla,caras,[],rayo,null,apoyos,insertar)
  assert.equal(resolver(()=>null).completa,false)
  assert.deepEqual(p,previo)
  const r=resolver(()=>({a:0,b:1,c:2,i:.25,j:.25,k:.5,d:0}))
  assert.equal(r.anclajes,4)
  assert.equal(caras.length,24)
  assert.deepEqual(p.slice(0,previo.length),previo)
  assert.deepEqual(j.slice(-4),[2,0,1,0])
  assert.deepEqual(w.slice(-4),[.5,.25,.25,0])
  assert.ok(r.huecoFinalMedio<r.huecoInicialMedio)
})
