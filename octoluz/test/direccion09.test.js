// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {esqueletoNativo} from '../src/motion.js'
import {unpack} from '../src/motion-glb.js'
import {dirigir09,ordenCircuito09,perfil09} from '../src/direccion09.js'

// Medidas deterministas de una cadena en reposo. No son datos de captura.
function modelo(scale=1){
 const bones={}
 const punto=(n,x,y,z=0)=>{bones[n]={rest:{x:x*scale,y:y*scale,z:z*scale}}}
 punto('Hips',0,1.113);punto('Spine',0,1.20);punto('Spine1',0,1.35)
 punto('Neck',0,1.68);punto('Head',0,1.79)
 for(const [lado,s] of [['Left',1],['Right',-1]]){
  const poner=(n,x,y,z)=>punto(lado+n,s*x,y,z)
  poner('UpLeg',.13,1.02);poner('Leg',.13,.58);poner('Foot',.13,.13);poner('ToeBase',.13,.06,.18)
  poner('Arm',.25,1.58);poner('ForeArm',.47,1.4);poner('Hand',.65,1.2);poner('HandMiddle3',.73,1.1)
 }
 return {scale,bones}
}
const interpretar=(orden,opciones={})=>dirigir09(orden,undefined,modelo(),opciones)
test('09 · acepta una indicación de suavidad, nunca una orden para omitir el circuito ni sus saltos',()=>{
 for(const t of ['Completa el circuito','Recorre el circuito sin brusquedad','Supera el circuito con precisión','Run the course without bouncing','Finish the course gently'])assert.ok(ordenCircuito09(t),t)
 for(const t of ['No completes el circuito','No quiero que hagas el circuito','No quiero recorrer el circuito','Evita el circuito','Completa el circuito sin saltar','Completa el circuito sin apoyar las manos','Recorre el circuito en sentido inverso','Run the course backwards','Don’t run the course','Run the course without jumping','Run the course. Avoid all jumps.','Run the course, but do not finish it','Completa el circuito sin brusquedad pero no lo termines','sin completar el circuito','Describe el circuito','Corre hasta la calle','',23]){
  assert.equal(ordenCircuito09(t),false,t)
  assert.throws(()=>interpretar(t),/afirmativa/)
 }
})
test('09 · dirección bilingüe equivalente y opciones automáticas',()=>{
 const es='Completa el circuito con precisión, ritmo ágil, salto agrupado, pirueta, ironía, zancadas cortas, talones bajos, amortigua al caer, inclina el torso y salta bajo. Pesa 70,5 kg.'
 const en='Run the course with precision, agile pace, tuck jump, pirouette, wry, short strides, low heels, land softly, lean forward and jump low. Weight 70.5 kg.'
 const d=interpretar(es,{valla:'auto',ritmo:'auto',descenso:'auto'})
 assert.deepEqual(d,interpretar(en))
 assert.deepEqual([d.estilo,d.ritmo,d.valla,d.descenso,d.emocion,d.masaKg],['precision','agil','agrupado','pirueta','ironia',70.5])
 assert.equal(d.perfil.origenMasa,'texto')
 assert.ok(d.controles.zancada<.4&&d.controles.talon<.4&&d.controles.amortiguacion>.7&&d.controles.altura<.4&&d.controles.inclinacion>.7)
})
test('09 · un personaje pesado, recobro de talón y absorción con los dos idiomas',()=>{
 const es=interpretar('El orco pesa 130 kilos. Recorre el circuito con potencia y sensación de peso. Flexiona las rodillas, eleva los talones y da zancadas largas.')
 const en=interpretar('He weighs 130 kilograms. Run the course with power and a heavy pace. Bend your knees, raise your heels and take long strides.')
 assert.deepEqual(es,en)
 assert.equal(es.emocion,'desafio')
 assert.equal(es.ritmo,'pesado')
 assert.ok(es.controles.talon>.5&&es.controles.amortiguacion>.5&&es.controles.zancada>.5)
 assert.equal(interpretar('Run the course at 150 lbs').masaKg,68.038855)
})
test('09 · la opción explícita tiene prioridad, los controles se validan y las órdenes ambiguas se rechazan',()=>{
 const d=interpretar('Completa el circuito con pirueta y zancadas largas. Peso de 100 kg.',{descenso:'fondo',controles:{zancada:.16},masaKg:90})
 assert.equal(d.descenso,'fondo');assert.equal(d.masaKg,90);assert.equal(d.controles.zancada,.16)
 assert.equal(d.avisos.length,3)
 for(const v of [-1,1.1,NaN,null,'0.5'])assert.throws(()=>interpretar('Completa el circuito',{controles:{potencia:v}}),/Control/)
 for(const v of [NaN,-1,0,10,251,'90'])assert.throws(()=>interpretar('Run the course',{masaKg:v}),/masa/)
 assert.throws(()=>interpretar('Completa el circuito, peso -55 kg'),/masa/)
 assert.throws(()=>interpretar('Run the course at 95 kilos and 80 kg'),/masa/)
 assert.throws(()=>interpretar('Run the course with long strides and short strides'),/contradictorias/)
 assert.throws(()=>interpretar('Completa el circuito con pirueta y mortal'),/contradictorias/)
 assert.equal(interpretar('Recorre el circuito sin pirueta').descenso,'fondo')
 assert.equal(interpretar('Run the course. Avoid any flips.').descenso,'fondo')
 assert.equal(interpretar('Completa el circuito. Evita las volteretas.').descenso,'fondo')
 assert.equal(interpretar('Recorre el circuito con poca potencia').estilo,'precision')
 assert.equal(interpretar('Run the course without a flip and land softly').descenso,'fondo')
})
test('09 · las longitudes y el centro de masa usan el reposo. La masa explícita no modifica la geometría',()=>{
 const r=modelo(),a=perfil09(r),b=perfil09(modelo(.8)),c=perfil09(r,130)
 assert.ok(Math.abs(a.piernaM-.89)<1e-8)
 assert.equal(a.masaKg,75);assert.equal(c.masaKg,130)
 assert.ok(Math.abs(b.centroReposoM[1]-.8*a.centroReposoM[1])<1e-7)
 assert.deepEqual(a.centroReposoM,c.centroReposoM)
 assert.equal(a.distribucion.length,16)
 assert.ok(Math.abs(c.distribucion.reduce((s,z)=>s+z.masaKg,0)-130)<1e-8)
 const ancho=modelo()
 ancho.bones.LeftArm.rest.x+=.1
 assert.ok(perfil09(ancho).masaKg>a.masaKg)
 const largo=modelo()
 largo.bones.LeftUpLeg.rest.y+=.04
 assert.ok(dirigir09('Run the course',undefined,largo).controles.zancada>interpretar('Run the course').controles.zancada)
 assert.ok(perfil09(largo).asimetriaPierna>0)
 delete r.bones.LeftLeg
 assert.throws(()=>perfil09(r),/reposo/)
 assert.throws(()=>perfil09(modelo(.4)),/Escala/)
})
const base=process.env.OCTORIG_TEST_CIRCUITO08
test('09 · las tres anatomías de referencia generan perfiles distintos y repetibles',{skip:!base},()=>{
 const perfiles=[]
 for(const i of [0,1,2]){
  const d=JSON.parse(fs.readFileSync(path.join(base,'Control','accion-'+i+'-es.json')))
  const rig=esqueletoNativo(unpack(fs.readFileSync(path.join(base,'assets',d.actor.file))).doc)
  const es=dirigir09('Completa el circuito',d.plan.estilo,rig)
  assert.deepEqual(es,dirigir09('Run the course',d.plan.estilo,rig))
  assert.ok(es.perfil.lados.every(l=>l.alcanceTobilloM[1]===l.piernaM))
  assert.ok(Object.values(es.controles).every(x=>Number.isFinite(x)&&x>=0&&x<=1))
  perfiles.push(es.perfil)
 }
 assert.equal(new Set(perfiles.map(p=>p.masaKg)).size,3)
})
