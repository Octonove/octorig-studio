// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {recuperarManos} from '../src/manos-radiales.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('Cinco tubos sin palma común se rechazan sin tocar la malla ni los pesos',()=>{
  const p=[],t=[]
  for(let dedo=0;dedo<5;dedo++){
    const origen=p.length/3
    for(let i=0;i<24;i++)for(let j=0;j<8;j++){
      const a=j*Math.PI/4
      p.push(.24+.004*Math.cos(a),.58-.004*i,.014*(dedo-2)+.004*Math.sin(a))
      if(i){
        const k=origen+8*i+j,l=origen+8*i+(j+1)%8
        t.push(k-8,l-8,l,l,k,k-8)
      }
    }
  }
  const modelo={tri:{start:0,stride:4,count:t.length},raw:Buffer.from(Uint32Array.from(t).buffer)}
  const fit={joints:['Left','Right'].flatMap((lado,i)=>['Hand','ForeArm'].map((n,k)=>({
    name:lado+n,position:[i?-.24:.24,k?.73:.58,0]})))}
  const datos={weights:new Float32Array(p.length/3*4),indices:new Uint8Array(p.length/3*4)}
  const copia=structuredClone({p,fit,datos})
  recuperarManos(p,1,modelo,fit,datos)
  assert.deepEqual({p,fit,datos},copia)
})

const archivo=n=>new URL('../../../../work/'+n,import.meta.url)
const glb=i=>archivo('ciego25/'+i+'.glb')
const crear=i=>rigBody(readFileSync(glb(i)),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
for(const i of [1,2]){
  test('Regresión abierta 25/'+i+' · falanges interiores y flexión independiente',{skip:!existsSync(glb(i))},async()=>{
    const {report:r}=await crear(i)
    assert.equal(r.anatomia.lados.length,2)
    assert.ok(r.weights.maxWeightError<1e-5)
    assert.equal(r.weights.passive.length,0)
    const v=r.anatomia.volumen
    assert.deepEqual([...v.fuera,...v.indeterminados].filter(n=>n.includes('Hand')),[])
    for(const lado of r.anatomia.lados){
      assert.ok(lado.articulados&&lado.controlDedos.completo)
      assert.equal(lado.dedos.length,5)
      assert.ok(lado.ramasRadiales?.vertices.length===5&&lado.ramasRadiales.cortes>=2)
      assert.equal(lado.controlDedos.ensayos.length,4)
      assert.ok(lado.controlDedos.ensayos.every(e=>e.localizada&&e.fuga===0))
      for(const d of lado.dedos)for(const k of [1,2,3])
        assert.ok(r.weights.influence[lado.lado+'Hand'+d+k]>.001)
    }
  })
}
for(const idioma of ['pase','ingles']){
  const voz=archivo('v25/'+idioma+'/datos/1.json')
  test('Regresión abierta 25/1 · pinza sin penetración · '+idioma,{skip:![glb(1),voz].every(existsSync)},async()=>{
    const {report:r,opciones,cues}=JSON.parse(readFileSync(voz))
    const {accion,giro,animo}=opciones
    const {bytes}=await crear(1)
    const {report:m}=interpretarCuerpo(bytes,{...r.tiempo,energia:cues.energy,dinamico:true,accion,giro,animo,
      referencia:seleccionarReferencia(ciclos,{accion,animo})})
    const {resumen,muestras}=m.interaccion.pinza
    assert.ok(resumen.viable&&resumen.oposicion)
    assert.ok(muestras.length>50&&muestras.every(q=>q.oposicion<=-.25&&q.disponible>=q.necesaria&&!q.cruces&&!q.penetran))
  })
}
