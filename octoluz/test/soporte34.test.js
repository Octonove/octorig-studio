// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {abrirGLB} from '../src/face-glb.js'
import {soporte34} from '../src/soporte34.js'

function muestra(nombre='RightHandThumb1',movil=true){
  const texto=JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:0}],bufferViews:[],accessors:[]})
  const n=Math.ceil(texto.length/4)*4,b=Buffer.alloc(n+28,32)
  b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8)
  b.writeUInt32LE(n,12);b.write('JSON',16);b.write(texto,20)
  b.writeUInt32LE(0,n+20);b.write('BIN\0',n+24)
  const io=abrirGLB(b),{doc:d,atributo:a}=io,identidad=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
  const f=(t,x)=>a(Float32Array.from(x),t)
  const atributos={
    POSITION:f('VEC3',[.02,0,0,.023,0,0,.02,.004,0,.02,0,0]),
    JOINTS_0:a(new Uint8Array([0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0]),'VEC4'),
    WEIGHTS_0:f('VEC4',[1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0])
  }
  d.meshes=[{primitives:[{attributes:atributos,indices:a(new Uint16Array([0,1,2]),'SCALAR')}]}]
  d.skins=[{joints:[0,1],inverseBindMatrices:f('MAT4',[...identidad,...identidad])}]
  d.nodes=[{name:'RightHand',children:[1],translation:[0,0,0]},{name:nombre,translation:[0,0,0]}]
  const input=f('SCALAR',[0,1/24]),angulo=movil?.38:0
  d.animations=[{samplers:[0,angulo].map(x=>({input,output:f('VEC4',[0,0,0,1,0,Math.sin(x),0,Math.cos(x)])})),
    channels:[0,1].map(node=>({target:{node,path:'rotation'},sampler:node}))}]
  return io.cerrar()
}
const report={perfil:'bipedo',rig:{height:1.75}}
test('Ignora una toma rechazada sin intentar acceder a la geometría',()=>{
 const b=Buffer.alloc(10)
 assert.equal(soporte34(b,{...report,falloCorporal:'rechazo'}),b)
 assert.throws(()=>soporte34(b,report),/GLB/)
})
test('Mantiene intactos cabeza, pie, extremo del dedo, lado opuesto y piel en reposo',()=>{
 for(const b of [muestra('Head'),muestra('LeftHand'),muestra('RightFoot'),muestra('RightHandThumb3'),muestra(undefined,false)]){
   const {doc}=abrirGLB(soporte34(b,report))
   assert.equal(doc.meshes[0].extras.soporte34.cambios,0)
 }
})
test('Corrige el salto de la palma sin abrir la costura, ni alterar el original ni las pistas',()=>{
 const a=muestra(),antes=Buffer.from(a),b=soporte34(a,report)
 const {doc,leer}=abrirGLB(b),m=doc.meshes[0],r=m.extras.soporte34
 assert.equal(r.estado,'corregido')
 assert.ok(r.antes>3.5&&r.despues<r.antes*.93)
 const {WEIGHTS_0,JOINTS_0}=m.primitives[0].attributes
 for(const x of [leer(WEIGHTS_0,'VEC4'),leer(JOINTS_0,'VEC4',[5121])])assert.deepEqual(x.slice(0,4),x.slice(12,16))
 assert.deepEqual(antes,a)
 assert.equal(soporte34(b,report),b)
 assert.deepEqual(doc.animations,abrirGLB(antes).doc.animations)
})
const origen=new URL('../../../../work/v33/',import.meta.url)
for(const idioma of ['base-es','base-en'])for(const i of [1,2,3,4]){
 const glb=new URL(idioma+'/assets/papel'+i+'.glb',origen),datos=new URL(idioma+'/datos/'+i+'.json',origen)
 if(!existsSync(glb)||!existsSync(datos))continue
 test('Reparto real con pesos normalizados y clips intactos · '+idioma+'/'+i,()=>{
   const base=readFileSync(glb),copia=Buffer.from(base),r=JSON.parse(readFileSync(datos)).report
   const salida=soporte34(base,r)
   assert.deepEqual(base,copia)
   const a=abrirGLB(base),b=abrirGLB(salida),m=b.doc.meshes[0],ctrl=m.extras.soporte34
   for(const k of ['skins','animations','nodes'])assert.deepEqual(a.doc[k],b.doc[k])
   const igual=id=>{
     const x=a.doc.accessors[id],leer=io=>io.leer(id,x.type,[x.componentType])
     assert.deepEqual(leer(a),leer(b))
   }
   for(const clip of a.doc.animations)for(const t of clip.samplers){igual(t.input);igual(t.output)}
   const p=m.primitives[0],t=p.attributes
   for(const id of [p.indices,t.POSITION,t.NORMAL,t.TEXCOORD_0])igual(id)
   const w=b.leer(t.WEIGHTS_0,'VEC4'),j=b.leer(t.JOINTS_0,'VEC4',[5121,5123])
   const wa=a.leer(t.WEIGHTS_0,'VEC4'),ja=a.leer(t.JOINTS_0,'VEC4',[5121,5123])
   let modificados=0
   for(let q=0;q<j.length;q+=4){
     assert.ok(Math.abs(w[q]+w[q+1]+w[q+2]+w[q+3]-1)<.00001)
     let cambio=false
     for(let k=q;k<q+4;k++)if(j[k]!==ja[k]||w[k]!==wa[k])cambio=true
     if(!cambio)continue
     modificados++
     for(let k=q;k<q+4;k++)for(const [id,peso]of [[ja[k],wa[k]],[j[k],w[k]]]){
       if(peso>0)assert.doesNotMatch(b.doc.nodes[b.doc.skins[0].joints[id]].name,/Head|Foot|Toe|Cannon/)
     }
   }
   assert.equal(modificados,ctrl.cambios)
   if(i===2||i===4){
     assert.ok(ctrl.antes>3.5&&ctrl.despues<3.5)
     const elegido=ctrl.opciones.find(c=>c.factor===ctrl.factor&&c.dirigida===ctrl.dirigida)
     assert.ok(elegido.perdidas<=ctrl.base.perdidas&&elegido.energia<ctrl.base.energia*.94)
     assert.ok(elegido.delta<r.rig.height*.009)
   }else assert.equal(ctrl.cambios,0)
 })
}
