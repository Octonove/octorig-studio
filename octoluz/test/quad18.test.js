// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {SphereGeometry,BoxGeometry} from 'three'
import {abrirGLB} from '../src/face-glb.js'
import {makeWriter} from '../src/motion-glb.js'
import {esCuadrupedo,rigCuadrupedo,actuarCuadrupedo,medirCuadrupedo} from '../src/quad.js'
import {cruzarCaja} from '../src/quad-check.js'
import {interior} from '../src/quad-walk.js'

function figura({rara=false,bipedo=false,cola=true,compacta=false}={}){
  const pos=[],nor=[],uv=[],tri=[]
  function pieza(x,y,z,w,h,d,caja=false){
    const g=caja?new BoxGeometry(w,h,d):new SphereGeometry(.5,compacta?6:20,compacta?4:14).scale(w,h,d)
    g.translate(x,y,z)
    const base=pos.length/3
    for(const i of g.index.array)tri.push(i+base)
    pos.push(...g.getAttribute('position').array)
    nor.push(...g.getAttribute('normal').array)
    uv.push(...g.getAttribute('uv').array)
    g.dispose()
  }
  pieza(0,.54,0,.32,.4,.94)
  pieza(0,.7,.41,.26,.38,.27)
  pieza(0,.87,.56,.27,.25,.3)
  pieza(0,.839,.697,.16,.14,.19)
  for(const s of [-1,1])for(const t of bipedo?[1]:[-1,1]){
    const x=.101*s,z=.293*t+(rara ? .017*s : 0)
    pieza(x,.29,z,.084,.5,.097,true)
    pieza(x,.04,z+.013,.105,.08,.134,true)
  }
  if(cola)for(let i=0;i<5;i++)pieza(.017*i,.63-.02*i,-.435-.09*i,.072,.077,.14)
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{}]}],
    buffers:[{byteLength:4}],bufferViews:[],accessors:[]}
  const io=abrirGLB(makeWriter({doc,bin:Buffer.alloc(4)}).finish())
  const p=io.doc.meshes[0].primitives[0]
  p.attributes={POSITION:io.atributo(new Float32Array(pos),'VEC3',{target:34962,rango:true}),
    NORMAL:io.atributo(new Float32Array(nor),'VEC3',{target:34962}),
    TEXCOORD_0:io.atributo(new Float32Array(uv),'VEC2',{target:34962})}
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR',{target:34963})
  return io.cerrar()
}
const tiempo={fps:24,frames:148,inicioVoz:48,finVoz:100}
test('Cuatro patas mediante secciones, con y sin apéndice caudal, sin usar nombres del GLB',()=>{
  const dos=figura({bipedo:true})
  assert.equal(esCuadrupedo(dos),false)
  assert.throws(()=>rigCuadrupedo(dos),/apoyos|huellas/)
  assert.throws(()=>rigCuadrupedo(figura(),{front:'+X'}),/frente|miran/)
  for(const cola of [true,false]){
    const b=figura({rara:true,cola})
    assert.ok(esCuadrupedo(b))
    const {report:r,bytes}=rigCuadrupedo(b,{height:1.55})
    assert.equal(r.pose,'Q')
    assert.equal(r.patas.length,4)
    assert.equal(r.cola>=2,cola)
    assert.ok(r.joints.some(b=>b.name==='Head'))
    assert.ok(!r.joints.some(b=>b.position.some(x=>!Number.isFinite(x))))
    assert.ok(r.weights.sumaMax<1e-6)
    assert.ok(r.cabeza.centro[2]>r.joints.find(b=>b.name==='Chest').position[2])
    const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0]
    assert.equal(doc.skins[0].joints.length,r.bones)
    assert.equal(leer(p.attributes.POSITION,'VEC3').length,3*r.vertices)
    const w=leer(p.attributes.WEIGHTS_0,'VEC4'),ids=leer(p.attributes.JOINTS_0,'VEC4',[5121])
    for(let i=0;i<w.length;i++)assert.ok(ids[i]<r.bones&&w[i]>=0&&w[i]<=1)
  }
})
test('Cuatro patas y suelas medidas en GLB compacto, marcha, frenado y reanudación',()=>{
  const b=figura({compacta:true}),original=Buffer.from(b)
  const rig=rigCuadrupedo(b)
  assert.ok(rig.report.vertices<1000)
  assert.deepEqual(b,original)
  const {bytes,report:r}=actuarCuadrupedo(rig.bytes,tiempo)
  const m=medirCuadrupedo(bytes,r)
  assert.ok(r.avance>.28)
  assert.equal(r.apoyos.length,12)
  assert.equal(new Set(r.raiz.slice(48,100).map(p=>p[2])).size,1)
  assert.equal(m.sinSuela.length,0)
  assert.ok(m.deslizamientoMax<1e-5&&m.alturaSuelaMax<1e-5)
  assert.ok(m.penetracionSuelo<.001)
  assert.ok(m.errorAnclaMax<1e-5)
  assert.ok(m.muestras>=3*tiempo.frames)
  assert.equal(m.dinamico.voz.medidos,52)
  assert.equal(m.equilibrio.voz.fuera,0)
  const {doc}=abrirGLB(bytes)
  assert.deepEqual(doc.animations.map(a=>a.name),['actuacion'])
  assert.equal(doc.animations[0].channels.length,rig.report.bones+1)
  assert.throws(()=>actuarCuadrupedo(bytes,tiempo),/reposo/)
  assert.throws(()=>actuarCuadrupedo(rig.bytes,{...tiempo,energia:[.15]}),/Energía/)
})
test('La energía modula la actuación del cuello sin perder los apoyos',()=>{
  const {bytes}=rigCuadrupedo(figura())
  const voz=Array.from({length:tiempo.frames},(_,i)=>i>=48&&i<100 ? .82 : 0)
  const a=actuarCuadrupedo(bytes,{...tiempo,energia:voz}),b=actuarCuadrupedo(bytes,{...tiempo,energia:voz.map(()=>.08)})
  assert.notDeepEqual(a.bytes,b.bytes)
  assert.deepEqual(a.report.apoyos,b.report.apoyos)
  assert.deepEqual(a.bytes,actuarCuadrupedo(bytes,{...tiempo,energia:voz}).bytes)
  assert.ok(medirCuadrupedo(a.bytes,a.report).deslizamientoMax<1e-5)
})
test('Barrera subfotograma, tangencia y caja rígida atravesada por una marcha',()=>{
  const caja={id:'cruce',min:[-.26,.006,.56],max:[.26,.084,.57]}
  const tramo=cruzarCaja(0,.03,0,0,.03,1,caja)
  assert.deepEqual(tramo,[.56,.57])
  assert.equal(cruzarCaja(.26,.03,0,.26,.03,1,caja),null)
  const {bytes}=rigCuadrupedo(figura())
  const a=actuarCuadrupedo(bytes,{...tiempo,obstaculos:[caja]})
  const m=medirCuadrupedo(a.bytes,a.report)
  assert.ok(m.objetos.tramosConCruce>0)
  assert.equal(m.objetos.primerCruce.id,caja.id)
  assert.throws(()=>actuarCuadrupedo(bytes,{...tiempo,obstaculos:[{...caja,min:caja.max}]}),/min y max/)
})
test('Distancia al polígono de sustentación con apoyos repetidos y degenerados',()=>{
  const puntos=[[0,0],[1,0],[0,1],[0,0]].map(([x,z])=>({x,z}))
  assert.equal(interior(puntos,.1,.2).d,0)
  assert.ok(Math.abs(interior(puntos,1,1).d-Math.SQRT1_2)<1e-9)
  assert.equal(interior(puntos.slice(0,2),1,1),null)
})

test('0.20 · Salida curva, rampas y actuación por intención',()=>{
 const rig=rigCuadrupedo(figura())
 assert.ok(rig.report.weights.difundidos>0)
 const terreno={inicio:-.15,fin:1.04,altura:.045}
 const a=actuarCuadrupedo(rig.bytes,{...tiempo,giro:-12,terreno,animo:'alegre'})
 const b=actuarCuadrupedo(rig.bytes,{...tiempo,giro:12,terreno,animo:'sereno'})
 assert.notDeepEqual(a.report.apoyos,b.report.apoyos)
 assert.notEqual(a.report.direccion.accion,b.report.direccion.accion)
 const m=medirCuadrupedo(a.bytes,a.report)
 assert.ok(m.deslizamientoMax<.001&&m.alturaSuelaMax<.005)
 assert.equal(m.segmentos.muestras.length,tiempo.frames-2)
 assert.throws(()=>actuarCuadrupedo(rig.bytes,{...tiempo,giro:30}),/Giro/)
})


