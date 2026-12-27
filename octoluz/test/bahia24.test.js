// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {alinear} from '../src/articulacion-local.js'
import {actuacion} from '../src/face-voice.js'
import {rigCuadrupedo,actuarCuadrupedo} from '../src/quad.js'
import {elastico} from '../src/conducta.js'
import {escenario} from '../src/terminal.js'
test('La alineación rechaza silencio, texto vacío y un idioma desconocido',()=>{
  const silencio=Buffer.alloc(48000)
  for(const [t,l] of [['hola','es'],['','es'],['a','xx']])assert.throws(()=>alinear(silencio,t,l))
})
for(const lang of ['es','en']){
 const archivo=new URL('../../../../work/v24/'+(lang==='es'?'voces':'english')+'/3.wav',import.meta.url)
 test('Conserva las pausas de la interpretación en '+lang,{skip:!fs.existsSync(archivo)},()=>{
   const p=fs.readFileSync(archivo).subarray(44)
   const {mouthCues}=alinear(p,lang==='es'?'¡Esperad! Veo una vela.':'Wait! I see a sail.',lang)
   assert.ok(mouthCues.length>5)
   assert.equal(mouthCues.at(-1).value,'X')
   assert.equal(mouthCues.at(-1).end,p.length/48000)
   actuacion({mouthCues,duration:p.length/48000},24)
 })
}
const fuente=new URL('../../../../work/ciego23/3.glb',import.meta.url)
const original=new URL('../../../../work/v231/pase/datos/3.json',import.meta.url)
test('La cola no se deforma como un talón durante el giro',{skip:![fuente,original].every(f=>fs.existsSync(f))},()=>{
 const {report:r,cues,opciones}=JSON.parse(fs.readFileSync(original))
 const {bytes,report:rig}=rigCuadrupedo(fs.readFileSync(fuente))
 const m=actuarCuadrupedo(bytes,{...r.tiempo,...opciones,energia:cues.energy,dinamico:true})
 assert.ok(elastico(m.bytes,{tiempo:r.tiempo,rig}).maximo<3)
})
test('El puerto se puede editar, mantiene el horizonte y el movimiento del velero',()=>{
 const t={id:1,x:0,z:0,habla:55,fin:95}
 const plan={frames:320,fps:24,turnos:[0,1,2,3].map(i=>({...t,id:i+1,habla:55+i*57,fin:95+i*57})),entorno:'bahia'}
 const s=escenario(plan.turnos.map(()=>({falloCorporal:'prueba',movimiento:{}})),['a.glb','b.glb','c.glb','d.glb'],'a.wav',plan,()=>0,true)
 assert.ok(s.objects.length<=256&&s.objects.some(o=>o.id==='regreso'))
 assert.ok(s.keys.filter(k=>k.id==='regreso'&&k.channel==='position').length>4)
})
