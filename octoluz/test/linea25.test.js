// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {nivelar} from '../src/doblaje.js'
import {escenario} from '../src/terminal.js'
import {planificar,local} from '../src/reparto.js'
test('El análisis descarta un impulso lejano sin cortar el inicio del habla',()=>{
 const b=Buffer.alloc(480*320)
 // Vector de prueba del analizador sin pista de audio de salida.
 b.fill(17,480*11,480*13)
 b.fill(4,480*142,480*144)
 b.fill(20,480*151,480*239)
 const {detalle}=nivelar(b)
 assert.equal(detalle.impulsos,1)
 assert.equal(detalle.cortesCentisegundos.length,1)
 assert.ok(detalle.cortesCentisegundos[0][0]<142&&detalle.cortesCentisegundos[0][0]>100)
})
test('El tren se detiene suavemente después de la tercera intervención',()=>{
 const informes=Array.from({length:4},()=>({falloCorporal:'prueba de escenario',tiempo:{inicioVoz:48,finVoz:87,frames:135,fps:24},rig:{height:1.75},movimiento:{raiz:Array(135).fill([0,0,0])}}))
 const plan={...planificar(informes.map(report=>({report}))),entorno:'norte'}
 const s=escenario(informes,['1.glb','2.glb','3.glb','4.glb'],'a.wav',plan,local)
 const x=s.keys.filter(k=>k.id==='aurora').map(k=>k.value[0])
 assert.equal(x.length,plan.frames)
 assert.ok(x.every((v,i)=>!i||v>=x[i-1]))
 assert.ok(Math.abs(x.at(-1))<.001)
 assert.ok(s.objects.length<=256)
})
