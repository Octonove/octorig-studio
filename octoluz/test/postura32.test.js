// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {reconstruirPaso} from '../src/postura32.js'
function paso(h=1){
 const p=[],t=[],anillo=28
 for(const s of [-1,1]){
   const base=p.length/3
   for(let j=0;j<=18;j++)for(let i=0;i<anillo;i++){
     const a=2*Math.PI*i/anillo,y=.019*j+(s<0?.024:0)
     p.push(h*(.044+s*.017+.026*Math.cos(a)),y*h,h*(s*.132+.065*Math.sin(a)))
     const k=base+j*anillo+i
     if(j&&i)t.push(k,k-anillo,k-1,k-anillo-1,k-1,k-anillo)
   }
 }
 const tronco=p.length
 for(let j=0;j<20;j++)for(const x of [-.04,.04])for(const z of [-.046,.102])p.push(x*h,(.51+j*.005)*h,z*h)
 const n=p.map((_,k)=>Number(k%3===2))
 return {p,t,n,tronco}
}
test('Dos plantas a un mismo lado recuperan su reparto sin trasladar el tronco',()=>{
 for(const h of [.8,1.78,2.4]){
  const {p,t,n,tronco}=paso(h),original=p.slice()
  const a=reconstruirPaso(p,h,n,t)
  assert.ok(a?.ajustes.length===2)
  assert.deepEqual(p.slice(tronco),original.slice(tronco))
  const apoyos=[0,0]
  for(let k=0;k<p.length;k+=3){
    assert.ok(p[k+1]>=0&&Number.isFinite(p[k]+p[k+1]+p[k+2]))
    if(p[k+1]<h*.001)apoyos[+(p[k]>0)]++
    assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<1e-8)
  }
  assert.ok(apoyos.every(x=>x>=12))
  assert.ok(a.menor>.09&&a.mayor<3.2)
  const reposo=p.slice()
  assert.equal(reconstruirPaso(p,h,n,t),undefined)
  assert.deepEqual(p,reposo)
 }
})
test('Si las dos plantas están cosidas o falta el torso la geometría se conserva',()=>{
 for(const unido of [true,false]){
   let {p,n,t,tronco}=paso()
   if(unido)t.push(0,1,tronco/6)
   else {p.length=tronco;n.length=tronco}
   const copia=p.slice(),normales=n.slice()
   assert.equal(reconstruirPaso(p,1,n,t),undefined)
   assert.deepEqual(copia,p);assert.deepEqual(normales,n)
 }
})
