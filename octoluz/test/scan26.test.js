// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {asentarPaso,brazosVerticales,verticalEstrecha} from '../src/body-scan.js'
import {rigBody} from '../src/body.js'

const modelo=t=>({raw:Buffer.from(Uint32Array.from(t).buffer),tri:{count:t.length,start:0,stride:4,size:4}})
function muestra(){
  const p=[]
  for(const s of [-1,1]){
    const y=s===1 ? .044 : 0
    for(const dy of [0,.025])for(const x of [-.024,.024])for(let i=-5;i<=5;i++)
      p.push(s*.08+x,y+dy,s*.08+i*.015)
    for(const x of [-.019,.019])for(let i=0;i<8;i++)p.push(s*.08+x,y+.12+i*.014,s*.06)
    for(let i=0;i<18;i++)p.push(s*.11,.72+i*.004,0,s*.044,.92+i*.004,0)
  }
  return new Float32Array(p)
}
test('Dos apoyos desiguales · descenso y recentrado suaves, normales unitarias y torso intacto',()=>{
  const p=muestra(),antes=p.slice(),n=Float32Array.from(p,(_,i)=>+(i%3===2))
  assert.ok(verticalEstrecha(p,1))
  const r=asentarPaso(p,1,n,modelo([]))
  assert.equal(r.ajustes.length,2)
  for(const i of [0,p.length/2]){
    assert.ok(Math.abs(p[i+1])<1e-6&&Math.abs(p[i+2]+.075)<1e-6)
  }
  for(let i=0;i<p.length;i+=3){
    assert.ok(Math.abs(Math.hypot(...n.slice(i,i+3))-1)<1e-6)
    if(antes[i+1]>.37)assert.deepEqual(p.slice(i,i+3),antes.slice(i,i+3))
  }
  assert.equal(asentarPaso(p,1,n,modelo([])),undefined)
})
test('Evita separar una superficie que une los pies',()=>{
  const p=muestra(),antes=p.slice()
  assert.equal(asentarPaso(p,1,null,modelo([0,1,p.length/6])),undefined)
  assert.deepEqual(p,antes)
})
test('Redistribuye el peso del torso solo en brazos verticales separables',()=>{
  const p=[],t=[]
  for(let j=0;j<=15;j++){
    const i=p.length/3
    p.push(.11,.36+j*.02,0,.146,.36+j*.02,0)
    if(j)t.push(i-2,i-1,i,i-1,i,i+1)
  }
  p.push(0,.52,0)
  const fit={pose:'vertical',joints:['Spine','LeftArm','LeftForeArm','LeftHand'].map((name,i)=>({name,position:[.128,[.6,.8,.61,.48][i],0]}))}
  const v={indices:new Uint8Array(4*p.length/3),weights:Float32Array.from({length:4*p.length/3},(_,i)=>+(i%4===0))}
  assert.deepEqual(brazosVerticales(p,1,modelo([...t,0,1,32]),fit,v),[])
  assert.equal(brazosVerticales(p,1,modelo(t),fit,v).length,1)
  assert.equal(v.indices[0],3)
  assert.equal(v.indices[4*32],0)
  for(let i=0;i<v.weights.length;i+=4)assert.ok(Math.abs(v.weights.slice(i,i+4).reduce((a,b)=>a+b)-1)<1e-6)
})
const origen=new URL('../../../../work/ciego25/2.glb',import.meta.url)
test('Regresión abierta · paso sintético sobre una copia en memoria y control en reposo',{skip:!existsSync(origen)},async()=>{
  const bytes=readFileSync(origen),l=bytes.readUInt32LE(12),d=JSON.parse(bytes.toString('utf8',20,20+l))
  const p=d.accessors[d.meshes[0].primitives[0].attributes.POSITION],v=d.bufferViews[p.bufferView]
  const opciones={height:1.78,up:'+Y',front:'+Z',tejidos:true}
  const base=(await rigBody(bytes,opciones)).report
  assert.equal(base.transform.asentamiento,undefined)
  const h=p.max[1]-p.min[1]
  for(let i=0;i<p.count;i++){
    const k=28+l+(v.byteOffset||0)+(p.byteOffset||0)+i*(v.byteStride||12)
    const s=bytes.readFloatLE(k)>(p.max[0]+p.min[0])*.5?1:-1
    const y=bytes.readFloatLE(k+4),z=bytes.readFloatLE(k+8)
    const u=Math.max(0,Math.min(1,(.37-(y-p.min[1])/h)/.25)),f=u*u*(3-2*u)
    bytes.writeFloatLE(y+(s>0 ? .049*h*f : 0),k+4)
    bytes.writeFloatLE(z+s*.072*h*f,k+8)
  }
  const r=(await rigBody(bytes,opciones)).report
  assert.equal(r.transform.asentamiento?.ajustes.length,2)
  assert.equal(r.anatomia.valido,base.anatomia.valido)
  assert.equal(r.bones,base.bones)
})
