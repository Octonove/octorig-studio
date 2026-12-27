// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {redoblar} from '../src/capas.js'
import {huella} from '../src/personaje.js'
import {sala} from '../src/sala.js'
import {integrar} from '../src/estudio.js'
import {taberna} from '../src/taberna.js'
import {validate,fresh} from '../src/scene.js'

function ejemplo(duplicar=false){
 const nombres=['Apertura1','Redondeo1','Parpadeo1','Sonrisa','Estirar','Lengua1','ArcoMandibula1']
 const canales=[{target:{node:0,path:'weights'},sampler:0}]
 if(duplicar)canales.push({target:{node:1,path:'weights'},sampler:0})
 const pista={input:0,output:1,interpolation:'LINEAR'}
 const tiempos=Float32Array.from({length:25},(_,i)=>i/24)
 const valores=Float32Array.from({length:25*nombres.length},(_,i)=>i%7===2?i/175:.25)
 const d={asset:{version:'2.0'},meshes:[{extras:{targetNames:nombres},weights:nombres.map(()=>0)}],nodes:[{mesh:0},{mesh:0}],
  animations:[{name:'base',channels:canales,samplers:[pista]},{name:'otro',channels:canales,samplers:[pista]}],
  accessors:[tiempos,valores].map((x,i)=>({bufferView:i,type:'SCALAR',count:x.length,componentType:5126})),
  bufferViews:[tiempos,valores].map((x,i)=>({buffer:0,byteOffset:i?tiempos.byteLength:0,byteLength:x.byteLength})),
  buffers:[{byteLength:tiempos.byteLength+valores.byteLength}]}
 const texto=Buffer.from(JSON.stringify(d)),n=(texto.length+3)&~3
 const b=Buffer.alloc(28+n+d.buffers[0].byteLength,32)
 b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.write('JSON',16)
 texto.copy(b,20);b.writeUInt32LE(d.buffers[0].byteLength,20+n);b.writeUInt32LE(0x004e4942,24+n)
 Buffer.from(tiempos.buffer).copy(b,28+n);Buffer.from(valores.buffer).copy(b,28+n+tiempos.byteLength)
 return b
}
const args={clip:'base',inicio:.25,marcas:{duration:.5,mouthCues:[{start:0,end:.25,value:'D'},{start:.25,end:.5,value:'F'}]}}
test('Nueva voz en un nodo sin nombre, con otro clip que comparte muestras',()=>{
 const b=ejemplo(),antes=huella(b),r=redoblar(b,args)
 assert.equal(antes,huella(b))
 const {doc,leer}=abrirGLB(r.bytes)
 assert.equal(doc.animations[1].samplers[0].output,1)
 const v=leer(doc.animations[0].samplers[0].output,'SCALAR')
 assert.ok(v[8*7]>.4&&v[15*7+1]>.6)
 assert.equal(v[0],0);assert.equal(v.at(-7),0)
 assert.deepEqual(r.informe.protegidos,['Parpadeo1','Sonrisa'])
})
test('Separación de actores que compartían el mismo muestreador',()=>{
 const b=ejemplo(true)
 assert.throws(()=>redoblar(b,args),/pista facial/)
 const {doc}=abrirGLB(redoblar(b,{...args,nodo:1}).bytes)
 assert.deepEqual(doc.animations[0].channels.map(c=>c.sampler),[0,1])
})
test('Rechaza desbordamiento de la voz, marcas solapadas y tomas sin habla',()=>{
 const b=ejemplo()
 assert.throws(()=>redoblar(b,{...args,inicio:.8}),/no cabe/)
 const solape=structuredClone(args);solape.marcas.mouthCues[0].end=.31
 assert.throws(()=>redoblar(b,solape))
 assert.throws(()=>redoblar(b,{...args,marcas:{duration:.5,mouthCues:[{start:0,end:.5,value:'X'}]}}),/habla/)
})
test('MCP integrado ofrece servicios independientes sin colisión de nombres',()=>{
 const nombres=[]
 integrar(k=>nombres.push(k),()=>{})
 const nuevas=['octorig_explorar_escena','octorig_parkour','octorig_trazar_circuito','octorig_correr_circuito']
 assert.equal(new Set(nombres).size,nombres.length)
 assert.equal(new Set(nombres.filter(n=>!nuevas.includes(n))).size,9)
 for(const nombre of nuevas)assert.equal(nombres.filter(n=>n===nombre).length,1)
 assert.ok(nombres.includes('octorig_escena')&&nombres.includes('octorig_redoblar'))
})
test('Decorado estable y escena vacía permitida',()=>{
 assert.equal(huella(taberna()),huella(taberna()))
 const estudio=fresh('empty')
 assert.deepEqual(estudio.objects.map(x=>x.type),['sun','sun','sun'])
 assert.equal(validate({...estudio,objects:[]}).objects.length,0)
})
test('La sala rechaza audio ajeno al contrato PCM',()=>{
 assert.throws(()=>sala(Buffer.alloc(44),{fps:24,frames:40,habla:12,apoyos:[]},1),/audio/)
})
