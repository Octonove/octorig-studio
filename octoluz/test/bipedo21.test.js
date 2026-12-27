// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {cicloHumano,escenificar} from '../src/bipedo-accion.js'
import {huella} from '../src/bipedo-contacto.js'
import {interpretarCuerpo,accionesBipedo} from '../src/motion.js'
import {rigBody} from '../src/body.js'
import ref from '../src/ciclos-cmu.json' with {type:'json'}

test('Transferencia cíclica de pelvis, pecho y codo, con validación de la captura',()=>{
  const base=ref['07_01']
  const q=cicloHumano(base)
  assert.deepEqual(q.muestra(1),base.curva[0])
  for(let i=0;i<32;i++)assert.deepEqual(q.muestra(1+i/16),base.curva[i])
  for(const x of [0,.5,1.25,2.875])assert.deepEqual(q.muestra(x),q.muestra(x+2))
  assert.throws(()=>cicloHumano({...base,curva:base.curva.slice(1)}),/Referencia/)
  const curva=structuredClone(base.curva)
  curva[5][0]=NaN
  assert.throws(()=>cicloHumano({...base,curva}),/Referencia/)
  assert.equal(cicloHumano(null),null)
})
test('Giro de suela alrededor del tobillo y no de la cámara',()=>{
  const p=new Vector3(3.2,.09,.75)
  const rig={limbs:[{leg:[null,null,{rest:p}]}]}
  const punto=p.clone().add(new Vector3(0,0,.2))
  assert.ok(huella(punto,rig,{yaw:90},0).distanceTo(new Vector3(3.4,.09,.75))<1e-10)
  assert.deepEqual(p.toArray(),[3.2,.09,.75])
})
test('Acción, giro e intensidad fuera del contrato se rechazan',()=>{
  assert.equal(accionesBipedo.length,9)
  for(const caso of [{accion:'inventada'},{accion:'caminar',intensidad:NaN},{accion:'llevar',giro:46}]){
    assert.throws(()=>escenificar({},{},caso),/Movimiento/)
  }
})
const actor=new URL('../../../../work/ciego20/1.glb',import.meta.url)
const datos=new URL('../../../../work/v20/pase/datos/1.json',import.meta.url)
const skip=!existsSync(actor)||!existsSync(datos)
let modelo
for(const accion of accionesBipedo){
  test('Actuación corporal sobre el caso de control de Andén 20 · '+accion,{skip},async()=>{
    modelo??=await rigBody(readFileSync(actor),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
    const {report:r,cues}=JSON.parse(readFileSync(datos))
    const {report:m}=interpretarCuerpo(modelo.bytes,{...r.tiempo,energia:cues.energy,animo:r.animo,
      accion,referencia:ref[accion==='correr'?'09_01':'07_01']})
    const {direccion:d,interaccion:a,medicion:q}=m
    assert.equal(d.accion,accion)
    assert.equal(m.raiz.length,r.tiempo.frames)
    assert.ok(m.avance>1)
    assert.ok(m.limites.every(a=>a.cumple))
    assert.ok(m.errorIKMax<1e-5&&q.deslizamientoMax<.005&&q.alturaSuelaMax<.005)
    if(accion==='llevar'){
      assert.ok(a.disponible&&a.alzada>.08&&a.picoEntreClaves<.09)
      assert.equal(a.mano.length,m.frames)
      assert.ok(a.mano[a.inicio][0]<-.125)
      assert.equal(a.fin,m.frames-1)
      assert.ok(m.maxAngulo<22&&q.envolventes.propio.frames===0)
      assert.equal(q.segmentos.resumen.sinReparto,0)
      assert.equal(q.fuerzas.resumen.sinReparto,0)
    }
    if(accion==='apoyar')assert.ok(a.disponible&&a.excursion<.003)
    if(accion==='girar'){
      assert.ok(m.raiz.at(-1)[0]-m.raiz[0][0]>.13)
      assert.ok(m.apoyos.some(v=>v.rumbo>30))
    }
    if(accion==='sentarse'){
      assert.ok(a.disponible&&a.superficie[1]>.35&&a.superficie[1]<.66)
      assert.ok(q.banco.segmentos.sinReparto<q.segmentos.resumen.sinReparto)
    }
    if(accion==='escaleras')assert.ok(m.raiz.at(-1)[1]-m.raiz[0][1]>.32&&d.escaleras.numero===6)
    if(accion==='agacharse')assert.ok(Math.min(...m.raiz.map(p=>p[1]))<m.raiz[0][1]-.08)
    if(accion==='correr'||accion==='saltar'){
      assert.ok(d.vuelo.length>3)
      if(accion==='correr')assert.ok(m.avance>2&&d.pasosPorTramo===6)
      for(const f of d.vuelo){
        assert.ok(!m.apoyos.some(a=>a.inicio<=f&&a.fin>f))
        const muestra=q.segmentos.muestras[f-1]
        assert.equal(muestra.normalPorPata,null)
        assert.ok(Math.hypot(...muestra.reaccion)<.002)
      }
    }
  })
}
