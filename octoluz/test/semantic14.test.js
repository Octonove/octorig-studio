// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {detectarOrganos} from '../src/face-organs.js'

// Parche continuo sin huesos ni islas. El giro se aplica a los vértices,
// de modo que el albedo conserva sus coordenadas en todas las vistas.
function parche(muestra,angulo=0){
  const n=192,w=512,pos=[],tri=[],uv=[],pixels=Buffer.alloc(3*w*w)
  const c=Math.cos(angulo*Math.PI/180),s=Math.sin(angulo*Math.PI/180)
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const [rgb]=muestra((i+.5)/w,(j+.5)/w)
    pixels.set(rgb,3*(j*w+i))
  }
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const x=i/n,y=j/n,k=i+j*(n+1),[,z=0]=muestra(x,y)
    pos.push(c*x+s*z,1-y,c*z-s*x)
    uv.push(x,y)
    if(i&&j)tri.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  return {pos,tri,uv,map:{w,h:w,pixels}}
}

const piel=[[175,195,161]],negro=[[19,12,24]]
test('Un ojo lateral conserva su centro XYZ y su diámetro tangencial sin inventar pareja',()=>{
  const g=parche((x,y)=>{
    const r=Math.hypot(x-.8,y-.42)/.081
    if(r>1)return piel
    return [r<.4?[7,12,22]:r<.86?[225,151,35]:[19,12,8],.05*(1-r*r)]
  },52)
  const {eyes,mouths}=detectarOrganos(g)
  assert.equal(eyes.length,1)
  const [o]=eyes
  assert.ok(o.evidence.lateral&&o.evidence.yaw>0)
  const t=52*Math.PI/180
  assert.ok(Math.hypot(o.center[0]-(.8*Math.cos(t)+.05*Math.sin(t)),o.center[1]-.58,
    o.center[2]-(.05*Math.cos(t)-.8*Math.sin(t)))<.009)
  assert.ok(o.width>.115&&o.width<.19)
  assert.equal(mouths.length,0)
})

test('Un cierre gráfico tiene trazo medido y se marca ya cubierto',()=>{
  const g=parche((x,y)=>{
    for(const u of [.355,.655]){
      const t=(x-u)/.053
      if(Math.abs(t)<1&&Math.abs(y-.34+.012*t*t)<.0038)return negro
    }
    return piel
  })
  const r=detectarOrganos(g)
  assert.equal(r.eyes.length,2)
  assert.ok(r.eyes.every(o=>o.covered&&o.evidence.semantic==='closed'&&Math.abs(o.center[1]-.66)<.012))
  assert.equal(r.mouths.length,0)
})

test('El reflejo interior distingue un ojo pintado de una mancha sin relieve',()=>{
  const g=parche((x,y)=>{
    if(Math.hypot(x-.32,y-.39)<.017)return [[250,251,253]]
    for(const u of [.34,.69]){
      if(Math.hypot((x-u)/.082,(y-.41)/.103)<1)return negro
    }
    return piel
  })
  const r=detectarOrganos(g)
  assert.equal(r.eyes.length,1)
  assert.equal(r.eyes[0].evidence.semantic,'drawn')
  assert.ok(Math.abs(r.eyes[0].center[0]-.34)<.005)
})

test('Tres gargantas a escalas distintas conservan el borde aunque no haya ojos vecinos',()=>{
  const regiones=[[.216,.36,.078],[.52,.68,.032],[.747,.371,.12]]
  const g=parche((x,y)=>{
    for(const [u,v,a] of regiones){
      const r=Math.hypot(x-u,y-v)/a
      if(r<1.3)return [r<1?[27,10,26]:[243,217,163],-a*.87*Math.max(0,1-r*r)]
    }
    return piel
  })
  const r=detectarOrganos(g)
  assert.equal(r.eyes.length,0)
  assert.equal(r.mouths.length,3)
  for(const [i,m] of r.mouths.entries()){
    const [x,y,a]=regiones[i]
    assert.equal(m.kind,'radial')
    assert.ok(Math.hypot(m.center[0]-x,m.center[1]-(1-y))<.006)
    assert.ok(Math.abs(m.radius-a)<.006)
    assert.ok(m.center[2]-m.evidence.throatZ>.45*a)
    assert.equal(m.evidence.sectors.length,24)
  }
  assert.equal(r.confidence,0)
})
