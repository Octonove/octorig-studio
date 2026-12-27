// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {liberar12} from '../src/liberar12.js'

const fases=[0,0,3,14,30,51,74,95,115,98,78,68,31,16,3,0,0]
const tramos=[{A:1,B:15,lado:'Left'}]
const eje=new Vector3(1,.03,-.05).normalize()
function datos(cambiarSigno=false){
 return ['Left','Right'].flatMap(lado=>['UpLeg','Leg','Foot'].map(hueso=>({
  nombre:lado+hueso,values:fases.flatMap((n,i)=>new Quaternion()
   .setFromAxisAngle(eje,n*Math.PI/180).toArray().map(x=>cambiarSigno&&i%2?-x:x))
 })))
}
const q=(p,f)=>new Quaternion().fromArray(p.values,4*f)
const energia=p=>fases.slice(1,-1).reduce((s,_,i)=>s+q(p,i+1).angleTo(q(p,i).slerp(q(p,i+2),.5))**2,0)

test('12 · preserva el pie de apoyo, incluso si se marca como libre por error',()=>{
 const giros=datos(),base=structuredClone(giros)
 const res=liberar12(giros,tramos,false,1,{apoyos:[{lado:'Left',inicio:6,fin:9}]})
 assert.deepEqual(giros.slice(3),base.slice(3))
 assert.equal(res.length,3)
 for(let i=0;i<3;i++){
  assert.equal(res[i].claves,10)
  for(const f of [0,1,6,7,8,15,16])assert.deepEqual(q(giros[i],f),q(base[i],f))
 }
})

test('12 · limita la aceleración sin perder la flexión del recobro',()=>{
 const giros=datos(),base=structuredClone(giros)
 const r=liberar12(giros,tramos)
 for(let i=0;i<3;i++){
  assert.ok(energia(giros[i])<energia(base[i]))
  assert.ok(r[i].maximo<=(i===2?10:8)+1e-8)
  const amplitud=Math.max(...fases.map((_,f)=>q(giros[i],f).angleTo(q(giros[i],0))))
  assert.ok(amplitud>105*Math.PI/180)
 }
})

test('12 · las dos representaciones de una rotación producen la misma postura',()=>{
 const a=datos(),b=datos(true)
 liberar12(a,tramos,true,1.3)
 liberar12(b,tramos,true,1.3)
 for(let j=0;j<a.length;j++)for(let f=0;f<fases.length;f++){
  assert.ok(q(a[j],f).angleTo(q(b[j],f))<1e-6)
  assert.ok(Math.abs(q(a[j],f).length()-1)<1e-8)
 }
})
test('12 · rechaza ventanas y filtros fuera del dominio',()=>{
 assert.throws(()=>liberar12(datos(),tramos,false,NaN))
 assert.throws(()=>liberar12(datos(),[{lado:'Left',A:3,B:99}]))
 assert.deepEqual(liberar12(datos(),[]),[])
})
