import test from 'node:test'
import assert from 'node:assert/strict'
import {compararTomas,adaptar} from '../src/adaptacion.js'
import {contraste,validarFrase,leerToma} from '../src/asistente.js'
const toma={perfil:'bipedo',accion:'caminar',canales:4,frames:128,fps:24,avance:1,datos:{pinza:6,ojos:0},alertas:['pinza']}
const otra={...toma,datos:{pinza:0,ojos:0},alertas:[]}
test('Solo se promueve una mejora medible',()=>{
 assert.ok(compararTomas(toma,otra).aceptada)
 assert.ok(!compararTomas(toma,toma).aceptada)
})
for(const [k,v] of Object.entries({alertas:['ojos'],canales:3,frames:127,accion:'girar',avance:.45,datos:{pinza:0}}))
 test('Veto si empeora o falta '+k,()=>assert.ok(!compararTomas(toma,{...otra,[k]:v}).aceptada))
test('Sin comparación entre mallas o voces distintas',()=>{
 const a={a:{modelo:'m',voz:'v',visemas:'w'},seleccion:{lectura:toma}}
 assert.throws(()=>contraste(a,{...a,a:{...a.a,voz:'u'}}))
 assert.throws(()=>leerToma('../fuera'))
})
test('Escucha independiente y omisiones',()=>{
 assert.equal(validarFrase('¡Pide un deseo!', 'pide un deseo').estado,'coincide')
 assert.equal(validarFrase("I'll light the lantern","I’ll light the lantern.").estado,'coincide')
 assert.equal(validarFrase('Pide un deseo','un deseo').primera,false)
 assert.equal(validarFrase('Pide un deseo','Pide un').ultima,false)
 assert.equal(validarFrase('Pide un deseo','Pide mi deseo').errores[0].oida,'mi')
 assert.throws(()=>validarFrase('',''))
})
test('Presupuesto y errores explícitos sin fabricar una toma',async()=>{
 const b=Buffer.from('x')
 let n=0
 await assert.rejects(adaptar(b,b,[],{rondas:4}),/Política/)
 await assert.rejects(adaptar(b,b,[],{rondas:2},()=>{},()=>{n++;throw Error('Malla ilegible')}),/Malla ilegible/)
 assert.equal(n,2)
})
test('Unas manos cerradas solo piden más tomas si la acción las usa',async()=>{
 const b=Buffer.from('x'),tomas=async accion=>{
  let n=0
  const r=await adaptar(b,b,[],{rondas:3},()=>{},async(e,wav,cues)=>(n++,{bytes:e,wav,cues,report:{
   perfil:'bipedo',rig:{anatomia:{lados:[{articulados:false},{articulados:true}]}},tiempo:{frames:128,fps:24},
   movimiento:{avance:0,maxAngulo:5,fisica:{viable:true},orden:accion&&{accion},inspeccion:{intentos:[{outliers:0,edges:1000,maximo:2}],seleccion:0}},
   cara:{canales:[],orbitalAudit:{issues:[],eyes:[{poses:[{newCrossings:0}]}]}},
   medicion:{envolventes:{propio:{frames:0}},segmentos:{resumen:{sinReparto:0}},deslizamientoMax:0},
   supervisor:{intentos:[{alertas:[]}],seleccion:0},control:{causas:['Mano sin influencia de falanges']}}}))
  assert.deepEqual(r.report.adaptacion.intentos[0].lectura.alertas,['Mano sin influencia de falanges','manos'])
  return n
 }
 assert.equal(await tomas(),1)
 assert.equal(await tomas('caminar'),3)
})
test('Una voz diferente invalida incluso una mejora de piel',async()=>{
 const b=Buffer.from('entrada')
 const crear=async(e,voz,c,p)=>({bytes:e,wav:p.adaptativo?Buffer.from('cambiada'):voz,cues:c,report:{
  perfil:'bipedo',rig:{},tiempo:{frames:128,fps:24},movimiento:{avance:1,orden:{accion:'caminar'},
  inspeccion:{intentos:[{outliers:p.adaptativo?0:100,edges:1000,maximo:2}],seleccion:0}}}})
 const r=await adaptar(b,b,[],{rondas:2},()=>{},crear)
 assert.equal(r.report.adaptacion.seleccion,0)
 assert.ok(r.report.adaptacion.intentos[1].veto.includes('Reloj o voz diferente'))
 assert.equal(b.toString(),'entrada')
})
