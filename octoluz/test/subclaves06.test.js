// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Quaternion,Vector3} from 'three'
import {makeWriter} from '../src/motion-glb.js'
import {abrirGLB} from '../src/face-glb.js'
import {resolverIntermedio,subclaves} from '../src/subclaves06.js'
import {prepararPielParkour} from '../src/auditar-parkour.js'

const V=(...v)=>new Vector3(...v),Q=()=>new Quaternion()
const hueso=(x,y,z)=>({p:V(x,y,z),w:Q(),padre:Q()})
const ancla={p:V(.23,-1.2,.27),w:Q().setFromAxisAngle(V(1,0,0),.43)}
test('El pliegue conserva su lado y la pose mundial solicitada',()=>{
 const [a,b,c]=[hueso(0,0,0),hueso(.02,-.8,.55),hueso(.04,-1.6,0)]
 const {locales:[muslo,rodilla,pie],errorM}=resolverIntermedio([a,b,c],ancla)
 assert.equal(errorM,0)
 const pantorrilla=muslo.clone().multiply(rodilla)
 const articulacion=b.p.clone().applyQuaternion(muslo)
 const extremo=c.p.clone().sub(b.p).applyQuaternion(pantorrilla).add(articulacion)
 assert.ok(extremo.distanceTo(ancla.p)<1e-8)
 assert.ok(pantorrilla.multiply(pie).angleTo(ancla.w)<1e-6)
 const eje=ancla.p.clone().normalize()
 assert.ok(articulacion.projectOnPlane(eje).dot(b.p)>0)
})
test('Si no alcanza la meta, la cadena conserva su longitud e informa del residuo',()=>{
 const {errorM,locales}=resolverIntermedio([hueso(0,0,0),hueso(0,-1,0),hueso(0,-2,0)],{p:V(0,-2.14,0),w:Q()})
 assert.ok(Math.abs(errorM-.14)<1e-12)
 assert.ok(locales.every(q=>Math.abs(q.length()-1)<1e-10))
})

function muestra(){
 const nodes=[{name:'Hips',children:[]}]
 for(const lado of ['Left','Right'])for(const nombres of [['Arm','ForeArm','Hand'],['UpLeg','Leg','Foot']]){
  let padre=0
  for(const [j,n] of nombres.entries()){
   const i=nodes.length
   nodes[padre].children.push(i)
   const z=j===1?.4:j===2?-.4:0
   nodes.push({name:lado+n,translation:[0,-.8,z],children:[]})
   padre=i
  }
 }
 const joints=nodes.map((_,i)=>i),doc={nodes,buffers:[{}],bufferViews:[],accessors:[],skins:[{joints}]}
 const pistas=joints.map(node=>({node,path:'rotation',values:[0,0,0,1,0,0,0,1,0,0,0,1]}))
 pistas.push({node:0,path:'translation',values:[0,0,0,.2,0,0,.2,0,0]})
 const w=makeWriter({doc,bin:Buffer.alloc(0)})
 w.clip('parkour',[0,1/24,2/24],pistas)
 const io=abrirGLB(w.finish()),at=(ar,tipo)=>io.atributo(new Float32Array(ar),tipo)
 io.doc.skins[0].inverseBindMatrices=at(joints.flatMap(()=>new Matrix4().toArray()),'MAT4')
 io.doc.nodes.push({mesh:0,skin:0})
 const attributes={
  POSITION:at([0,0,0,1,0,0,0,1,0],'VEC3'),
  WEIGHTS_0:at([1,0,0,0,1,0,0,0,1,0,0,0],'VEC4'),
  JOINTS_0:io.atributo(new Uint16Array(12),'VEC4')
 }
 io.doc.meshes=[{primitives:[{attributes,indices:io.atributo(new Uint16Array([0,1,2]),'SCALAR')}]}]
 return io.cerrar()
}
test('El muestreo mixto conserva originales, interpola a un cuarto y bloquea solo medias claves de apoyo',()=>{
 const b=muestra(),plan={fps:24,frames:2}
 const {bytes}=subclaves(b,{...plan,apoyos:[{lado:'Left',inicio:0,fin:2}],contactos:[]},plan)
 const resultado=abrirGLB(bytes),clip=resultado.doc.animations[0]
 const curva=k=>resultado.leer(clip.samplers[k].output,'VEC4')
 const valores=curva(4)
 assert.equal(valores.length,20)
 assert.deepEqual(valores.filter((_,k)=>k%8<4),new Float32Array([0,0,0,1,0,0,0,1,0,0,0,1]))
 assert.deepEqual(Array.from(valores.slice(12,16)),[0,0,0,1])
 assert.equal(curva(0).length,12)
 const piel=prepararPielParkour(bytes,2,24)
 const matriz=k=>new Matrix4().fromArray(piel.matrices,16*k)
 piel.clave(0,0,0)
 const p=V().setFromMatrixPosition(matriz(6))
 piel.clave(0,1,.5)
 assert.ok(p.distanceTo(V().setFromMatrixPosition(matriz(6)))<1e-6)
 piel.clave(0,1,.25)
 const esperado=Q().slerp(Q().fromArray(valores,4),.5)
 assert.ok(Q().setFromRotationMatrix(matriz(4)).angleTo(esperado)<1e-6)
 resultado.leer(clip.samplers[4].input,'SCALAR')[1]=.004
 assert.throws(()=>prepararPielParkour(resultado.cerrar(),2,24),/Desfase/)
})
