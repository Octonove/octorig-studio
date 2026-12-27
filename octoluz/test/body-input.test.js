// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4} from 'three'
import {original,pixel} from './humanoide.mjs'
import {rigBody} from '../src/body.js'
import {animateBody} from '../src/motion.js'
import {abrirGLB} from '../src/face-glb.js'
import {png,texture} from '../src/face-view.js'
import {vistaIA} from '../src/vista-ia.js'

test('T con Z arriba, piezas sin normales, índices ni UV y seis acciones',async()=>{
  const source=original(),unchanged=Buffer.from(source)
  const {bytes,report}=await rigBody(source,{height:1.75})
  assert.deepEqual(source,unchanged)
  assert.equal(report.transform.sourceUp,'+Z')
  assert.equal(report.transform.sourceFront,'-Y')
  assert.equal(report.pose,'T')
  assert.equal(report.hands,'rigid')
  assert.equal(report.weights.passive.length,30)
  assert.ok(report.weights.passive.every(name=>report.weights.influence[name]===0))
  assert.deepEqual(report.weights.unused,[])
  assert.ok(report.weights.maxWeightError<1e-6)
  assert.equal(report.input.generatedNormals,10)
  assert.equal(report.input.generatedIndices,10)
  assert.equal(report.input.generatedUV,10)
  const {doc,leer}=abrirGLB(bytes),[{attributes:a,indices}]=doc.meshes[0].primitives
  assert.equal(doc.meshes.length,1)
  assert.equal(doc.meshes[0].primitives.length,1)
  assert.equal(doc.nodes.length,53)
  assert.ok(Math.abs(doc.accessors[a.POSITION].max[1]-1.75)<1e-6)
  const tri=leer(indices,'SCALAR',[5125]),nor=leer(a.NORMAL,'VEC3'),uv=leer(a.TEXCOORD_0,'VEC2')
  assert.equal(tri.length,report.vertices)
  assert.ok(tri.every((index,i)=>index===i))
  assert.ok(uv.every(x=>x>=-1e-6&&x<=1.000001))
  for(let i=0;i<nor.length;i+=3)assert.ok(Math.abs(Math.hypot(nor[i],nor[i+1],nor[i+2])-1)<1e-6)
  const {report:actions}=animateBody(bytes)
  assert.equal(actions.clips.length,6)
  assert.ok(actions.clips.every(c=>c.maxFootError<1e-5&&Number.isFinite(c.maxAngle)))
})

test('Color y UV enteros entrelazados, ejes explícitos y conservación de la textura',async()=>{
  const source=original({uv:true,indexed:true})
  const {bytes,report}=await rigBody(source,{up:'+Z',front:'-Y'})
  const {doc,leer}=abrirGLB(bytes)
  const p=doc.meshes[0].primitives[0],uv=leer(p.attributes.TEXCOORD_0,'VEC2'),color=leer(p.attributes.COLOR_0,'VEC4')
  assert.equal(report.input.generatedUV,0)
  assert.equal(report.input.generatedIndices,0)
  assert.ok(leer(p.indices,'SCALAR',[5125]).every((v,i)=>v===i))
  assert.equal(report.input.meshes,2)
  assert.deepEqual(Array.from(uv.slice(0,4)),[0,Math.fround(32768/65535),1,Math.fround(32768/65535)])
  assert.deepEqual(Array.from(color.slice(0,4)),[1,0,Math.fround(128/255),1])
  assert.equal(doc.materials[p.material].pbrMetallicRoughness.baseColorTexture.index,0)
  const view=doc.bufferViews[doc.images[0].bufferView],offset=bytes.readUInt32LE(12)+28+view.byteOffset
  assert.deepEqual(bytes.subarray(offset,offset+view.byteLength),pixel)
})

test('Un tocado ancho no invierte al actor ni desplaza los hombros hacia las sienes',async()=>{
  const source=original({tocado:true,edit:g=>{g.nodes[0].rotation=[-Math.SQRT1_2,0,0,Math.SQRT1_2]}})
  const {report}=await rigBody(source,{height:1})
  assert.equal(report.transform.sourceUp,'-Z')
  assert.equal(report.transform.sourceFront,'+Y')
  assert.equal(report.pose,'T')
  for(const name of ['LeftArm','RightArm','LeftHand','RightHand']){
    const bone=report.joints.find(j=>j.name===name)
    assert.ok(Math.abs(bone.position[1]-.715)<.065)
  }
})

