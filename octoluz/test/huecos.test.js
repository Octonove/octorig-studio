// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {revisarHuecos} from '../src/huecos.js'

// Dos paredes anidadas. La interior tiene las caras invertidas y el centro
// queda en aire. La prueba no depende del sentido de las normales.
function caja(abierta){
 const p=[],t=[]
 for(const escala of [1,.75]){
  const n=p.length/3
  for(const z of [-1,1])for(const y of [-1,1])for(const x of [-1,1])p.push(.2*x*escala,y*escala,.2*z*escala)
  const planos=[[0,1,3,2],[4,6,7,5],[0,2,6,4],[1,5,7,3],[0,4,5,1],[2,3,7,6]]
  if(abierta)planos.pop()
  for(const [a,b,c,d] of planos){
   const f=[a,b,c,a,c,d]
   if(n)f.reverse()
   t.push(...f.map(v=>v+n))
  }
 }
 const pos=Buffer.from(new Float32Array(p).buffer),ind=Buffer.from(new Uint16Array(t).buffer)
 const bin=Buffer.concat([pos,ind])
 const h=Buffer.from(JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
  bufferViews:[{buffer:0,byteLength:pos.length},{buffer:0,byteOffset:pos.length,byteLength:ind.length}],
  accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:p.length/3},{bufferView:1,type:'SCALAR',componentType:5123,count:t.length}],
  meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]}))
 const l=(h.length+3)&~3,b=Buffer.alloc(28+l+bin.length,32)
 b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(l,12);b.write('JSON',16)
 h.copy(b,20);b.writeUInt32LE(bin.length,20+l);b.writeUInt32LE(0x004e4942,24+l);bin.copy(b,28+l)
 return b
}
const rig={joints:[{name:'centro',position:[.014,.016,-.025]},{name:'fuera',position:[.22,.011,-.06]},
 {name:'superficie',position:[Math.fround(.2),.016,-.025]}],anatomia:{volumen:{fuera:['centro','fuera']}}}
test('Hueco cerrado de doble pared, control exterior y superficie de contacto',()=>{
 const b=caja(false),original=Buffer.from(b),antes=structuredClone(rig)
 const r=revisarHuecos(b,rig)
 assert.deepEqual(r.articulaciones.map(a=>a.estado),['alojada','exterior','limite'])
 assert.deepEqual(r.articulaciones[0].vecinos,[8,8])
 assert.ok(r.articulaciones[0].cruces.every(n=>n===2))
 assert.equal(r.segundaLectura.alojada,1)
 assert.equal(r.anatomiaCertificada,false)
 assert.equal(r.conservarAvisos,true)
 assert.deepEqual(rig,antes);assert.deepEqual(b,original)
})
test('Caja con dos paredes abiertas y una vía libre hacia arriba',()=>{
 const r=revisarHuecos(caja(true),rig)
 assert.equal(r.articulaciones[0].estado,'exterior')
 assert.deepEqual(r.articulaciones[0].vecinos,[0,0])
 assert.equal(r.articulaciones[0].cruces[3],0)
})
test('Rechazar articulaciones no finitas',()=>{
 assert.throws(()=>revisarHuecos(caja(false),{joints:[{name:'x',position:[0,NaN,0]}]}),/finitas/)
})
