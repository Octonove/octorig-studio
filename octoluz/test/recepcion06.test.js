// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {resumirRecepciones,auditarRecepciones} from '../src/recepcion06.js'

// Cinco fases con seis claves de apoyo cada una. La tercera sobre una
// plataforma. La cuarta reparte la fuerza entre dos pies en relación 1:3.
function fixture(){
 const frames=80,fps=24,masaKg=70,gravedad=9.81
 const trayectoria=Array.from({length:frames+1},(_,f)=>{
  const rodilla=()=>({q:new Quaternion(),flexion:20})
  return {centro:[0,1,f*.125],Left:rodilla(),Right:rodilla()}
 })
 const vuelos=[10,25,40,55,70].map(recepcion=>({despegue:recepcion-9,recepcion}))
 const apoyos=vuelos.map(({recepcion},i)=>({inicio:recepcion,fin:recepcion+6,altura:i===2?.93:0,lado:'Left'}))
 apoyos.push({...apoyos[3],lado:'Right'})
 const control={muestras:frames*2+1,apoyos:apoyos.map(p=>({...p,muestras:11,derivaMm:1,penetracionMm:0,
   separacionMm:2,minContactos:3,fuera5mm:0}))}
 const serie=Array.from({length:frames-1},(_,i)=>{
  const f=i+1,ventanas=apoyos.flatMap((p,j)=>p.inicio<=f&&p.fin>f?[j]:[])
  return {f,centro:[...trayectoria[f].centro],ventanas,fuerzaN:[0,masaKg*gravedad,0],friccion:0,
   normalPorApoyoN:(ventanas.length===2?[.25,.75]:[1]).map(u=>u*masaKg*gravedad)}
 })
 const fisica={serie,vuelos,fps,gravedad,masaKg,friccion:.82}
 return [trayectoria,{frames,fps,apoyos},control,fisica]
}

test('Cinco ventanas, separación de la plataforma, reparto bilateral e impulso',()=>{
 const datos=fixture(),salida=resumirRecepciones(...datos)
 const {recepciones,resumen}=salida
 assert.equal(resumen.claves,30)
 assert.equal(resumen.conAvisos,0)
 assert.equal(resumen.picoEnPesos,1)
 assert.equal(recepciones[2].apoyos[0].alturaM,.93)
 assert.equal(recepciones[3].apoyos.length,2)
 const [iz,de]=recepciones[3].apoyos
 assert.ok(Math.abs(3*iz.impulsoNormalNs-de.impulsoNormalNs)<1e-8)
 assert.ok(Math.abs(iz.impulsoNormalNs+de.impulsoNormalNs-recepciones[3].impulsoRequeridoNs)<1e-8)
 assert.equal(recepciones[0].frenadaZMps,0)
 assert.deepEqual(JSON.parse(JSON.stringify(salida)),salida)
})

test('Una normal sin reparto conserva el hueco y el impulso parcial',()=>{
 const datos=fixture()
 datos[3].serie[54].normalPorApoyoN=null
 const {resumen,recepciones}=resumirRecepciones(...datos)
 assert.equal(resumen.sinReparto,1)
 assert.equal(resumen.conAvisos,1)
 for(const p of recepciones[3].apoyos){
  assert.equal(p.indeterminadas,1)
  assert.equal(p.impulsoNormalNs,null)
  assert.equal(p.normalesN[0].normalN,null)
  assert.ok(p.impulsoParcialNs>0)
 }
})

test('Detecta rotación brusca en aproximación y mide la flexión en apoyo',()=>{
 const datos=fixture(),trayectoria=datos[0]
 trayectoria[22].Right.q.setFromAxisAngle(new Vector3(1,0,0),Math.PI/2)
 trayectoria[27].Left.flexion=72
 trayectoria[30].Left.flexion=35
 const {recepciones,resumen}=resumirRecepciones(...datos)
 const [iz,de]=recepciones[1].rodillas
 assert.equal(resumen.conAvisos,1)
 assert.equal(iz.compresionGrados,52)
 assert.equal(iz.extensionGrados,37)
 assert.equal(de.frameGiro,22)
 assert.equal(de.giroMaxEnApoyoGrados,0)
 assert.ok(Math.abs(resumen.giroMaxGrados-90)<1e-6)
})

test('Conserva las tolerancias de contacto, penetración y deslizamiento',()=>{
 const datos=fixture(),c=datos[2].apoyos
 Object.assign(c[0],{derivaMm:5,penetracionMm:2,separacionMm:5})
 assert.equal(resumirRecepciones(...datos).avisos.length,0)
 c[1].derivaMm=5.1
 c[2].penetracionMm=2.1
 c[3].separacionMm=5.1
 assert.equal(resumirRecepciones(...datos).resumen.conAvisos,3)
})

test('La pérdida de velocidad y el descenso se reconstruyen en las mismas claves que el impulso',()=>{
 const datos=fixture(),[trayectoria,,,fisica]=datos
 // Desciende 5 mm por intervalo durante dos intervalos y reduce Z al apoyar.
 for(let f=0;f<=16;f++){
  trayectoria[f].centro[1]=1+Math.max(0,12-f)*.005
  trayectoria[f].centro[2]-=.001*Math.max(f-10,0)
 }
 for(let f=10;f<=15;f++){
  const q=fisica.serie[f-1]
  q.centro=[...trayectoria[f].centro]
  if(f===10)q.fuerzaN[2]=-.001*24**2*fisica.masaKg
  if(f===12)q.fuerzaN[1]+=.005*24**2*fisica.masaKg
  q.normalPorApoyoN=[q.fuerzaN[1]]
  q.friccion=Math.abs(q.fuerzaN[2])/q.fuerzaN[1]
 }
 const [r]=resumirRecepciones(...datos).recepciones
 assert.equal(r.framePico,12)
 assert.equal(r.primeraSalidaNoDescendente,12)
 assert.ok(Math.abs(r.descensoMm-10)<1e-8)
 assert.ok(Math.abs(r.cambioVerticalMps-.12)<1e-8)
 assert.ok(Math.abs(r.frenadaZMps-.024)<1e-8)
})

test('Rechaza un reparto falso, un reloj incompatible o una ventana ausente',()=>{
 const datos=fixture(),q=datos[3].serie[9]
 q.normalPorApoyoN[0]++
 assert.throws(()=>resumirRecepciones(...datos),/Reparto incoherente/)
 q.normalPorApoyoN[0]--
 q.fuerzaN[1]++
 assert.throws(()=>resumirRecepciones(...datos),/Fuerza incompatible/)
 q.fuerzaN[1]--
 datos[3].vuelos.pop()
 assert.throws(()=>resumirRecepciones(...datos),/cinco recepciones/)
 assert.throws(()=>auditarRecepciones(null,{fps:25}),/Reloj incompatible/)
})
