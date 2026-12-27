// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluarObjeto} from '../src/semantic-object.js'

// Volúmenes analíticos independientes de los modelos de prueba.
function redondo(perfil,profundidad=1,descentrar=0){
  const pos=[],tri=[],n=56
  for(let i=0;i<=n;i++){
    const y=1-2*i/n,r=perfil(y)
    for(let j=0;j<n;j++){
      const a=2*Math.PI*j/n
      pos.push(r*Math.cos(a)+descentrar*y,y,profundidad*r*Math.sin(a))
      if(i){
        const k=i*n+j,l=i*n+(j+1)%n
        tri.push(k,l,l-n,k,l-n,k-n)
      }
    }
  }
  return {pos:Float32Array.from(pos),tri:Uint32Array.from(tri)}
}
function panel(){
  const pos=[],tri=[]
  for(const z of [-.24,.24]){
    const base=pos.length/3
    for(const y of [-1,1])for(const x of [-.8,.8])pos.push(x,y,z)
    tri.push(base,base+1,base+2,base+2,base+1,base+3)
  }
  return {pos:Float32Array.from(pos),tri:Uint32Array.from(tri)}
}
const esfera=y=>Math.sqrt(1-y*y)
const torneado=y=>.76-.38*Math.exp(-(((y-.55)/.2)**2))

test('panel rígido, invariante a escala, posición, material y nombre',()=>{
  const g=panel(),antes=g.pos.slice()
  const r=evaluarObjeto(g)
  assert.ok(r.veto&&r.evidence.panel>=.8)
  assert.deepEqual(g.pos,antes)
  const movida=g.pos.map((v,k)=>v*2+[4,-6,9][k%3])
  const s=evaluarObjeto({pos:movida,tri:g.tri,get color(){throw Error('No leer el color')},
    get doc(){throw Error('No leer nombres')},get map(){throw Error('No leer la textura')}})
  assert.equal(s.veto,r.veto)
  assert.equal(s.reason,r.reason)
})
test('una hoja muy delgada se distingue del mismo perfil con volumen',()=>{
  const r=evaluarObjeto(redondo(esfera,.068))
  assert.ok(r.veto&&r.evidence.lamina>=.8)
  const q=evaluarObjeto(redondo(esfera))
  assert.equal(q.veto,false)
  assert.equal(q.evidence.neck,0)
})
test('la constricción aislada sin simetría axial no certifica una pieza torneada',()=>{
  const r=evaluarObjeto(redondo(torneado))
  assert.ok(r.veto&&r.evidence.torno>=.8)
  assert.equal(evaluarObjeto(redondo(torneado,1,.6)).veto,false)
})
test('una malla abierta con relieve no se interpreta como una lámina por carecer de dorso',()=>{
  const g=redondo(esfera)
  const tri=[]
  for(let i=0;i<g.tri.length;i+=3){
    const t=g.tri.slice(i,i+3)
    if(t.every(k=>g.pos[k*3+2]>=0))tri.push(...t)
  }
  const r=evaluarObjeto({pos:g.pos,tri})
  assert.equal(r.veto,false)
  assert.ok(r.evidence.thickness85<.001)
})
test('si faltan muestras, el control no decide por el detector facial',()=>{
  for(const g of [{},{pos:[0,0,0],tri:[0,0,0]}]){
    const r=evaluarObjeto(g)
    assert.deepEqual([r.veto,r.score,r.evidence.usable],[false,0,false])
    assert.equal(typeof r.reason,'string')
  }
})
