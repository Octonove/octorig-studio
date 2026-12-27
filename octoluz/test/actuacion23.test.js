// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {validarGrupos,flexionConjunta} from '../src/dedos-control.js'
import {cotejarVoces,firmaVocal,avisoTonal} from '../src/timbre.js'
import {equilibrarRegistros} from '../src/doblaje.js'
import {escenario} from '../src/terminal.js'
test('La guía compartida no acopla el pulgar ni arrastra otra isla',()=>{
  const g=validarGrupos([['Index','Middle'],['Middle','Ring'],['Thumb','Index'],['Pinky','constructor']])
  assert.deepEqual(g,[['Index','Middle']])
  const p={Thumb:[3,5,4],Index:[22,16,6],Middle:[42,22,10],Ring:[6,5,4]}
  const m=flexionConjunta(g,p)
  assert.deepEqual(m.Index,[32,19,8])
  assert.deepEqual(m.Middle,m.Index)
  assert.equal(m.Thumb[2],4)
  assert.equal(m.Ring[0],6)
})
test('Descarta nombres no adyacentes, duplicados y metadatos de otra aplicación',()=>{
  for(const a of [null,4,{},[['Index','Pinky']],['Index'],[['Ring','Ring']]])assert.deepEqual(validarGrupos(a),[])
})
test('Registro bilingüe acotado y sin identificación en silencio',()=>{
 const a={medianaHz:110},b={medianaHz:220}
 assert.deepEqual(equilibrarRegistros(a,b),[1.85,-1.85])
 assert.deepEqual(equilibrarRegistros(a,a),[0,0])
 assert.equal(cotejarVoces(a,b).diferenciaSemitonos,12)
 assert.equal(cotejarVoces(a,firmaVocal(Buffer.alloc(48000))).estado,'sin evidencia')
 assert.equal(avisoTonal(new Int16Array(40000),[1,2]),undefined)
})
const reports=Array.from({length:4},()=>({falloCorporal:'prueba de abstención',rig:{height:1.78},movimiento:{raiz:Array.from({length:160},()=>[0,0,0])}}))
const prueba=mirador=>escenario(reports,['a.glb','b.glb','c.glb','d.glb'],'a.wav',{frames:320,fps:24,turnos:reports.map((_,i)=>({x:i-1.5,z:0,id:i+1,habla:55+54*i,fin:100+54*i}))},()=>0,false,mirador)
test('Se conservan los dos decorados y el nuevo interpola cuatro meteoros',()=>{
 const s=prueba(true),v=prueba(false)
 assert.ok(v.objects.some(o=>o.id==='expreso'))
 assert.equal(s.objects.filter(o=>o.id.startsWith('estela')&&o.type==='group').length,4)
 assert.equal(s.keys.filter(k=>/^estela[1-4]$/.test(k.id)&&k.channel==='position').length,8)
 assert.ok(!s.objects.some(o=>o.id==='expreso')&&s.objects.length<=256)
 assert.equal(s.frames,320)
})
