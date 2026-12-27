// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {invertirPresion} from '../src/body-locomotion.js'
import {distribuir,medirFuerzas} from '../src/body-forces.js'
import {contactoCaras,vigilarMuslos} from '../src/body-thighs.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,medirActuacion} from '../src/motion.js'
import {makeWriter,unpack} from '../src/motion-glb.js'

test('Inversión con altura variable y velocidad nula en ambos extremos',()=>{
  const p=[-.2,-.12,.1,.3,.49,.5],h=[.8,.75,.73,.77,.81,.82]
  for(const fps of [12,24,60,120]){
    const x=invertirPresion(p,h,fps)
    for(let i=0;i<x.length;i++){
      const a=((x[i-1]??x[i])+(x[i+1]??x[i])-2*x[i])*fps**2
      assert.ok(Math.abs(x[i]-h[i]*a/9.81-p[i])<1e-10)
    }
  }
  assert.throws(()=>invertirPresion(p,h.slice(1),24))
  assert.throws(()=>invertirPresion(p,h.map(()=>-1),24))
})

const soporte=[[-1,-1,0],[-1,1,0],[1,-1,1],[1,1,1]].map(([x,z,pata])=>({x,z,pata}))
test('La presión se reparte en la huella y se rechaza fuera, sin recortar',()=>{
  assert.deepEqual(distribuir(soporte,{x:0,z:0},2),[.5,.5])
  assert.deepEqual(distribuir(soporte,{x:.5,z:.1},2),[.25,.75])
  assert.deepEqual(distribuir(soporte,{x:1,z:0},2),[0,1])
  assert.equal(distribuir(soporte,{x:-1.001,z:0},2),null)
  assert.equal(distribuir(soporte.slice(0,2),{x:-1,z:0},2),null)
})

test('Fuerzas por unidad de masa, falta de compresión y aceleración horizontal imposible',()=>{
  const medir=p=>medirFuerzas(p.map(([x,y])=>({c:new Vector3(x,y,0),soporte})),24,['A','B'])
  const quieto=medir([[0,1],[0,1],[0,1]])
  assert.deepEqual(quieto.muestras[0].reaccion,[0,9.81,0])
  assert.deepEqual(quieto.muestras[0].normalPorPata,[4.905,4.905])
  const vuelo=medir([[0,1],[0,1.02],[0,1]])
  assert.equal(vuelo.resumen.sinCompresion,1)
  assert.equal(vuelo.muestras[0].normalPorPata,null)
  const golpe=medir([[0,1],[.08,1],[0,1]])
  assert.ok(golpe.muestras[0].presion[0]>1)
  assert.equal(golpe.resumen.sinReparto,1)
  assert.equal(golpe.muestras[0].normalPorPata,null)
})

const tri=coords=>coords.map(p=>new Vector3(...p))
const cara=tri([[0,0,0],[1,0,0],[0,1,0]])
const corte=tri([[.1,.1,-1],[.2,.1,1],[.1,.2,1]])
test('Caras cruzadas, coplanarias sin contacto, tangencia y degeneración',()=>{
  assert.equal(contactoCaras(cara,corte),true)
  assert.equal(contactoCaras(cara,tri([[.6,.6,0],[1,.6,0],[.6,1,0]])),false)
  assert.equal(contactoCaras(cara,tri([[1,0,0],[2,0,0],[1,1,0]])),true)
  assert.equal(contactoCaras(cara,tri([[0,0,0],[1,0,0],[2,0,0]])),null)
})

test('El detector de muslos lee la superficie deformada en cada fotograma',()=>{
  const datos=[[0,1,2,3,4,5],[],[]],pts=[...cara,...corte]
  for(let i=0;i<6;i++){
    datos[1].push(0,+(i>=3),0,0)
    datos[2].push(.1,.9,0,0)
  }
  const doc={meshes:[{primitives:[{indices:0,attributes:{JOINTS_0:1,WEIGHTS_0:2}}]}],
    skins:[{joints:[0,1]}],nodes:[{name:'LeftUpLeg'},{name:'RightUpLeg'}]}
  let desplazamiento=-2
  const sensor=vigilarMuslos({doc,leer:k=>datos[k],vertice:(i,p)=>{
    p.copy(pts[i]);if(i>=3)p.x+=desplazamiento
  }})
  sensor.paso(0)
  assert.equal(sensor.informe.pruebas,0)
  desplazamiento=0
  sensor.paso(1)
  assert.deepEqual(sensor.informe.primero,{frame:1,caras:[0,1]})
  assert.equal(sensor.informe.frames,1)
  assert.equal(sensor.informe.muestras,2)
})

// El ensayo anterior sólo se incorpora si ya está disponible en local.
const modelo=new URL('../../../../work/ciego18/2.glb',import.meta.url)
const datos=new URL('../../../Prueba-0.18.0/datos/2.json',import.meta.url)
test('Andén 18 en A, parada sin deriva y lectura independiente de la animación',
  {skip:!existsSync(modelo)||!existsSync(datos)},async()=>{
    const {report:r,cues}=JSON.parse(readFileSync(datos))
    const {bytes}=await rigBody(readFileSync(modelo),{height:r.rig.height,up:'+Y',front:'+Z',tejidos:true})
    const t=r.tiempo
    const clip=interpretarCuerpo(bytes,{...t,dinamico:true,energia:cues.energy,animo:r.animo,obstaculos:r.movimiento.colisiones.obstaculos})
    const m=clip.report.medicion,a=clip.report.raiz.map(p=>p[2])
    assert.equal(new Set(a.slice(t.inicioVoz,t.finVoz)).size,1)
    assert.ok(a[t.inicioVoz]-a[0]>.15&&a.at(-1)-a[t.finVoz]>.15)
    assert.ok(m.deslizamientoMax<.005&&m.alturaSuelaMax<.005&&m.penetracionSuelo<.005)
    assert.equal(m.muslos.muestras,t.frames)
    assert.ok(m.muslos.caras.every(n=>n>1000))
    assert.equal(m.muslos.frames,0)
    assert.equal(m.envolventes.propio.frames,0)
    assert.equal(m.zmp.sinApoyo,0)
    assert.ok(m.zmp.marcha.max<=.03&&m.zmp.voz.max<=.01)
    assert.equal(m.fuerzas.resumen.sinReparto,0)
    for(const f of m.fuerzas.muestras){
      assert.ok(f.normalPorPata.every(x=>x>=0))
      assert.ok(Math.abs(f.normalPorPata.reduce((a,b)=>a+b)-f.reaccion[1])<1e-8)
    }
    const {doc,bin}=unpack(clip.bytes)
    const out=doc.accessors[doc.animations[0].samplers[0].output]
    const idx=doc.bufferViews[out.bufferView].byteOffset+(out.byteOffset??0)+3*4*(t.inicioVoz+8)
    bin.writeFloatLE(bin.readFloatLE(idx)+.08,idx)
    const alterado=medirActuacion(makeWriter({doc,bin}).finish(),clip.report)
    assert.ok(alterado.fuerzas.resumen.sinReparto>0)
    assert.ok(alterado.zmp.voz.max>.01)
    assert.ok(alterado.deslizamientoMax>.07)
  })
