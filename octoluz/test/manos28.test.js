// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {rescatarPalmas} from '../src/body-rescate.js'
import {juzgar} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('Un ajuste previo de las manos prevalece sobre la aproximación por secciones',()=>{
 const fit={manos:[{lado:'Left'},{lado:'Right'}]}
 assert.deepEqual(rescatarPalmas([],1,{},fit,{}),[])
})
test('Si la muñeca está junto al torso no se inventan secciones digitales',()=>{
 const fit={joints:['LeftHand','RightHand'].map(name=>({name,position:[0,.47,0]}))}
 assert.deepEqual(rescatarPalmas([],1,{},fit,{}),[])
 assert.equal(fit.manos,undefined)
})

for(const i of [1,2])for(const idioma of ['pase','ingles']){
 const actor=new URL('../../../../work/ciego27/'+i+'.glb',import.meta.url)
 const pista=new URL('../../../../work/guia27/'+idioma+'/datos/'+i+'.json',import.meta.url)
 test('Manos 27/'+i+' · '+idioma+' · validación sobre la toma exportada', {skip:![actor,pista].every(existsSync)},async()=>{
   const {report:antes,cues,opciones}=JSON.parse(readFileSync(pista))
   const entrada=readFileSync(actor),original=Buffer.from(entrada)
   const {report:rig,bytes}=await rigBody(entrada,{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true,rescate:true})
   assert.ok(entrada.equals(original))
   assert.equal(rig.anatomia.volumen.dentro,rig.bones)
   assert.ok(rig.weights.maxWeightError<1e-5)
   const {accion,giro,animo}=opciones
   const ref=seleccionarReferencia(ciclos,{accion,animo,intensidad:1})
   const op={...antes.tiempo,energia:cues.energy,dinamico:true,intensidad:1,rescate:true,accion,giro,animo,referencia:ref}
   const mov=interpretarCuerpo(bytes,op)
   const lectura=juzgar(mov,{tiempo:op,rig}),m=mov.report
   assert.equal(m.medicion.envolventes.propio.frames,0)
   assert.ok(m.avance>=.82*antes.movimiento.avance)
   assert.ok(m.maxAngulo<22&&m.fisica.viable)
   if(i===1){
     assert.deepEqual(lectura.causas,[])
     const p=m.interaccion.pinza
     assert.ok(p.resumen.viable)
     assert.equal(p.muestras.length,antes.movimiento.interaccion.pinza.muestras.length)
     assert.ok(p.muestras.every(q=>q.oposicion<=-.25&&q.disponible>=q.necesaria&&!q.cruces&&!q.penetran&&q.dedos.includes('Thumb')))
     assert.ok(rig.anatomia.lados.every(a=>a.articulados&&a.dedosSolidarios&&!a.controlDedos.completo))
   }else{
     const s=antes.movimiento.inspeccion,b=s.intentos[s.seleccion]
     assert.ok(lectura.maximo<b.maximo*.25&&lectura.outliers/lectura.edges<b.outliers/b.edges)
     // 0.28 reproducía la distensión. En 0.29 el campo continuo debe
     // resolverla por ambos umbrales y mantener la abstención digital.
     assert.ok(lectura.maximo<=8&&lectura.outliers/lectura.edges<=.001)
     assert.ok(!lectura.causas.includes('Distensión de piel')&&lectura.causas.includes('Mano sin influencia de falanges'))
   }
 })
}