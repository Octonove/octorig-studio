// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {holgura,equilibrar,extremo} from '../src/maxilar.js'
import {mandibula} from '../src/oral-tejido.js'
import {actuacion,faceControls} from '../src/face-voice.js'
import {labial,auditarHabla} from '../src/sincronia.js'
test('La cota detecta la invasión entre dos muestras de apertura',()=>{
 const r=extremo(0,-.8,.4)
 assert.ok(Math.abs(r.t-.25)<1e-8&&Math.abs(r.y-.1)<1e-8)
 assert.equal(extremo(0,1,-1).t,1)
 assert.equal(extremo(0,-1,0).t,0)
})
function incisivos(y){
 const xyz=[],delta=[new Map(),new Map(),new Map()]
 for(const z of [.01,y])for(let i=0;i<6;i++)xyz.push((i-2.5)*.09,z,-.11)
 return {xyz,delta}
}
const m={width:1,center:[0,0,0],evidence:{semantic:'borde maxilar',inclinacion:.9}},a=[[0,6],[6,6]]
test('Ajuste de ambas arcadas sin cambiar la anchura ni perder el arco de giro',()=>{
 const q=incisivos(.05)
 const r=equilibrar(q,a,m,0,2,p=>mandibula(m,p,1))
 assert.ok(r.antes.minimo<0&&r.despues.minimo>.005)
 assert.equal(q.delta[0].size,6)
 assert.equal(q.delta[2].size,6)
 assert.equal(q.xyz[0],q.xyz[18])
 assert.equal(holgura(q,a,m,0,2).columnas.length,6)
})
test('Si no hay espacio se conserva la geometría y se comunica el problema',()=>{
 const q=incisivos(.28),b=structuredClone(q)
 assert.ok(equilibrar(q,a,m,0,2,p=>mandibula(m,p,1)).rechazo)
 assert.deepEqual(b,q)
})
test('Una bilabial inferior a un cuadro mantiene el cierre con sonido intenso',()=>{
 const fps=24,pulso=Array(fps).fill(.99)
 const cues={duration:1,pulso,energy:pulso,mouthCues:[{start:0,end:.356,value:'D'},{start:.356,end:.36,value:'A'},{start:.36,end:.65,value:'D'},{start:.65,end:1,value:'X'}]}
 const {datos}=labial(cues.mouthCues,fps,pulso)
 const {valores}=actuacion(cues,fps)
 const curva=Array.from({length:fps},(_,i)=>[valores[i*faceControls.length]])
 assert.equal(curva[datos[0].frame][0],0)
 assert.ok(curva[3][0]>.7)
 assert.equal(auditarHabla(curva,cues,fps).fallos,0)
 curva[datos[0].frame]=[.5];curva[20]=[1]
 assert.equal(auditarHabla(curva,cues,fps).fallos,2)
 assert.throws(()=>actuacion({...cues,pulso:[0,1]},fps),/Pulso/)
})
