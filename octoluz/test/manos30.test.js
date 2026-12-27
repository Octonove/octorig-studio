// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {repararPalmas} from '../src/manos30.js'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {juzgar} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('No trasladar dedos entre manos cuando ambas están ocultas o ya medidas',()=>{
 for(const manos of [[],[{lado:'Left'},{lado:'Right'}]]){
   const fit={pose:'A',manos}
   const copia=structuredClone(fit)
   assert.equal(repararPalmas([],1,{},fit,{},assert.fail),undefined)
   assert.deepEqual(fit,copia)
 }
})
test('Una palma sin contralateral utilizable no aporta ramas sobre una nube vacía',()=>{
 const fit={pose:'A',manos:[{lado:'Left'}],joints:['Left','Right'].map((l,i)=>({name:l+'Hand',position:[i?-.2:.2,.45,0]}))}
 const copia=structuredClone(fit)
 assert.deepEqual(repararPalmas([],1,{tri:{count:0}},fit,{},assert.fail),[])
 assert.deepEqual(fit,copia)
})
const carpeta=new URL('../../../../work/v29/',import.meta.url)
const json=p=>JSON.parse(readFileSync(p))
for(const i of [1,2]){
 const reparto=new URL('reparto.json',carpeta),reloj=new URL('pase/datos/'+i+'.json',carpeta)
 const actor=existsSync(reparto)&&new URL(json(reparto)[i-1].archivo,carpeta)
 test('Escaneo 29/'+i+' · comprobar el GLB en movimiento y conservar las alertas de dedos',
 {skip:!actor||!existsSync(actor)||!existsSync(reloj)},async()=>{
  const rig=await rigBody(readFileSync(actor),{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true,rescate:true})
  const a=rig.report.anatomia.reconstruccion
  const {opciones,report,cues}=json(reloj)
  const op={...opciones,...report.tiempo,energia:cues.energy,dinamico:true,intensidad:1,rescate:true,referencia:seleccionarReferencia(ciclos,{...opciones,intensidad:1})}
  const mov=interpretarCuerpo(rig.bytes,op)
  const lectura=juzgar(mov,{tiempo:op,rig:rig.report})
  assert.equal(mov.report.medicion.envolventes.propio.frames,0)
  assert.ok(lectura.causas.includes('Mano sin influencia de falanges'))
  assert.ok(rig.report.weights.maxWeightError<1e-5)
  assert.deepEqual(rig.report.weights.unused,[])
  if(i===1){
    const l=a.palmas.find(v=>v.lado==='Left')
    assert.ok(l.pulgar.cortes>=4&&l.pulgar.vertices>20)
    assert.equal(rig.report.weights.passive.length,12)
    assert.ok(!rig.report.anatomia.volumen.fuera.some(n=>n.startsWith('LeftHandThumb')))
    assert.equal(mov.report.interaccion.pinza.resumen.viable,true)
    assert.ok(lectura.maximo<16&&lectura.outliers/lectura.edges<.001)
    if(lectura.maximo>8)assert.ok(lectura.causas.includes('Distensión de piel'))
  }else{
    assert.deepEqual(a.costuras.munecasFijas,['Left','Right'])
    assert.equal(rig.report.weights.passive.length,30)
    assert.equal(lectura.outliers,0)
    const {doc,leer}=abrirGLB(mov.bytes),clip=doc.animations[0]
    for(const lado of a.costuras.munecasFijas){
      const id=doc.nodes.findIndex(n=>n.name===lado+'Hand')
      const c=clip.channels.find(c=>c.target.node===id&&c.target.path==='rotation')
      const rot=leer(clip.samplers[c.sampler].output,'VEC4')
      assert.ok(rot.every((v,k)=>v===(k%4===3?1:0)))
    }
  }
 })
}
