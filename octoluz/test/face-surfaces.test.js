// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {triangulos,superficies,revisarParpadosSuperficie} from '../src/face-surfaces.js'

const T=[[0,0,0],[4,0,0],[0,4,0]]
const mover=(cara,dx,dy,dz)=>cara.map(([x,y,z])=>[x+dx,y+dy,z+dz])
const punto=p=>[p,p,p]
const cerca=(t,u)=>assert.ok(Math.abs(t-u)<1e-7,`${t} frente a ${u}`)

test('dos caras atraviesan el mismo plano entre claves libres a varias escalas',()=>{
  for(const s of [1e-7,1,1e7]){
    const A=T.map(p=>p.map(x=>s*x)),B=mover(A,1.3*s,.4*s,0)
    const a=mover(A,0,0,-.8*s),b=mover(A,0,0,1.2*s)
    const c=mover(B,0,0,.2*s),d=mover(B,0,0,-.8*s)
    assert.equal(triangulos(a,a,c,c),null)
    assert.equal(triangulos(b,b,d,d),null)
    cerca(triangulos(a,b,c,d).t,1/3)
    cerca(triangulos(d,c,b,a).t,2/3)
  }
})

test('primer contacto interior de arista contra arista, sin vértices tocando',()=>{
  const a=[[-2,0,0],[2,0,0],[0,-1,-1]],b=[[0,-2,0],[0,2,0],[1,0,1]]
  for(const p of a)assert.equal(triangulos(punto(p),punto(p),b,b),null)
  for(const p of b)assert.equal(triangulos(punto(p),punto(p),a,a),null)
  const c=mover(b,0,0,1),d=mover(b,0,0,-3)
  assert.equal(triangulos(a,a,c,c),null)
  assert.equal(triangulos(a,a,d,d),null)
  cerca(triangulos(a,a,c,d).t,.25)
})

test('cúbica con dos raíces internas y tangencia doble de una cara que gira',()=>{
  const A=t=>[[0,0,0],[1,t,0],[0,1,t]]
  for(const [z,dz,primera] of [[.048,.14,.2],[.064,.16,.4]]){
    const B=t=>punto([.5*t,.4,z+t*dz])
    cerca(triangulos(A(0),A(1),B(0),B(1)).t,primera)
  }
})

test('coplanares, puntos, segmentos y cajas solapadas sin contacto',()=>{
  const a=[[-2,1,0],[-1,1,0],[-1.2,2,0]]
  cerca(triangulos(T,T,a,mover(a,7,0,0)).t,1/7)
  const fuera=mover(T,2.01,2,0)
  assert.equal(triangulos(T,T,fuera,fuera),null)
  assert.equal(triangulos(T,T,T,T).t,0)
  const linea=[[0,0,0],[2,2,0],[1,1,0]],otra=mover(linea,0,.01,0)
  assert.equal(triangulos(linea,linea,otra,otra),null)
  cerca(triangulos(linea,linea,punto([-1,-1,0]),punto([3,3,0])).t,.25)
  cerca(triangulos(punto([0,0,0]),punto([0,0,0]),punto([0,-3,0]),punto([0,2,0])).t,.6)
  assert.throws(()=>triangulos(T,T,T,punto([NaN,0,0])),TypeError)
  assert.throws(()=>triangulos(T,T,T,[T[0],T[1]]),TypeError)
})

// Los canales 7, 8 y 9 representan los tres apoyos. El 6 abre el pliegue.
const pose=(t,cierre=0)=>Float32Array.of(t,0,0,0,0,0,cierre,0,0,0)
function malla(caras,ids){
  const local=Float64Array.from(caras.flat(2))
  const tri=Uint32Array.from(ids,(_,i)=>i)
  const formas=Array.from({length:10},()=>new Float32Array(local.length))
  return {local,tri,ids,formas,unidad:1}
}
function empujar(m,k,eje,d){
  for(let i=0;i<m.ids.length;i++)m.formas[k][3*i+eje]=typeof d==='function'?d(i):d
}
test('la BVH encuentra el último diente y el borde de región, luego verifica la retracción',()=>{
  const ext=malla([T],[6,1,1]),caras=Array.from({length:12},(_,i)=>mover(T,60-5*i,0,-.5))
  caras.push(mover(T,.4,.7,-.5))
  const int=malla(caras,Array(39).fill(7)),poses=[pose(0),pose(1)]
  empujar(int,0,2,1);empujar(int,8,2,-2)
  const {dientes:d}=superficies(ext,int,{}, {},poses,7)
  assert.equal(d.carasA,1)
  assert.equal(d.carasB,13)
  assert.equal(d.pruebas,1)
  assert.equal(d.intermedios,1)
  cerca(d.primero,.5)
  assert.equal(d.restantes,0)
  assert.equal(d.ajustes,1)
  assert(poses[1][8]>.25&&poses[1][8]<.26)
  assert.equal(superficies(ext,int,{}, {},poses,7,false).dientes.contactos,0)
})
test('una reacción saturada sin mejora se deshace y deja constancia del cruce',()=>{
  const ext=malla([T],[6,6,6]),int=malla([mover(T,0,0,-2)],[7,7,7])
  const poses=[pose(0),pose(1)]
  empujar(int,0,2,4);empujar(int,8,2,-.4)
  const {dientes:d}=superficies(ext,int,{}, {},poses,7)
  assert.equal(d.limites,1)
  assert.equal(d.restantes,1)
  assert.equal(d.ajustes,0)
  assert.deepEqual(poses,[pose(0),pose(1)])
})
test('contacto inicial, separación y nuevo toque en la clave final',()=>{
  const ext=malla([T],[6,6,6]),int=malla([T],[7,7,7]),poses=[pose(0),pose(1),pose(0)]
  empujar(int,0,2,-1)
  const {dientes:d}=superficies(ext,int,{}, {},poses,7,false)
  assert.equal(d.heredados,1)
  assert.equal(d.contactos,1)
  cerca(d.primero,2)
  assert.deepEqual(poses,[pose(0),pose(1),pose(0)])
})
test('los labios se separan en el eje vertical y la unión original queda exenta',()=>{
  const borde=T.map(([x,y])=>[x,0,y])
  const ext=malla([borde,mover(borde,0,-.2,0)],[6,6,6,11,11,11])
  empujar(ext,0,1,i=>i<3?-.7:0)
  empujar(ext,7,1,i=>i<3?1:-1)
  const poses=[pose(0),pose(1)],vacio=malla([],[])
  const {labios:l}=superficies(ext,vacio,{}, {},poses,7)
  cerca(l.primero,2/7)
  assert.equal(l.restantes,0)
  assert(poses[1][7]>.25)
  const cosida=malla([borde,borde],[6,6,6,11,11,11])
  const {labios:c}=superficies(cosida,vacio,{}, {},poses,7)
  assert.equal(c.costuras,1)
  assert.equal(c.contactos,0)
})
test('el ojo plegado queda inactivo, el parpadeo usa el tercer apoyo y se vuelve a medir',()=>{
  const ext=malla([T],[2,3,5]),int=malla([mover(T,0,0,1)],[15,15,15])
  empujar(int,6,2,-1.7);empujar(int,9,2,1)
  const poses=[pose(0),pose(1),pose(1,1)]
  const s=superficies(ext,int,{}, {},poses,7)
  assert.equal(s.parpados.intervalos,1)
  assert.equal(s.parpados.intermedios,1)
  assert(poses[2][9]>.7)
  assert.equal(revisarParpadosSuperficie(ext,int,{},poses,9).contactos,0)
  assert.deepEqual(JSON.parse(JSON.stringify(s)),s)
})