test('Rechaza ejes ambiguos y conversiones que perderían datos',async()=>{
  await assert.rejects(rigBody(original(),{up:'+Z',front:'-Z'}),/coincidir/)
  await assert.rejects(rigBody(original(),{up:'norte'}),/Eje inválido/)
  await assert.rejects(rigBody(original({edit:g=>{g.meshes[1].primitives[0].material=1}})),/material no válida/)
  await assert.rejects(rigBody(original({uv:true,edit:g=>{delete g.meshes[1].primitives[0].attributes.TEXCOORD_0}})),/falta TEXCOORD_0/)
  await assert.rejects(rigBody(original({edit:g=>{g.nodes[1].children=[0]}})),/Jerarquía/)
  await assert.rejects(rigBody(original({edit:g=>{g.nodes[1].scale=[-1,1,1]}})),/reflejada/)
  await assert.rejects(rigBody(original({edit:g=>{g.accessors[0].count+=10}})),/límites/)
})

// Color del material en el centro de cada pieza, leído en la textura del resultado.
function colores(bytes){
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0],uv=leer(p.attributes.TEXCOORD_0,'VEC2'),{w,h,pixels}=texture(bytes,doc,p)
  return {doc,uv,en:i=>[0,1,2].map(c=>pixels[(Math.min(h-1,Math.floor(uv[i*2+1]*h))*w+Math.min(w-1,Math.floor(uv[i*2]*w)))*3+c])}
}
const cerca=(a,b,t=6)=>assert.ok(a.every((x,i)=>Math.abs(x-b[i])<=t),a+' frente a '+b)

test('Varios materiales acaban en una sola textura con el color de cada pieza',async()=>{
  const verde=png(8,8,Buffer.alloc(192).map((_,i)=>[20,200,60][i%3]))
  const {bytes,report}=await rigBody(original({uv:true,edit:(g,buffer)=>{
    for(const m of g.meshes)for(const p of m.primitives)delete p.attributes.COLOR_0
    g.images.push({mimeType:'image/png',bufferView:buffer(verde)})
    g.textures.push({source:1})
    g.materials.push({pbrMetallicRoughness:{baseColorTexture:{index:1}}},{pbrMetallicRoughness:{baseColorFactor:[1,0,0,1],metallicFactor:0}},
      {pbrMetallicRoughness:{baseColorTexture:{index:1},baseColorFactor:[1,.5,1,1]}})
    const [cuerpo,cabeza]=g.meshes
    cuerpo.primitives[1].material=1
    cuerpo.primitives[2].material=2
    delete cuerpo.primitives[2].attributes.TEXCOORD_0
    cabeza.primitives[0].material=3
  }}),{up:'+Z',front:'-Y'})
  const {doc,en}=colores(bytes),n=report.vertices/10
  assert.equal(report.input.materials,4)
  assert.equal(doc.materials.length,1)
  assert.equal(doc.images.length,2,'color y superficie')
  assert.deepEqual(doc.extensionsUsed,undefined)
  cerca(en(n+5),[20,200,60])
  cerca(en(2*n+5),[255,0,0])
  // El factor del material se aplica en luz lineal, como lo muestra cualquier visor.
  cerca(en(9*n+5),[20,146,60])
})

test('Una tela repetida ocupa su celda sin cambiar el dibujo',async()=>{
  const franjas=png(8,8,Buffer.alloc(192).map((_,i)=>Math.floor(i/3)%8<4?250:5))
  const {bytes}=await rigBody(original({uv:true,edit:(g,buffer)=>{
    for(const m of g.meshes)for(const p of m.primitives)delete p.attributes.COLOR_0
    g.images.push({mimeType:'image/png',bufferView:buffer(franjas)})
    g.textures.push({source:1})
    g.materials.push({pbrMetallicRoughness:{baseColorTexture:{index:1}}})
    const p=g.meshes[0].primitives[0],a=g.accessors[p.attributes.POSITION],uv=Buffer.alloc(a.count*8)
    for(let i=0;i<a.count;i++){uv.writeFloatLE(i%2?2.75:-.75,i*8);uv.writeFloatLE(.5,i*8+4)}
    p.attributes.TEXCOORD_0=g.accessors.push({type:'VEC2',componentType:5126,count:a.count,bufferView:buffer(uv)})-1
    p.material=1
  }}),{up:'+Z',front:'-Y'})
  const {en}=colores(bytes)
  cerca(en(0),[250,250,250],12)
  cerca(en(1),[5,5,5],12)
})

