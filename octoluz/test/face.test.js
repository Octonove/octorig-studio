import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {rigFace,orcFaceProfile,faceControls,voiceEnvelope} from '../src/face.js'
import {abrirGLB} from '../src/face-glb.js'
import {actuacion} from '../src/face-voice.js'

const cues={mouthCues:[{start:0,end:.3,value:'A'},{start:.3,end:.61,value:'D'},{start:.61,end:.83,value:'X'},{start:.83,end:1.04,value:'E'}],duration:1.042}
function prueba(){
  // Una cuadrícula elemental de piel que cruza la línea de labios.
  const xyz=[],uv=[],normales=[],indices=[],pesos=[],juntas=[]
  for(let j=0;j<2;j++)for(let i=0;i<9;i++){
    xyz.push((i-4)*.006,orcFaceProfile.mouth[1]+(j-.5)*.021,orcFaceProfile.mouth[2])
    uv.push(i/8,j)
    normales.push(0,0,1)
    juntas.push(0,0,0,0)
    pesos.push(1,0,0,0)
    if(i&&j)indices.push(i-1,i,i+9,i-1,i+9,i+8)
  }
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'Boca',skin:0,mesh:0},{name:'Head'}],
    skins:[{joints:[1]}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2,JOINTS_0:3,WEIGHTS_0:4},indices:5}]}],
    animations:[{name:'idle',channels:[{target:{node:1,path:'translation'},sampler:0}],samplers:[{input:6,output:7}]}],
    buffers:[],bufferViews:[],accessors:[]}
  const partes=[]
  let total=0
  for(const [datos,tipo,componente=5126] of [[xyz,'VEC3'],[normales,'VEC3'],[uv,'VEC2'],[juntas,'VEC4',5121],
    [pesos,'VEC4'],[indices,'SCALAR',5125],[[0,1],'SCALAR'],[[0,0,0,.1,0,0],'VEC3']]){
    const Clase={5121:Uint8Array,5125:Uint32Array,5126:Float32Array}[componente]
    const b=Buffer.from(new Clase(datos).buffer)
    doc.accessors.push({bufferView:partes.length,componentType:componente,count:datos.length/(Number(tipo.at(-1))||1),type:tipo})
    doc.bufferViews.push({buffer:0,byteLength:b.length,byteOffset:total})
    partes.push(b)
    total+=b.length
  }
  doc.buffers.push({byteLength:total})
  const str=JSON.stringify(doc),json=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4))
  const n=(...valores)=>Buffer.from(new Uint32Array(valores).buffer)
  return Buffer.concat([Buffer.from('glTF'),n(2,28+json.length+total,json.length),Buffer.from('JSON'),json,n(total),Buffer.from('BIN\0'),...partes])
}
test('Los límites de una forma completa no incorporan ceros inexistentes',()=>{
  const io=abrirGLB(prueba())
  const limites=(n,lista)=>{const a=io.doc.accessors[io.forma(n,lista)];return [a.min,a.max]}
  const datos=[[0,[1,-3,2]],[1,[2,-1,-1]]]
  assert.deepEqual(limites(2,datos),[[1,-3,-1],[2,-1,2]])
  assert.deepEqual(limites(3,datos),[[0,-3,-1],[2,0,2]])
  assert.deepEqual(limites(2,[]),[[0,0,0],[0,0,0]])
})
function revisar(original,bytes){
  const antes=abrirGLB(original),despues=abrirGLB(bytes)
  const {doc,leer}=despues
  assert.deepEqual(doc.animations.slice(0,-1),antes.doc.animations)
  const clip=doc.animations.at(-1)
  assert.equal(clip.name,'dialogo')
  const m=doc.meshes[0]
  assert.deepEqual(m.extras.targetNames,faceControls)
  assert.equal(m.primitives.length,2)
  assert(leer(m.primitives[1].attributes.COLOR_0,'VEC3').every(c=>c>=0&&c<=1))
  for(const p of m.primitives){
    assert.equal(p.targets.length,faceControls.length)
    const n=doc.accessors[p.attributes.POSITION].count
    assert(indicesValidos(leer(p.indices,'SCALAR',[5125]),n))
    for(const t of p.targets)assert.equal(doc.accessors[t.POSITION].count,n)
    const w=leer(p.attributes.WEIGHTS_0,'VEC4')
    for(let i=0;i<w.length;i+=4)assert(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<.001)
  }
  const p=antes.doc.meshes[0].primitives[0],nuevo=m.primitives[0]
  for(const k of Object.keys(p.attributes)){
    const a=antes.doc.accessors[p.attributes[k]]
    const src=antes.leer(p.attributes[k],a.type,[a.componentType])
    const dst=leer(nuevo.attributes[k],a.type,[a.componentType])
    assert.deepEqual(dst.subarray(0,src.length),src)
  }
  assert.equal(clip.channels.at(-1).target.path,'weights')
  const s=clip.samplers.at(-1),v=leer(s.output,'SCALAR')
  assert.equal(v.length,leer(s.input,'SCALAR').length*faceControls.length)
  assert(v.every(n=>n>=0&&n<=1))
}
function indicesValidos(indices,n){return indices.length%3===0&&indices.every(i=>i<n)}
test('La incisión duplica el borde, interpola atributos y conserva los originales',async()=>{
  const b=prueba()
  const {bytes,report}=await rigFace(b,{cues})
  revisar(b,bytes)
  assert(report.verticesLabios>=16)
  const {doc,leer}=abrirGLB(bytes)
  const p=doc.meshes[0].primitives[0]
  const pos=leer(p.attributes.POSITION,'VEC3')
  const a=doc.accessors[p.targets[0].POSITION]
  const bin=bytes.subarray(28+bytes.readUInt32LE(12))
  const vista=k=>doc.bufferViews[a.sparse[k].bufferView].byteOffset
  const indices=new Uint32Array(bin.buffer,bin.byteOffset+vista('indices'),a.sparse.count)
  const cambios=new Float32Array(bin.buffer,bin.byteOffset+vista('values'),a.sparse.count*3)
  const alturas=[]
  for(let i=0;i<indices.length;i++){
    const j=indices[i]*3
    if(Math.abs(pos[j])<1e-5&&Math.abs(pos[j+1]-orcFaceProfile.mouth[1])<1e-5)alturas.push(cambios[3*i+1])
  }
  assert(Math.max(...alturas)-Math.min(...alturas)>.015)
})
test('Cierres, vocales y parpadeos coinciden con el reloj de la frase',()=>{
  const {tiempos,valores}=actuacion(cues,30)
  const peso=(i,k)=>valores[i*faceControls.length+faceControls.indexOf(k)]
  assert.equal(tiempos.at(-1),Math.fround(cues.duration))
  assert.equal(peso(3,'Sellar'),1)
  assert.equal(peso(3,'Mandibula'),0)
  assert(peso(13,'Mandibula')>.7)
  assert(peso(22,'Parpadeo')>.8)
  assert(peso(28,'Redondear')>.5)
})
test('El análisis de PCM incorpora la amplitud de la grabación',()=>{
  const b=Buffer.alloc(44+16000)
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16)
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt16LE(16,34)
  b.write('data',36);b.writeUInt32LE(16000,40)
  for(let i=8044;i<b.length;i+=2)b.writeInt16LE(16000,i)
  const e=voiceEnvelope(b,30)
  assert.equal(e.length,30)
  assert.equal(e[3],0)
  assert(e[25]>.9)
  assert.throws(()=>voiceEnvelope(b.subarray(0,48)))
})
test('Se rechazan regiones fuera de la malla, cues solapadas y un segundo corte',async()=>{
  const b=prueba()
  await assert.rejects(rigFace(b,{cues,profile:{mouth:[1,1.3,1],eye:[2,1.41,1]}}),/triángulos/)
  await assert.rejects(rigFace(b,{cues:{mouthCues:[cues.mouthCues[0],cues.mouthCues[0]]}}),/superpuestas/)
  const {bytes}=await rigFace(b,{cues})
  await assert.rejects(rigFace(bytes,{cues}),/existe/)
})
if(process.env.OCTOLUZ_CARA_PRUEBA||process.env.OCTOLUZ_CARA_FINAL)test('El personaje completo conserva las seis acciones y todas las posiciones de origen',()=>{
  const dir=process.env.OCTOLUZ_CARA_PRUEBA
  const a=fs.readFileSync(process.env.OCTOLUZ_CARA_CUERPO||path.join(dir,'accion/final.glb'))
  const b=fs.readFileSync(process.env.OCTOLUZ_CARA_FINAL||path.join(dir,'cara/ensayo.glb'))
  revisar(a,b)
  assert.equal(abrirGLB(b).doc.animations.length,7)
})
