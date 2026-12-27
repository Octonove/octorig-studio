// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {detectarOrganos} from '../src/face-organs.js'

// Dos discos con idéntico albedo sobre una placa. Únicamente cambia el
// perfil en profundidad. No hay tornillos ni hendidura simulando una boca.
function placa(aro){
  const pos=[],tri=[],uv=[],w=512,h=384,pixels=Buffer.alloc(w*h*3)
  const radio=(x,y)=>Math.hypot((Math.abs(x)-.42)/.24,(y-.08)/.24)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/w*2-1,y=.75-(j+.5)/h*1.5,r=radio(x,y)
    let color=r<.36?[8,12,16]:r<.69?[31,68,124]:r<1?[249,247,239]:[151,73,28]
    if(Math.hypot(Math.abs(x)-.395,y-.112)<.019)color=[255,255,255]
    pixels.set(color,3*(j*w+i))
  }
  const n=192,m=144
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
    const x=i/n*2-1,y=.75-j/m*1.5,r=radio(x,y),k=j*(n+1)+i
    const centro=.17-.13*r*r
    const z=aro&&r>.69&&r<1?.188:r<1?centro:0
    pos.push(x,y,z);uv.push(i/n,j/m)
    if(i&&j)tri.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  const base=pos.length/3,frente=[0,n,m*(n+1)+n,m*(n+1)]
  for(const a of frente){pos.push(pos[a*3],pos[a*3+1],-.6);uv.push(0,0)}
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    tri.push(frente[i],frente[j],base+i,base+i,frente[j],base+j)
  }
  tri.push(base,base+1,base+2,base+2,base+3,base)
  return {pos,tri,uv,map:{w,h,pixels}}
}

test('Bloquea aros repetidos en una carcasa, sin depender de una ranura oral',()=>{
  const r=detectarOrganos(placa(true))
  assert.ok(r.nonFace)
  assert.ok(r.nonFaceEvidence.repeated)
  assert.equal(r.nonFaceEvidence.slot,false)
  assert.deepEqual([r.eyes,r.mouths,r.confidence],[[],[],0])
})

test('Un soporte recto con dos ojos redondos no basta para el veto mecánico',()=>{
  const r=detectarOrganos(placa(false))
  assert.equal(r.eyes.length,2)
  assert.equal(r.nonFace,undefined)
})

// Islas con albedo de vértice, un solo ojo oscuro y un eje oral alargado.
// Ningún punto de la cabeza se distingue del globo por el color.
function piezas(separar=false){
  const pos=[],tri=[],color=[],escala=1.38,traslado=[3,-1,1.7]
  function agregar(centro,radios,rgb){
    const n=20,m=12
    for(let i=0;i<=m;i++)for(let j=0;j<n;j++){
      const v=Math.PI*i/m,u=2*Math.PI*j/n,k=pos.length/3
      const d=[Math.sin(v)*Math.cos(u),Math.cos(v),Math.sin(v)*Math.sin(u)]
      pos.push(...d.map((x,h)=>traslado[h]+escala*(centro[h]+radios[h]*x)))
      color.push(...rgb.map(c=>(c/255)**2.2))
      const q=j===n-1?k-j:k+1
      if(i)tri.push(k-n,q-n,k,q-n,q,k)
    }
  }
  const oscuro=[44,39,58]
  agregar([0,0,0],[.47,.44,.49],oscuro)
  agregar([0,-.1,.59],[.245,.195,.51],[200,125,70])
  agregar([separar ? .67 : .395,.1,.24],[.055,.052,.054],oscuro)
  return {pos,tri,color,stride:3}
}

test('Mide una esfera lateral monocroma y un pico sin inventar otra órbita',()=>{
  const r=detectarOrganos(piezas())
  assert.equal(r.eyes.length,1)
  const e=r.eyes[0].evidence
  assert.equal(e.semantic,'sphere')
  assert.ok(e.lateral&&e.visibility>.32)
  assert.ok(Math.abs(e.globeCenter[0]-3-.395*1.38)<.003)
  assert.equal(r.mouths.length,1)
  assert.equal(r.mouths[0].kind,'beak')
  assert.equal(r.mouths[0].evidence.axis,'longitudinal')
  assert.equal(r.mouths[0].evidence.estimated,true)
  assert.ok(Math.abs(r.mouths[0].width-.49*1.38)<.01)
  assert.ok(r.issues.some(m=>m.includes('surco')))
})

test('Una esfera flotante no es un ojo y no borra el diagnóstico oral',()=>{
  const r=detectarOrganos(piezas(true))
  assert.equal(r.eyes.length,0)
  assert.equal(r.mouths.length,1)
  assert.equal(r.confidence,0)
})
