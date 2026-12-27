// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {reconstruirPivotes,reconstruirCosturas} from '../src/body-reconstruccion.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {juzgar} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('Un ajuste cervical necesita paridad en tres vistas',()=>{
 const p=[-.04,.72,-.03,.04,.72,-.03,.04,.8,-.03,-.04,.8,-.03,
          -.04,.72,.03,.04,.72,.03,.04,.8,.03,-.04,.8,.03]
 const raw=Buffer.from([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,2,3,6,3,7,6,0,4,7,0,7,3,1,2,6,1,6,5])
 for(const cerrado of [true,false]){
   const modelo={raw,tri:{start:0,stride:1,size:1,count:raw.length-(cerrado?0:6)}}
   const fit={pose:'vertical',joints:[{name:'Neck',position:[.002,.755,.034]}]}
   const a=reconstruirPivotes(p,1,modelo,fit,{fuera:['Neck']})
   if(cerrado){
     assert.equal(a.pivotes.length,1)
     assert.ok(a.pivotes[0].interior.every(v=>v>=.006))
     assert.ok(fit.joints[0].position[2]<.03)
   }else{
     assert.equal(a.pivotes.length,0)
     assert.deepEqual(fit.joints[0].position,[.002,.755,.034])
     assert.ok(a.rechazos[0].includes('tres vistas'))
   }
 }
})

test('Sin dos mangas conectadas o con palmas ya medidas se conservan los pesos',()=>{
 for(const [manos,unidas] of [[[],['Left']],[[{lado:'Left'}],['Left','Right']]]){
   const result={indices:[1,0,0,0],weights:[1,0,0,0],metrics:{mangas:{unidas}}}
   const antes=structuredClone(result)
   assert.equal(reconstruirCosturas([],1,{}, {pose:'vertical',manos},result),undefined)
   assert.deepEqual(result,antes)
 }
})

const archivo=f=>new URL('../../../../work/'+f,import.meta.url)
const json=f=>JSON.parse(readFileSync(f))
for(const i of [1,2]){
 const glb=archivo('ciego27/'+i+'.glb')
 const referencia=archivo('ciego27/articulaciones.json')
 const reloj=archivo('traspaso28/pase/datos/'+i+'.json')
 test('Regresión de pesos y pivotes · 27/'+i+' con reloj de Transferencia',
   {skip:![glb,referencia,reloj].every(existsSync)},async()=>{
     const {opciones,cues,report}=json(reloj)
     const {report:rig,bytes}=await rigBody(readFileSync(glb),{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true,rescate:true})
     const reconstruccion=rig.anatomia.reconstruccion
     assert.ok(rig.weights.maxWeightError<1e-5)
     assert.deepEqual(rig.weights.unused,[])
     assert.equal(rig.anatomia.volumen.dentro,rig.bones)
     const op={...opciones,...report.tiempo,energia:cues.energy,dinamico:true,intensidad:1,rescate:true,
       referencia:seleccionarReferencia(ciclos,{...opciones,intensidad:1})}
     const mov=interpretarCuerpo(bytes,op)
     const lectura=juzgar(mov,{tiempo:op,rig})
     assert.equal(mov.report.medicion.envolventes.propio.frames,0)
     assert.ok(mov.report.deslizamientoMax<.005)
     assert.equal(lectura.riesgo,false)
     if(i===1){
       const gt=json(referencia)[0].centros
       assert.ok(reconstruccion.pivotes.length>0)
       for(const [nombre,v] of Object.entries(gt)){
         const j=rig.joints.find(z=>z.name===nombre)
         assert.ok(Math.hypot(...v.map((q,k)=>q-j.position[k]))<rig.height*.04,nombre)
       }
       assert.deepEqual(lectura.causas,[])
       assert.equal(mov.report.interaccion.pinza.resumen.viable,true)
     }else{
       assert.ok(reconstruccion.costuras.dominantes.every(n=>n>=12))
       assert.equal(rig.weights.passive.length,30)
       assert.equal(lectura.outliers,0)
       assert.deepEqual(lectura.causas,['Mano sin influencia de falanges'])
     }
   })
}
