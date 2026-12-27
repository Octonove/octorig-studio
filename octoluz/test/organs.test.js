// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {detectarOrganos} from '../src/face-organs.js'

// Superficie convexa regular sin nombres, huesos ni islas por órgano.
// La textura se pinta en coordenadas UV y el relieve en coordenadas locales.
function mascara(ojos,bocas,{escala=1,traslado=[0,0,0],radial=false,pico=false,monocromo=false}={}){
  const n=128,w=512,pos=[],tri=[],uv=[]
  const pixels=Buffer.alloc(w*w*3)
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/w,y=(j+.5)/w
    let color=[137,179,164]
    for(const [u,v,r] of ojos){
      const d=Math.hypot(x-u,y-v)/r
      if(d<1)color=[244,249,245]
      if(d<.74)color=[38,54,94]
      if(d<.5)color=[15,21,30]
      if(Math.hypot(x-u+r*.18,y-v+r*.18)<.115*r)color=[235,250,255]
    }
    for(const [u,v,a] of bocas){
      const d=Math.hypot((x-u)/a,(y-v)/(a*(radial?1:pico?.36:.155)))
      if(d<1.38&&radial)color=[242,215,164]
      if(d<1)color=pico?[236,129,68]:[40,14,32]
    }
    pixels.set(color,3*(j*w+i))
  }
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const x=i/n,y=j/n,k=j*(n+1)+i
    let z=.32-.23*((x-.5)**2+(y-.5)**2)
    if(pico)for(const [u,v,a] of bocas)z+=.84*a*Math.max(0,1-Math.hypot((x-u)/a,(y-v)/(.36*a)))
    pos.push(traslado[0]+x*escala,traslado[1]+(1-y)*escala,traslado[2]+z*escala)
    uv.push(x,y)
    if(i&&j)tri.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  return {pos,tri,uv,map:monocromo?null:{w,h:w,pixels}}
}

test('El detector acepta un ojo aislado y dos bocas separadas',()=>{
  const r=detectarOrganos(mascara([[.47,.34,.094]],[[.35,.59,.109],[.65,.6,.112]],{escala:2.4,traslado:[9,-3,8]}))
  assert.equal(r.eyes.length,1)
  assert.equal(r.mouths.length,2)
  assert.ok(r.confidence>=.48)
  assert.ok(Math.abs(r.eyes[0].center[0]-(9+2.4*.47))<.035)
  assert.ok(Math.abs(r.mouths[1].center[1]-(-3+2.4*.4))<.035)
  assert.ok(r.mouths.every(m=>m.kind==='lips'&&m.center.every(Number.isFinite)))
})

test('Cuatro ojos a distintas alturas y un único pico en relieve',()=>{
  const g=mascara([[.25,.36,.069],[.41,.26,.061],[.59,.23,.066],[.76,.36,.061]],[[.51,.49,.194]],{pico:true})
  const r=detectarOrganos(g)
  assert.equal(r.eyes.length,4)
  assert.equal(r.mouths.length,1)
  assert.equal(r.mouths[0].kind,'beak')
  assert.ok(r.confidence>=.48)
})

test('Una cavidad entre siete ojos no se cuenta como otra pupila',()=>{
  const ojos=Array.from({length:7},(_,i)=>[.5+.285*Math.cos(i*2*Math.PI/7),.5+.285*Math.sin(i*2*Math.PI/7),.061])
  const r=detectarOrganos(mascara(ojos,[[.5,.5,.092]],{radial:true}))
  assert.equal(r.eyes.length,7)
  assert.equal(r.mouths.length,1)
  assert.equal(r.mouths[0].kind,'radial')
  assert.ok(Math.abs(r.mouths[0].radius-.092)<.007)
})

test('Una lámina sin rasgos, una mancha aislada y ojos sin boca no reciben diálogo',()=>{
  const opciones=[mascara([],[],{monocromo:true}),mascara([],[[.5,.44,.12]]),mascara([[.4,.4,.08],[.6,.4,.08]],[])]
  for(const g of opciones){
    const r=detectarOrganos(g)
    assert.equal(r.mouths.length,0)
    assert.equal(r.confidence,0)
    assert.ok(r.issues.length)
  }
})
