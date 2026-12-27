// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {muestra12} from '../src/generador12.js'
import {controles12} from '../src/acrobatica.js'
import {medir12} from '../src/referencia12.js'
import {coste12,ordenar12,proponer12} from '../src/tutor12.js'
import {huella} from '../src/personaje.js'
const modelo=readFileSync(new URL('../data/cuerpo12.json',import.meta.url))
const {informe,tipos,art}=JSON.parse(modelo)
const externos=JSON.parse(readFileSync(new URL('../data/externos12.json',import.meta.url)))
const patron=JSON.parse(readFileSync(new URL('../data/patron12.json',import.meta.url)))
test('12 · sujetos de evaluación ausentes tanto de la red como de la referencia del selector',()=>{
 assert.equal(informe.total,96)
 assert.equal(Object.keys(informe.entrenadas).length,47)
 const ids=Object.keys(informe.entrenadas).map(n=>n.split('_')[0])
 assert.equal(patron.personas.length,6)
 for(const n of ['104','118','141','143','111','113']){
  assert.ok(!ids.includes(n))
  assert.ok(!patron.personas.includes(n))
 }
 assert.ok(externos.reservas['141'].cantidad>0)
})
test('12 · los cuatro movimientos responden a la velocidad y al latente',()=>{
 assert.deepEqual(tipos,['carrera','salto','descenso','valla'])
 for(const tipo of tipos){
  const v=muestra12(tipo,.4,825,2.4)
  assert.deepEqual(v,muestra12(tipo,.4,825,2.4))
  assert.notDeepEqual(v[14].RightFoot,muestra12(tipo,.4,923,2.4)[14].RightFoot)
  assert.notDeepEqual(v[9].LeftForeArm,muestra12(tipo,.4,825,3.8)[9].LeftForeArm)
  assert.equal(v.length,25)
  for(const p of v){
   assert.deepEqual(Object.keys(p),art)
   assert.ok(Object.values(p).flat().every(Number.isFinite))
  }
 }
 assert.throws(()=>muestra12('carrera',.4,3,NaN))
 assert.throws(()=>muestra12('mortal',.4,3))
})
test('12 · dirección, versiones y rechazo de argumentos inconsistentes',()=>{
 assert.equal(controles12({}),undefined)
 assert.equal(controles12({generativo:{}}).red12,true)
 assert.equal(controles12({generativo:{}}).apoyo12,.09)
 assert.equal(controles12({generativo:{modelo:11}}).red12,undefined)
 assert.equal(controles12({generativo:{trenSuperior:.9}}).alto12,.9)
 assert.throws(()=>controles12({ajuste:{red12:true}}))
 assert.throws(()=>controles12({ajuste:{},generativo:{}}))
})
test('12 · perfil idéntico, alteración angular y reserva incompatible',()=>{
 assert.equal(medir12([patron],patron).coste,0)
 const r=structuredClone(patron)
 r.perfil.rodilla[4]+=30
 assert.ok(medir12([r],patron).coste>0)
 r.perfil.rodilla[4]=NaN
 assert.throws(()=>medir12([r],patron))
 assert.throws(()=>medir12([],patron))
})
test('12 · una presión inviable prevalece sobre la similitud corporal',()=>{
 const r={vision:{valido:true,coste:1},avisos:[],choques:[],suelo:0,cantidad:5,viable:true,angulo:31,pico:4,aceleracion:22,picoBrazo:25,rms:6,carga:1,contraste:{coste:1},carrera:7,paso12:1}
 const rechazado={...r,viable:false,paso12:0}
 assert.equal(coste12(rechazado),null)
 assert.deepEqual(ordenar12([rechazado,r]),[r])
 assert.ok(proponer12([rechazado],{talon:1}).apoyo12<.108)
})
const carpeta=process.env.OCTORIG_TEST_CIRCUITO12
if(carpeta)test('12 · motor, decisiones, anclas, recepción de giros y huellas',()=>{
 const leer=f=>JSON.parse(readFileSync(join(carpeta,f+'.json')))
 for(let i=0;i<3;i++){
  const base='Pruebas/'+i+'/',d=leer(base+'decision')
  const h=d.historial.map((_,j)=>leer(base+j+'/evaluacion'))
  assert.equal(h.length,4)
  assert.equal(ordenar12(h)[0].actor,d.actor)
  for(const r of h){
   assert.equal(coste12(r),r.coste)
   assert.equal(r.generacion.modelo,huella(modelo))
   assert.equal(r.generacion.ventanas.filter(v=>v.tipo==='valla').length,1)
  }
  for(const l of ['es','en']){
   const a=leer('Control/accion-'+i+'-'+l)
   assert.equal(a.accion.locomocion.generativo.semilla,d.ajuste.semilla11)
   assert.equal(a.recepciones.resumen.cantidad,5)
   assert.equal(a.recepciones.resumen.conAvisos,0)
   assert.ok(a.fisica.viable)
   assert.equal(a.control.resumen.sueloMm,0)
   assert.equal(a.control.resumen.entradaMm,0)
   if(i>0){
    const g=a.accion.dinamica.giro.despliegue
    assert.ok(g.salidaMps.every((x,j)=>x<g.entradaMps[j]))
   }
  }
 }
})
