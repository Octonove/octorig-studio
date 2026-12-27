// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {muestra11,generar11,controles11} from '../src/generador11.js'
import {coste11,proponer11,ordenar11} from '../src/tutor11.js'
import {huella} from '../src/personaje.js'
const modelo=readFileSync(new URL('../data/cuerpo11.json',import.meta.url))
const {informe,art}=JSON.parse(modelo)
test('11 · procedencia y separación por grabación',()=>{
 assert.equal(informe.total,24)
 assert.equal(Object.keys(informe.entrenadas).length,13)
 for(const nombre of ['09_11','09_10','16_55'])assert.equal(informe.entrenadas[nombre],undefined)
 assert.ok(informe.diversidadRMS>.001)
})
test('11 · el decodificador responde al latente, duración y familia',()=>{
 const v=muestra11('carrera',.45,719)
 assert.deepEqual(v,muestra11('carrera',.45,719))
 assert.notDeepEqual(v[14].LeftHand,muestra11('carrera',.45,483)[14].LeftHand)
 assert.notDeepEqual(v[5].LeftFoot,muestra11('carrera',.53,719)[5].LeftFoot)
 assert.notDeepEqual(v[9].Spine,muestra11('salto',.45,719)[9].Spine)
 assert.throws(()=>muestra11('carrera',NaN,5))
 assert.throws(()=>muestra11('danza',.5,35))
 assert.throws(()=>muestra11('salto',.5,undefined))
})
test('11 · estabilidad de los 22 puntos en 96 variantes',()=>{
 for(const t of ['carrera','salto','descenso'])for(let i=0;i<32;i++){
  const v=muestra11(t,.3+i*.012,997*i)
  assert.equal(v.length,25)
  for(const p of v){
   assert.deepEqual(Object.keys(p),art)
   assert.equal(art.length,22)
   assert.ok(Object.values(p).flat().every(x=>Number.isFinite(x)&&Math.abs(x)<2))
  }
 }
})
test('11 · el retarget respeta los dos apoyos y la mano cargada',()=>{
 const mover=semilla11=>{
  const frames=Array.from({length:13},()=>({feet:[0,1].map(()=>({p:[0,0,0],pitch:0})),hands:[1,0].map(pesoApoyo=>({pesoApoyo,target:[0,0,0],pole:[0,0,0]})),root:[0,0,0],hips:[0,0,0],torso:[0,0,0]}))
  const registro=generar11(frames,{piernaM:.85,cambios:[{A:0,B:12,lado:'Right'}],impactos:[]},{fps:24,escala:1,ajuste:{semilla11,aporte11:.72}})
  assert.equal(registro.clavesDeCarrera,11)
  assert.deepEqual(frames[0],frames[12])
  for(const m of frames){
   assert.deepEqual(m.feet[0].p,[0,0,0])
   assert.deepEqual(m.hands[0].target,[0,0,0])
  }
  return frames
 }
 const a=mover(4),b=mover(1001)
 assert.notDeepEqual(a[6].feet[1],b[6].feet[1])
 assert.notDeepEqual(a[6].torso,b[6].torso)
 assert.notDeepEqual(a[6].hands[1],b[6].hands[1])
})
test('11 · veta penetraciones y medidas inválidas aunque la referencia coincida',()=>{
 const r={vision:{valido:true,coste:1},avisos:[],choques:[],suelo:0,cantidad:5,viable:true,angulo:31,pico:4,aceleracion:22,picoBrazo:25,rms:6,carga:1,contraste:{coste:1},carrera:7}
 const error={...r,suelo:.1,contraste:{coste:0}}
 assert.equal(coste11(error),null)
 assert.equal(coste11({...r,carrera:NaN}),null)
 assert.deepEqual(ordenar11([error,r]),[r])
 assert.ok(proponer11([error,error],{talon:1}).suela11>0)
})
test('11 · parámetros rápidos, reproducción explícita y compatibilidad',()=>{
 assert.equal(controles11({}),undefined)
 assert.equal(controles11({generativo:{}}).aporte11,.76)
 assert.equal(controles11({generativo:{semilla:0}}).semilla11,0)
 assert.throws(()=>controles11({generativo:{},ajuste:{}}))
 assert.throws(()=>controles11({ajuste:{semilla11:0}}))
 assert.throws(()=>controles11({generativo:{aporte:0}}))
})
const carpeta=process.env.OCTORIG_TEST_CIRCUITO11
if(carpeta)test('11 · decisiones, cuerpo generado, identidad ES/EN y 30 recepciones',()=>{
 const leer=f=>JSON.parse(readFileSync(join(carpeta,f+'.json')))
 for(let i=0;i<3;i++){
  const base='Pruebas/'+i+'/',d=leer(base+'decision')
  const h=d.historial.map((_,j)=>leer(base+j+'/evaluacion'))
  assert.equal(h.length,4)
  assert.equal(ordenar11(h)[0].actor,d.actor)
  for(const r of h){
   assert.equal(coste11(r),r.coste)
   assert.equal(r.generacion.modelo,huella(modelo))
  }
  for(const l of ['es','en']){
   const a=leer('Control/accion-'+i+'-'+l)
   assert.equal(a.accion.locomocion.generativo.semilla,d.ajuste.semilla11)
   assert.equal(a.accion.locomocion.generativo.ventanas.length,16)
   assert.equal(a.recepciones.resumen.cantidad,5)
   assert.equal(a.recepciones.resumen.conAvisos,0)
   assert.ok(a.fisica.viable)
   assert.equal(a.control.resumen.sueloMm,0)
   assert.equal(a.control.resumen.entradaMm,0)
   if(i===2)assert.ok(a.accion.dinamica.giro.despliegue.salidaMps.every((x,j)=>x<a.accion.dinamica.giro.despliegue.entradaMps[j]))
  }
 }
})
