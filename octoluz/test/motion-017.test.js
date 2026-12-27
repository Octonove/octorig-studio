// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {SphereGeometry} from 'three'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,medirActuacion} from '../src/motion.js'
import {makeWriter,unpack} from '../src/motion-glb.js'

// Ejemplo autónomo sin ficheros de producción, en A o T según el ángulo.
function maniqui(grados){
  const p=[]
  const a=grados*Math.PI/180
  function pieza(x,y,rx,ry,rz,giro=0,z=0){
    const g=new SphereGeometry(1,18,14).scale(rx,ry,rz).rotateZ(giro).translate(x,y,z).toNonIndexed()
    p.push(...g.getAttribute('position').array)
  }
  pieza(0,.61,.112,.19,.075)
  pieza(0,.886,.085,.114,.08)
  for(const s of [-1,1]){
    pieza(.081*s,.237,.048,.217,.048)
    pieza(.081*s,.03,.046,.03,.11,0,.03)
    pieza((.13+.145*Math.cos(a))*s,.73-.145*Math.sin(a),.177,.036,.035,-s*a)
    pieza((.13+.31*Math.cos(a))*s,.73-.31*Math.sin(a),.043,.038,.038)
  }
  const bin=Buffer.from(Float32Array.from(p).buffer)
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:bin.length}],
    accessors:[{componentType:5126,count:p.length/3,bufferView:0,type:'VEC3'}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}]}
  return makeWriter({doc,bin}).finish()
}
const plan={fps:24,frames:144,inicioVoz:48,finVoz:96}
test('Acción continua reproducible, apoyos y orientación del maniquí',async()=>{
  for(const grados of [0,30]){
    const rig=await rigBody(maniqui(grados),{height:1.78,up:'+Y',front:'+Z'})
    assert.equal(rig.report.pose,grados?'A':'T')
    const {bytes,report}=interpretarCuerpo(rig.bytes,plan)
    const {doc}=unpack(bytes)
    assert.deepEqual(doc.animations.map(c=>c.name),['actuacion'])
    const clip=doc.animations[0]
    assert.equal(clip.channels.length,53)
    for(const s of clip.samplers){
      assert.equal(doc.accessors[s.input].count,plan.frames)
      assert.equal(doc.accessors[s.output].count,plan.frames)
    }
    assert.ok(report.avance>1)
    assert.ok(report.raiz.every((p,f,a)=>!f||p[2]>=a[f-1][2]))
    assert.ok(report.raiz.slice(plan.inicioVoz,plan.finVoz).every(p=>p[2]===report.raiz[plan.inicioVoz][2]))
    assert.ok(report.deslizamientoMax<.0001)
    assert.ok(report.alturaSuelaMax<.0001)
    assert.ok(report.errorIKMax<1e-6)
    assert.ok(report.maxAngulo<35)
    assert.equal(report.apoyos.length,10)
    for(let i=0;i<plan.frames;i++){
      const n=report.apoyos.filter(v=>v.inicio<=i&&i<v.fin).length
      assert.ok(n>0)
      if(i>=48&&i<96)assert.equal(n,2)
    }
    assert.deepEqual(bytes,interpretarCuerpo(rig.bytes,plan).bytes)
    assert.deepEqual(report.medicion,medirActuacion(bytes,report))
  }
})
test('Mide cambios reales del archivo, ignora el canal facial y expone objetos ineludibles',async()=>{
  const rig=await rigBody(maniqui(0),{height:1.78,up:'+Y',front:'+Z'})
  const {bytes,report}=interpretarCuerpo(rig.bytes,plan)
  const {doc,bin}=unpack(bytes)
  const clip=doc.animations[0]
  clip.channels.push({target:{node:0,path:'weights'},sampler:0})
  doc.meshes[0].primitives.push({...doc.meshes[0].primitives[0]})
  assert.deepEqual(medirActuacion(makeWriter({doc,bin}).finish(),report),report.medicion)
  // Desplazar 20 mm la raíz en mitad de la pausa. El registro no se modifica.
  const a=doc.accessors[clip.samplers[0].output]
  const offset=doc.bufferViews[a.bufferView].byteOffset+3*4*60
  bin.writeFloatLE(bin.readFloatLE(offset)+.02,offset)
  const med=medirActuacion(makeWriter({doc,bin}).finish(),report)
  assert.ok(Math.abs(med.deslizamientoMax-.02)<1e-5)
  const obstaculos=[{id:'muro',min:[-.17,.48,.35],max:[.17,1.3,.5]}]
  const imposible=interpretarCuerpo(rig.bytes,{...plan,obstaculos})
  assert.ok(imposible.report.colisiones.despues.externo.frames>0)
  assert.ok(imposible.report.medicion.objetos.framesConVerticesDentro>0)
  assert.throws(()=>interpretarCuerpo(rig.bytes,{...plan,finVoz:110}),/margen/)
  assert.throws(()=>interpretarCuerpo(rig.bytes,{...plan,obstaculos:[{min:[0,0,0],max:[0,1,1]}]}),/obstáculo/)
  assert.throws(()=>interpretarCuerpo(bytes,plan),/clips previos/)
})

const archivos=new URL('../../../Cuerpo-0.16.0/',import.meta.url)
for(const [nombre,pose] of [['Duna','T'],['Faro','A']]){
  const original=new URL(nombre+'-base.glb',archivos)
  test('Regresión opcional con '+nombre+' y un poste lateral',{skip:!existsSync(original)},async()=>{
    const rig=await rigBody(readFileSync(original),{height:1.78})
    assert.equal(rig.report.pose,pose)
    assert.ok(rig.report.diagnosticoBrazos.every(a=>a.metodo==='eje'))
    const poste={id:'poste',min:[.49,.62,.22],max:[.57,1.10,.39]}
    const libre=interpretarCuerpo(rig.bytes,plan)
    const control=medirActuacion(libre.bytes,{...libre.report,colisiones:{obstaculos:[poste]}})
    const {report}=interpretarCuerpo(rig.bytes,{...plan,obstaculos:[poste]})
    assert.ok(control.objetos.framesConVerticesDentro>0)
    assert.ok(report.colisiones.antes.externo.frames>0)
    assert.equal(report.medicion.objetos.framesConVerticesDentro,0)
    assert.equal(report.medicion.envolventes.externo.frames,0)
    assert.equal(report.medicion.envolventes.propio.frames,0)
    assert.equal(report.medicion.equilibrio.voz.fuera,0)
    assert.ok(report.deslizamientoMax<.000001&&report.alturaSuelaMax<.000001)
  })
}
