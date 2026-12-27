// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {gargantaAbierta,mandibulaNativa,apoyoLabial} from '../src/oral-natural.js'
import {separarLabios} from '../src/face-variable.js'

function muestra(salto=.28,pigmento=[.58,.13,.16]){
  const pos=[],color=[],tri=[],uv=[]
  for(let y=0;y<9;y++)for(let x=0;x<5;x++){
    pos.push((x-2)*.08,-.14-.06*y,.04+.095*y)
    color.push(...pigmento);uv.push(0,0)
    if(y*x){const i=5*y+x;tri.push(i-6,i-5,i,i-6,i,i-1)}
  }
  const v={px:60,cols:160,rows:100,top:.6,cx:0,rgb:new Uint8Array(160*100*3),
    point:(x,y)=>[(x-80)/60,(36-y)/60,y>=58?1-salto:1]}
  for(let y=58;y<100;y++)for(let x=69;x<=91;x++)v.rgb.set([193,71,99],3*(160*y+x))
  const g={pos,tri,color,stride:3,uv}
  return {g,v,m:gargantaAbierta(g,v,1,[0,0,1])}
}
test('La lengua debe confirmar el relieve y la pigmentación del componente',()=>{
  assert.equal(muestra(0).m,undefined)
  assert.equal(muestra(.28,[.3,.28,.22]).m,undefined)
  const {m}=muestra()
  assert.equal(m.kind,'jaw')
  assert.equal(m.evidence.meridianos,9)
  assert.ok(m.center[1]<-.28&&m.center[2]===1)
})
test('La boca abierta mantiene su tejido y solo gira la parte móvil',()=>{
  const {g,m}=muestra()
  const datos={POSITION:{a:g.pos},TEXCOORD_0:{a:g.uv},COLOR_0:{a:g.color,d:3}}
  const antes=g.pos.slice()
  const {tri,bordes}=separarLabios(datos,g.tri,m,new Map())
  assert.equal(tri,g.tri)
  assert.deepEqual(bordes,[])
  const {info,mover}=mandibulaNativa(datos,tri,m,1,0)
  assert.equal(info.dientes,0)
  assert.equal(info.lengua[1],45)
  assert.equal(Math.hypot(...mover(0,g.pos.slice(0,3))[0]),0)
  const [apertura,,,punta]=mover(44,g.pos.slice(-3))
  assert.ok(apertura[1]<0&&punta[1]>0)
  assert.deepEqual(g.pos,antes)
})
test('Solo se desplaza la costura extrema si queda soporte para el mentón',()=>{
  const pico={centro:[0,.1,1],ancho:.19}
  const v={top:1,px:100,point:(x,y)=>[x/100,1-y/100,Math.abs(x)<14?1:0]}
  assert.equal(apoyoLabial(v,0,125,100,1,pico),undefined)
  const apoyo=apoyoLabial(v,0,94,100,1,pico)
  assert.ok(apoyo.apoyo>=.1&&apoyo.centro[1]>.10&&apoyo.centro[1]<.2)
})
