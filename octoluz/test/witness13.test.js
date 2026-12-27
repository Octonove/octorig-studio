// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {inferirTestigo} from '../src/second-sight.js'
import {contrastar} from '../src/face-adaptive.js'
import {mapaMovimiento,medirDesvio,zonasTestigo} from '../src/vision-motion.js'
test('modelo del testigo reproducido en JS y PyTorch con la misma rampa',()=>{
 const tensor=Float32Array.from({length:112*112*3},(_,i)=>(i%173)/86-1)
 const pred=inferirTestigo(tensor)
 assert.equal(pred.length,28*28*5)
 for(const [x,y,val] of [[14,13,[-4.15368,-1.87605,-3.79669,1.05675,.23314]],[2,3,[-2.87498,-1.35618,-4.67851,1.09621,.49828]]]){
   val.forEach((v,k)=>assert.ok(Math.abs(pred[(y*28+x)*5+k]-v)<.00015))
 }
})
const punto=(x,y)=>({center:[x,y,0],width:.1,height:.08,confidence:.85,votes:5})
const t={eyes:[punto(0,.15)],mouths:[punto(-.13,-.1),punto(.13,-.1)],span:1}
test('se vetan dos ojos ficticios aunque el recuento parezca bilateral',()=>{
 const c=contrastar({eyes:[punto(-.1,.3),punto(.1,.3)],mouths:t.mouths},t)
 assert.equal(c.ok,false)
 assert.equal(c.descartes.length,2)
})
test('un único pico de visión no avala dos posiciones, y se conservan las dos bocas',()=>{
 const c=contrastar({...t,eyes:[punto(.01,.15),punto(-.01,.15)]},t)
 assert.equal(c.ok,true)
 assert.equal(c.mouths.length,2)
 assert.equal(c.eyes.length,1)
})
test('distingue el movimiento de un ojo del de la frente sin usar las zonas primarias',()=>{
 const w=256,h=144
 const zonas=zonasTestigo(t,{position:[0,0,1.8],fov:36},w,h)
 const mascara=mapaMovimiento(zonas,w,h)
 const base=Buffer.alloc(w*h*3)
 const mover=(u,v)=>{
   const p=Buffer.from(base)
   for(let j=v-2;j<=v+2;j++)for(let i=u-2;i<=u+2;i++)p.fill(200,3*(j*w+i),3*(j*w+i+1))
   return medirDesvio(base,p,mascara)
 }
 assert.equal(mover(128,53).fraccion,0)
 assert.equal(mover(128,20).fraccion,1)
 assert.equal(mover(128,20).pixeles,25)
})

