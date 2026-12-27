// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {prendas} from '../src/body-clothing.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo} from '../src/motion.js'
import {abrirGLB} from '../src/face-glb.js'

// Superficie continua de prueba sin material, textura, voz ni modelo privado.
test('El centro de una prenda continua reparte el peso a ambos lados',()=>{
  const p=[],caras=[]
  const x=[-.15,-.06,-.008,0,.008,.06,.15]
  for(let j=0;j<=25;j++)for(let i=0;i<x.length;i++){
    const k=p.length/3
    p.push(x[i],.09+.018*j,.02)
    if(j&&i)caras.push(k-1,k,k-x.length,k-1,k-x.length,k-x.length-1)
  }
  const raw=Buffer.from(Uint32Array.from(caras).buffer)
  const nombres=['Hips','Spine','Spine1','LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot']
  const joints=nombres.map(name=>({name,position:[name.startsWith('Left')?.06:-.06,.3,0]}))
  const brazo={wristY:.54,wristX:.22}
  const r=prendas(p,1,{tri:{start:0,stride:4,count:caras.length},raw},{joints,regions:{Left:brazo,Right:brazo}})
  assert.ok(r.informe.dobladillo>0)
  const indices=new Uint8Array(p.length/3*4),weights=new Float32Array(indices.length)
  for(let i=0;i<weights.length;i+=4)weights[i]=1
  r.aplicar({indices,weights,metrics:{}})
  const k=4*(10*x.length+3)
  const total=lado=>Array.from(indices.slice(k,k+4)).reduce((s,id,i)=>s+(nombres[id].startsWith(lado)?weights[k+i]:0),0)
  assert.ok(Math.abs(total('Left')-.5)<1e-6&&Math.abs(total('Right')-.5)<1e-6)
})

for(const id of [1,2,5]){
  const modelo=new URL('../../../../work/ciego20/'+id+'.glb',import.meta.url)
  const datos=new URL('../../../../work/v20/pase/datos/'+id+'.json',import.meta.url)
  test('Regresión abierta de ropa en Andén 20 · '+id,{skip:!existsSync(modelo)||!existsSync(datos)},async()=>{
    const {report:r,cues}=JSON.parse(readFileSync(datos))
    const rig=await rigBody(readFileSync(modelo),{height:r.rig.height,up:'+Y',front:'+Z',tejidos:true})
    const ajuste=rig.report.weights.prendas
    assert.deepEqual(rig.report.weights.unused,[])
    const {doc,leer}=abrirGLB(rig.bytes),a=doc.meshes[0].primitives[0].attributes
    const p=leer(a.POSITION,'VEC3'),w=leer(a.WEIGHTS_0,'VEC4'),huesos=leer(a.JOINTS_0,'VEC4',[5121,5123])
    const nombre=doc.skins[0].joints.map(i=>doc.nodes[i].name)
    for(let i=0;i<p.length/3;i++){
      let total=0
      for(let j=i*4;j<i*4+4;j++){
        total+=w[j]
        if(id===2&&Math.abs(p[i*3])<.19&&p[i*3+1]<.81&&w[j]>0)
          assert.ok(!nombre[huesos[j]].includes('Hand'))
      }
      assert.ok(Math.abs(total-1)<1e-6)
    }
    if(id===1){assert.equal(ajuste,undefined);return}
    if(id===2)assert.deepEqual(ajuste.libres,['Left','Right'])
    if(id===5)assert.ok(ajuste.manosJuntas&&ajuste.dobladillo>0)
    const {report:m}=interpretarCuerpo(rig.bytes,{...r.tiempo,energia:cues.energy,dinamico:true,
      animo:r.animo,obstaculos:r.movimiento.colisiones.obstaculos})
    assert.equal(m.medicion.muslos.contactos,0)
    assert.equal(m.medicion.muslos.muestras,m.frames)
    assert.ok(m.medicion.continuo.tejido.muestrasMano>0)
    assert.equal(m.medicion.segmentos.resumen.sinReparto,0)
    assert.equal(m.medicion.fuerzas.resumen.sinReparto,0)
    assert.ok(m.avance>.3)
    if(id===2)assert.equal(m.medicion.envolventes.propio.frames,0)
    if(id===5)assert.equal(m.direccion.manosJuntas,true)
  })
}
