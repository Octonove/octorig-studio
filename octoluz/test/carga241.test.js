// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {acoplar} from '../src/body-coupled.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('El ajuste de transferencia usa el borde inicial sin modificar la suela',()=>{
  const n=19,x=new Float64Array(n)
  const suelo=[[-.05,-.08],[-.05,.08],[.05,.08],[.05,-.08]].map(([x,z])=>new Vector3(x,0,z))
  const original=suelo.map(p=>p.clone())
  x[1]=.004
  x[n-2]=-.003
  const ajuste=acoplar({n,D:1,escala:1,fps:24,transferencia:true,soportes:Array(n).fill(suelo),
    mover:(i,j,dt)=>{x[i]+=.006*dt},
    leer:i=>({p:[new Vector3(x[i],1,0)],modelos:[[1]],quieto:false})})
  assert.ok(ajuste.final.max<.001)
  assert.ok(ajuste.final.coste<ajuste.historial[0].coste)
  assert.deepEqual(suelo,original)
  assert.ok(x.every(Number.isFinite))
})

const ruta=n=>new URL('../../../../work/'+n,import.meta.url)
for(const id of [1,2]){
  const glb=ruta('ciego24/'+id+'.glb'),referencia=ruta('ciego24/articulaciones.json')
  const entrada=ruta('v24/pase/datos/'+id+'.json')
  test('Centros y transferencia en el control revelado 24/'+id,
    {skip:![glb,referencia,entrada].every(existsSync)},async()=>{
      const marcas=JSON.parse(readFileSync(referencia))[id-1].centros
      const {report:r,cues,opciones}=JSON.parse(readFileSync(entrada))
      const rig=await rigBody(readFileSync(glb),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
      const {origin,scale}=rig.report.transform
      for(const [name,v] of Object.entries(marcas)){
        const centro=rig.report.joints.find(z=>z.name===name)
        const d=centro.position.map((x,k)=>x-(v[k]-origin[k])*scale)
        assert.ok(Math.hypot(d[0],d[1])/rig.report.height<=.04,name)
      }
      const {report:m}=interpretarCuerpo(rig.bytes,{...r.tiempo,energia:cues.energy,dinamico:true,...opciones,
        referencia:seleccionarReferencia(ciclos,opciones)})
      assert.ok(m.fisica.viable)
      assert.ok(m.medicion.zmp.marcha.max<=.03)
      assert.ok(m.medicion.zmp.voz.max<=.01)
      if(opciones.accion==='llevar')assert.ok(m.interaccion.pinza.resumen.viable)
    })
}
