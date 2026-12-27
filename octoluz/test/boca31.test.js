// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {buscarCoronas,actuarCoronas} from '../src/oral-coronas.js'

function ejemplo({escala=1,menton=true,filas=2,blanco=true,separacion=.52}={}){
  const pos=[],rgb=[],tri=[]
  const d={POSITION:{a:pos},COLOR_0:{a:rgb,d:3}}
  function pieza(x,y,z,a,b,c,color){
    const base=pos.length/3
    for(const k of [0,1,2,3,4,5,6,7]){
      pos.push((x+(k&1?a:-a)/2)*escala,(y+(k&2?b:-b)/2)*escala,(z+(k&4?c:-c)/2)*escala)
      rgb.push(...color)
    }
    for(const [a,b,c,d]of [[0,1,3,2],[4,6,7,5],[0,2,6,4],[1,5,7,3],[0,4,5,1],[2,3,7,6]]){
      // Costuras UV con los mismos puntos deben permanecer unidas.
      const k=pos.length/3
      for(const i of [a,b,c,d]){
        pos.push(...pos.slice(3*(base+i),3*(base+i)+3))
        rgb.push(...color)
      }
      tri.push(k,k+1,k+2,k,k+2,k+3)
    }
  }
  for(let f=0;f<filas;f++)for(const u of [-.3,-.1,.1,.3])pieza(u,-f*separacion,0,.14,.24,.14,blanco?[.74,.72,.69]:[.54,.03,.01])
  if(menton)pieza(0,-separacion-.12,-.32,1,.6,.87,[.35,.17,.06])
  const m={center:[0,0,0],width:escala}
  const c=buscarCoronas(d,tri,m)
  return {d,tri,m,c}
}

test('reconoce dos filas independientes con costuras y conserva las coronas superiores',()=>{
  for(const escala of [.005,1,32]){
    const {d,m,c}=ejemplo({escala})
    assert.equal(c.alta.piezas.length,4)
    assert.equal(c.baja.piezas.length,4)
    const {info,mover}=actuarCoronas(d,m,c,1,0)
    assert.deepEqual(info.control.alertas,[])
    assert.ok(info.control.pares>0)
    assert.equal(info.control.posiblesContactos,0)
    assert.ok(info.cierreMaximo>0)
    assert.ok(info.giroMaximo>0)
    const pose=(i,t)=>{
      const p=d.POSITION.a.slice(3*i,3*i+3)
      const [a,r,b,f]=mover(i,p)
      return p.map((s,k)=>s+(1-t)*f[k]+t*a[k]+4*t*(1-t)*b[k]+r[k])
    }
    const a=c.alta.ids[0],b=c.baja.ids[0],h=c.menton.ids[0]
    assert.deepEqual(pose(a,0),pose(a,1))
    assert.ok(pose(b,0)[1]>pose(b,1)[1])
    const distancia=t=>Math.hypot(...pose(b,t).map((v,k)=>v-pose(h,t)[k]))/escala
    for(let i=0;i<=24;i++)assert.ok(Math.abs(distancia(i/24)-distancia(0))<.001)
  }
})

test('una sola fila, pigmento rojo y una pieza aislada no acreditan dentición',()=>{
  assert.equal(ejemplo({filas:1}).c,undefined)
  assert.equal(ejemplo({blanco:false}).c,undefined)
  assert.equal(ejemplo({filas:0}).c,undefined)
})

test('conserva una boca con esmalte real pero sin mentón separable',()=>{
  const {d,m,c}=ejemplo({menton:false})
  const {info}=actuarCoronas(d,m,c,1,0)
  assert.equal(info.sinMovimiento,true)
  assert.deepEqual(info.control.alertas,['Mentón independiente sin confirmar'])
})

test('se abstiene ante solape previo o pesos incompatibles',()=>{
  const {d,m,c}=ejemplo({separacion:.225})
  assert.equal(actuarCoronas(d,m,c,1,0).info.sinMovimiento,true)
  const a=ejemplo(),n=a.d.POSITION.a.length/3
  a.d.WEIGHTS_0={a:new Float32Array(4*n).fill(1)}
  a.d.JOINTS_0={a:new Uint16Array(4*n)}
  a.d.JOINTS_0.a[a.c.baja.ids[0]*4]=1
  assert.deepEqual(actuarCoronas(a.d,a.m,a.c,1,0).info.control.alertas,['Articulación no rígida en la mordida'])
})

