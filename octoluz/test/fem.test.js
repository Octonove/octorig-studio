// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {ensamblar,simularVolumen} from '../src/fem.js'
import {fibras,simularTejido} from '../src/musculos.js'

const cerca=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<tol,`${a} frente a ${b}`)
const unidad=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]
const material={densidad:3,young:25,poisson:.25} // λ = μ = 10
const pruebas=[
  ()=>[1,0,0],([x,y])=>[-y,x,0],([x])=>[x,0,0],([,y])=>[0,y,0],([,y])=>[y,0,0]
]
const campos=nodos=>pruebas.map(f=>Float64Array.from(nodos.flatMap(f)))

test('FEM · traslación, giro infinitesimal, tracción y corte en tetraedros afines',()=>{
  const oblicuo=[[4,-1,2],[4,1,3],[6,1,3],[6,1,6]]
  for(const [nodos,V] of [[unidad,1/6],[oblicuo,2]])for(const ids of [[0,1,2,3],[2,1,0,3]]){
    const {volumen,masa,K,M}=ensamblar(nodos,[ids],campos(nodos),material)
    cerca(volumen,V)
    cerca(masa,3*V)
    cerca(M[0][0],masa)
    for(let i=0;i<pruebas.length;i++){
      cerca(K[0][i],0)
      cerca(K[1][i],0)
      for(let j=0;j<pruebas.length;j++){
        cerca(K[i][j],K[j][i])
        cerca(M[i][j],M[j][i])
      }
    }
    cerca(K[2][2],30*V)
    cerca(K[2][3],10*V)
    cerca(K[4][4],10*V)
    cerca(K[2][4],0)
  }
})

test('FEM · dos elementos suman masa y energía, la rigidez cambia con el material',()=>{
  const nodos=[...unidad,[0,0,-1]],t=[[0,1,2,3],[0,2,1,4]]
  const a=ensamblar(nodos,t,campos(nodos),material)
  const b=ensamblar(nodos,t,campos(nodos),{...material,young:50})
  cerca(a.masa,1)
  cerca(a.M[0][0],1)
  cerca(a.M[2][2],.25)
  cerca(a.K[2][2],10)
  cerca(b.K[2][2],20)
  cerca(a.M[2][2],b.M[2][2])
})

function rostro(u=1,alto=14){
  return {mouth:[0,0,0],mouthWidth:48*u,eye:[28*u,50*u,-2*u],curve:u*4,
    regions:{eyes:[-1,1].map(side=>({side,center:[side*28*u,50*u,-2*u],
      width:25*u,height:alto*u,covered:false}))}}
}
function entrada(fps){
  const tiempos=Float32Array.from({length:fps*2+1},(_,i)=>i/fps)
  const w=new Float32Array(tiempos.length*11)
  for(let i=0;i<tiempos.length;i++){
    const t=tiempos[i]
    w[i*11+2]=Math.max(0,Math.min(1,4*t,4*(1-t)))
  }
  return [tiempos,w]
}
const simular=(p,par)=>simularVolumen(fibras(p),...par,p)

test('FEM · pulso, simetría bilateral, acoplamiento pasivo y recuperación',()=>{
  const p=rostro(),par=entrada(24),original=par[1].slice()
  const {datos,estados}=simular(p,par)
  const anterior=simularTejido(fibras(p),...par)
  assert.deepEqual(par[1],original)
  assert.equal(estados.length,par[0].length)
  assert.equal(datos.modos,10)
  assert(datos.nodos>datos.fijos&&datos.fijos>0&&datos.tetraedros>datos.nodos)
  assert(datos.recorridoMax>0&&datos.velocidadMax>0&&datos.subpasos>=720)
  assert(datos.jacobianoMin>0&&datos.jacobianoMin<1&&datos.jacobianoMax>1)
  assert(datos.variacionVolumenMax>0&&datos.variacionVolumenMax<.02)
  assert(estados.every(v=>v instanceof Float32Array&&v.length===10&&v.every(x=>x>=0&&x<=1)))
  assert(estados[0].every(x=>x===0))
  assert(estados[12][8]>.4)
  assert(estados[24][8]>.01)
  assert(estados.at(-1).every(x=>x<1e-6))
  assert(Math.abs(anterior.estados[12][8]-estados[12][8])>.02)
  for(const v of estados)for(let j=0;j<4;j++)cerca(v[j],v[j+4],1e-6)
  // El cigomático no tiene entrada de Redondear. El tejido transmite carga.
  assert.equal(fibras(p)[0].activar(par[1].subarray(132,143)),0)
  assert(estados[12][0]>.001)
})

test('FEM · escala normalizada, convergencia temporal y perfil individual',()=>{
  const a=simular(rostro(),entrada(24)),b=simular(rostro(),entrada(120))
  const c=simular(rostro(1/512),entrada(24))
  assert.deepEqual(a,c)
  for(let k=0;k<a.estados.length;k++)for(let j=0;j<10;j++)
    cerca(a.estados[k][j],b.estados[k*5][j],.002)
  const par=entrada(24)
  par[1].fill(1)
  const normal=simular(rostro(),par),alto=simular(rostro(1,30),par)
  assert(Math.abs(normal.estados[12][2]-alto.estados[12][2])>.03)
  assert(normal.datos.jacobianoMin>.5&&alto.datos.jacobianoMin>.5)
  assert(normal.datos.variacionVolumenMax<.02&&alto.datos.variacionVolumenMax<.02)
})

test('FEM · impulso breve, claves irregulares y órbita cubierta',()=>{
  const p=rostro(),t=[0,.003,.006,.02,.08,.2,.4,1.5],w=new Float32Array(11*t.length)
  p.regions.eyes[0].covered=true
  w.fill(1,11,22)
  const {estados}=simular(p,[t,w])
  assert(estados[3][8]>estados[1][8]&&estados[3][6]>0)
  assert(estados.every(x=>x[2]===0&&x[3]===0))
  assert(estados.at(-1).every(x=>x<1e-6))
  const reposo=simular(p,[t,w.fill(0)])
  assert(reposo.estados.every(v=>v.every(x=>x===0)))
  cerca(reposo.datos.jacobianoMin,1)
  cerca(reposo.datos.variacionVolumenMax,0)
})

test('FEM · rechaza tetraedros planos, materiales singulares y tiempos incoherentes',()=>{
  assert.throws(()=>ensamblar(unidad,[[0,1,2,2]],campos(unidad)),/degenerado/)
  assert.throws(()=>ensamblar(unidad,[[0,1,2,3]],campos(unidad),{...material,poisson:.5}),/Material/)
  for(const t of [[0,-1],[0,0],[0,NaN],[0,121]])
    assert.throws(()=>simular(rostro(),[t,new Float32Array(22)]),/tiempos/)
  assert.throws(()=>simular(rostro(),[[0],new Float32Array(10)]),/Claves/)
})