test('Un personaje con esqueleto, animación y pose guardada da el cuerpo que muestra un visor',async()=>{
  // Cada hueso se modeló en una postura y se guardó en otra. Juntas devuelven el modelo quieto.
  const posturas=[[.7,.2],[-1.1,-.4],[2.3,.9]].map(([giro,x])=>new Matrix4().makeRotationZ(giro).setPosition(x,x/2,-x))
  const conPiel=edit=>original({edit:(g,buffer)=>{
    const mundo=new Matrix4().makeRotationX(Math.PI/2),cabeza=new Matrix4().makeTranslation(0,.88,0)
    posturas.forEach((m,i)=>g.nodes.push({name:'hueso'+i,matrix:(i===2?mundo.clone().multiply(cabeza):mundo.clone()).multiply(m).toArray()}))
    const inversas=Buffer.alloc(192)
    posturas.forEach((m,i)=>m.clone().invert().toArray().forEach((x,k)=>inversas.writeFloatLE(x,i*64+k*4)))
    g.skins=[{joints:[3,4,5],inverseBindMatrices:g.accessors.push({type:'MAT4',componentType:5126,count:3,bufferView:buffer(inversas)})-1}]
    for(const [m,mesh] of g.meshes.entries())for(const p of mesh.primitives){
      const n=g.accessors[p.attributes.POSITION].count,j=Buffer.alloc(n*4),w=Buffer.alloc(n*4)
      // Tronco repartido entre dos huesos, con pesos que no suman el máximo. La cabeza va con el tercero.
      for(let i=0;i<n;i++){j.set(m?[2,0,0,0]:[0,1,0,0],i*4);w.set(m?[255,0,0,0]:[90,60,0,0],i*4)}
      const add=(b,normalized)=>g.accessors.push({type:'VEC4',componentType:5121,count:n,normalized,bufferView:buffer(b)})-1
      Object.assign(p.attributes,{JOINTS_0:add(j,false),WEIGHTS_0:add(w,true)})
    }
    g.scenes[0].nodes=[1,2,3,4,5]
    g.nodes[1].skin=g.nodes[2].skin=0
    g.animations=[{channels:[],samplers:[]}]
    g.cameras=[{type:'perspective',perspective:{yfov:1,znear:.1}}]
    g.nodes.push({camera:0})
    g.scenes[0].nodes.push(6)
    edit?.(g)
  }})
  const quieto=await rigBody(original()),{bytes,report}=await rigBody(conPiel())
  const [a,b]=[quieto.bytes,bytes].map(b=>{const {doc,leer}=abrirGLB(b);return {doc,p:leer(doc.meshes[0].primitives[0].attributes.POSITION,'VEC3')}})
  assert.equal(report.input.skins,1)
  assert.ok(a.p.every((x,i)=>Math.abs(x-b.p[i])<1e-5))
  assert.equal(b.doc.skins.length,1,'solo queda el esqueleto nuevo')
  assert.equal(b.doc.animations?.length??0,0)
  assert.equal(b.doc.cameras,undefined)
  await assert.rejects(rigBody(conPiel(g=>{g.skins[0].joints=[3,4,77]})),/Esqueleto incompleto/)
  await assert.rejects(rigBody(conPiel(g=>{g.skins[0].joints=[3,4]})),/fuera del esqueleto/)
})

test('Ignora los datos que el cuerpo no usa y avisa si el archivo está comprimido',async()=>{
  const {report}=await rigBody(original({uv:true,edit:g=>{
    const p=g.meshes[0].primitives[0]
    Object.assign(p.attributes,{TANGENT:p.attributes.COLOR_0,COLOR_1:p.attributes.COLOR_0,TEXCOORD_1:p.attributes.TEXCOORD_0})
    p.targets=[{POSITION:p.attributes.POSITION}]
  }}),{up:'+Z',front:'-Y'})
  assert.deepEqual(report.input.omitted,['targets','TANGENT','COLOR_1','TEXCOORD_1'])
  await assert.rejects(rigBody(original({edit:g=>{g.meshes[0].primitives[0].extensions={KHR_draco_mesh_compression:{}}}})),/sin compresión/)
})

test('la vista para marcar la cara acepta varias mallas, datos entrelazados y una escena con escala',()=>{
  const {p,cuadro,foto}=vistaIA(original({uv:true,edit:g=>{g.nodes[0].rotation=[0,0,0,1];g.nodes[0].scale=[2,2,2]}}),false),centro=p.point(384,384)
  assert.ok(centro.every(Number.isFinite)&&centro[1]>1.6&&centro[2]>.1)
  assert.ok(Math.abs(cuadro.cx)<.01&&foto.length>1000)
})
