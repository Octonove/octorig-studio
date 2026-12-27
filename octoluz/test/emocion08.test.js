// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {dirigirEmocion,expresar,emociones} from '../src/emocion08.js'
const plan={fps:24,habla:278,fin:336,frames:348,estilo:'impulso'}
const voz={voz:{a:280,b:330,acentos:[290,320]}}
const poses=()=>Array.from({length:349},()=>({
 look:[0,0,0],torso:[0,0,0],root:[0,0,0],feet:[{},{}],
 hands:[0,1].map(()=>({target:[0,-.8,.1],curl:.5,lift:0,forward:0}))
}))
function pulso(f){
 const b=Buffer.alloc(44+2*58000)
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
 b.write('data',36);b.writeUInt32LE(b.length-44,40)
 for(let k=0;k<58000;k++){
  const t=278+Math.floor(k/1000)
  if(Math.abs(t-f)<2||Math.abs(t-320)<2)b.writeInt16LE(Math.round(18000*Math.sin(k*.03)),44+k*2)
 }
 return b
}
test('Energía del WAV y marcas dirigen el gesto conservando el reloj y los apoyos',()=>{
 const a=poses(),b=poses()
 a[289].hands[1].pesoApoyo=1
 const original=structuredClone(a)
 const uno=dirigirEmocion(a,plan,null,pulso(287),voz)
 const dos=dirigirEmocion(b,plan,null,pulso(293),voz)
 assert.ok(uno.picos[0]<dos.picos[0])
 assert.notDeepEqual(uno.serie,dos.serie)
 assert.equal(uno.emocion,'cansancio')
 assert.deepEqual(a.slice(0,267),original.slice(0,267))
 assert.deepEqual(a[289].hands[1],original[289].hands[1])
 for(const [j,m] of a.entries()){
  assert.deepEqual(m.root,original[j].root)
  assert.deepEqual(m.feet,original[j].feet)
 }
 assert.ok(uno.serie.every(x=>x.aire>0&&x.aire<1))
})
test('Una misma toma acepta intenciones alternativas y rechaza valores ajenos',()=>{
 const ensayos=emociones.map(emocion=>{
  const m=poses()
  dirigirEmocion(m,{...plan,emocion},null,null,voz)
  return JSON.stringify(m[290])
 })
 assert.equal(new Set(ensayos).size,3)
 assert.throws(()=>dirigirEmocion(poses(),{...plan,emocion:'ninguna'},null,null,voz),/Emoción/)
 assert.throws(()=>dirigirEmocion(poses(),plan,null,Buffer.alloc(3),voz),/WAV/)
})
function maqueta(){
 const nombres=['Apertura1','Ceja','MiradaI','MiradaD','Parpadeo','Respiracion','Duda']
 const t=Float32Array.from({length:349},(_,i)=>i/24)
 const v=Float32Array.from({length:349*nombres.length},(_,i)=>i%nombres.length===4?0:.18)
 const d={asset:{version:'2.0'},buffers:[{byteLength:t.byteLength+v.byteLength}],
  bufferViews:[{buffer:0,byteLength:t.byteLength},{buffer:0,byteOffset:t.byteLength,byteLength:v.byteLength}],
  accessors:[...[t,v].map((x,i)=>({bufferView:i,type:'SCALAR',count:x.length,componentType:5126})),
   ...[0,1,-1].map(x=>({type:'VEC3',count:1,componentType:5126,min:[Math.min(0,x),0,0],max:[Math.max(0,x),0,0]}))],
  nodes:[{mesh:0}],meshes:[{extras:{targetNames:nombres},primitives:[
   {targets:[2,3,2,2,3,3,2].map(POSITION=>({POSITION}))},
   {targets:[2,2,3,4,2,2,2].map(POSITION=>({POSITION}))}
  ]}],
  animations:[{name:'parkour',channels:[{target:{node:0,path:'weights'},sampler:0}],samplers:[{input:0,output:1}]}]}
 const json=JSON.stringify(d),n=(json.length+3)&~3
 const b=Buffer.alloc(n+28+t.byteLength+v.byteLength,32)
 b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12)
 b.write('JSON',16);b.write(json,20)
 b.writeUInt32LE(t.byteLength+v.byteLength,n+20);b.writeUInt32LE(0x004e4942,n+24)
 Buffer.from(t.buffer).copy(b,n+28);Buffer.from(v.buffer).copy(b,n+28+t.byteLength)
 return {b,v,nombres}
}
test('Interpreta la primitiva ocular real y protege boca, parpadeos y formas vacías',()=>{
 const {b,v,nombres}=maqueta(),copia=Buffer.from(b)
 const emocion=dirigirEmocion(poses(),plan,null,pulso(288),voz)
 const {bytes,informe}=expresar(b,{emocion},plan)
 assert.deepEqual(b,copia)
 assert.deepEqual(informe.sinMovimiento,['Duda'])
 assert.equal(informe.canales.MiradaI.signoX,1)
 assert.equal(informe.canales.MiradaD.signoX,-1)
 const io=abrirGLB(bytes),s=io.doc.animations[0].samplers[0],w=io.leer(s.output,'SCALAR')
 for(const [j,x] of v.entries()){
  if(j<267*nombres.length||[0,4,6].includes(j%nombres.length))assert.equal(w[j],x)
 }
 assert.ok(informe.canales.Ceja.diferencias>0)
 assert.ok(informe.canales.Respiracion.diferencias>0)
 assert.throws(()=>expresar(b,{emocion},{...plan,frames:342}),/duración/)
})
