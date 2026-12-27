// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {fibras,simularTejido} from '../src/musculos.js'
import {resolver,labios} from '../src/face-sweep.js'

const perfil={mouth:[0,0,0],mouthWidth:48,eye:[28,50,-2],regions:{eyes:[-1,1].map(side=>({
  side,center:[side*28,50,-2],width:25,height:14,covered:false}))}}

function pulso(fps){
  const tiempos=Float32Array.from({length:fps*2+1},(_,i)=>i/fps)
  const w=new Float32Array(tiempos.length*11)
  for(let i=0;i<tiempos.length;i++)w[i*11+2]=Math.max(0,Math.min(1,4*tiempos[i],4*(1-tiempos[i])))
  return simularTejido(fibras(perfil),tiempos,w)
}

test('tejido con inercia, acoplamiento elástico y recuperación en reposo',()=>{
  const {estados,datos}=pulso(24)
  assert.equal(estados[0].length,10)
  assert(estados.every(v=>v.every(x=>Number.isFinite(x)&&x>=0&&x<=1)))
  assert(estados[0].every(x=>!x))
  assert(estados[12][8]>.4)
  assert(estados[24][8]>.01)
  assert(estados.at(-1).every(x=>x<1e-5))
  assert(datos.enlaces>0&&datos.subpasos>=600)
  const rapido=pulso(120)
  for(let j=0;j<estados.length;j++)for(let i=0;i<10;i++)
    assert(Math.abs(estados[j][i]-rapido.estados[5*j][i])<.009)
})

test('apoyo labial restaura la separación con compresión muscular',()=>{
  const ext={ids:[6,11],local:[0,.2,0,0,-.2,0],unidad:1,formas:[[0,-.5,0,0,.5,0],[0,1,0,0,-1,0]]}
  const pesos=[[0,0],[1,0]]
  const r=labios(ext,0,pesos,1)
  assert.equal(r.intermedios,1)
  assert(Math.abs(r.primero-.4)<1e-6&&Math.abs(pesos[1][1]-.3)<1e-6)
  assert(r.deficitMax<1e-6)
})

test('diente que cruza un labio entre claves con ambos extremos libres',()=>{
  const f=(n,d)=>Float32Array.from({length:n*3},(_,k)=>k%3===2?d:0)
  const ext={ids:[6,6,6],tri:[0,1,2],local:[-2,-2,0,2,-2,0,0,2,0],unidad:1,formas:Array(4).fill(f(3,0))}
  const int={ids:new Float32Array(209).fill(7),local:f(209,-.8),unidad:1,
    formas:[f(209,1.6),f(209,0),f(209,-2),f(209,0)]}
  const pesos=[[0,0,0,0],[1,0,0,0]]
  const {dientes}=resolver(ext,int,perfil,{verticesLabios:0},pesos,1)
  assert.equal(dientes.intermedios,3)
  assert(Math.abs(dientes.primero-.2)<1e-6)
  assert.equal(dientes.restantes,0)
  assert(pesos[1][2]>0)
})

