// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {pigmento} from '../src/sight-pigment.js'
test('una pupila descentrada mantiene el apoyo del fondo claro',()=>{
 const n=180,rgb=new Uint8Array(n*n*3).fill(119),v={rgb,cols:n,rows:n,px:n,z:new Float32Array(n*n),point:(x,y)=>[x/n,y/n,0]}
 for(let i=0;i<n*n;i++){
   const x=i%n,y=Math.floor(i/n)
   if(Math.hypot(x-80,y-70)<7)rgb.fill(42,3*i,3*i+3)
 }
 assert.equal(pigmento(v).length,0)
 for(let i=0;i<n*n;i++)if(i%n<80&&rgb[3*i]===119)rgb.fill(220,3*i,3*i+3)
 assert.equal(pigmento(v).length,1)
 v.z.fill(-Infinity)
 assert.equal(pigmento(v).length,0)
})
