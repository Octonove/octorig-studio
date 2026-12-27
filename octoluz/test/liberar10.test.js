// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {liberar10} from '../src/liberar10.js'
import {Quaternion,Vector3} from 'three'
import {elegir10,evaluar10} from '../src/tutor10.js'
import {readFileSync} from 'node:fs'
import {huella} from '../src/personaje.js'
import path from 'node:path'
test('10 · el recobro libre no toca las claves en apoyo ni la otra pierna',()=>{
 const giros=['Left','Right'].flatMap(l=>['Leg','UpLeg','Foot'].map(n=>({nombre:l+n,
 values:Array.from({length:16},(_,i)=>new Quaternion().setFromAxisAngle(new Vector3(1,0,0),i===8?.77:0).toArray()).flat()})))
 const prev=structuredClone(giros)
 const resultado=liberar10(giros,[{lado:'Left',A:5,B:10}])
 assert.ok(resultado.every(z=>z.maximo<8.00001))
 for(const [j,g] of giros.entries())for(let i=0;i<16;i++){
  const muestra=lista=>lista[j].values.slice(4*i,4*i+4)
  if(i<=5||i>=10||g.nombre.startsWith('Right'))assert.deepEqual(muestra(prev),muestra(giros))
  if(i===8&&g.nombre.startsWith('Left'))assert.ok(muestra(giros)[0]<muestra(prev)[0])
 }
})
const home=process.env.OCTORIG_TEST_CIRCUITO10
test('10 · trazabilidad de la selección y del descarte automático',{skip:!home},()=>{
 const leer=n=>JSON.parse(readFileSync(path.join(home,n)))
 for(const i of [0,1,2]){
  const dir='Pruebas/'+i+'/',decision=leer(dir+'decision.json')
  const candidatos=decision.historial.map((coste,j)=>{
   const pref=dir+(['0','1','2','3','recobro','prudente'][j])+'/'
   const v=leer(pref+'evaluacion.json'),vision=leer(pref+'vision.json')
   for(const cam of ['lateral','oblicua'])assert.equal(huella(readFileSync(path.join(home,pref+cam+'.mp4'))),vision.sha256[cam])
   assert.equal(coste,evaluar10(v));assert.equal(v.vision.coste,vision.coste)
   return v
  })
  const anterior=elegir10(candidatos.slice(0,4))
  assert.equal(decision.seleccion,anterior.j)
  const elegido=decision.recobro?candidatos.at(-1):anterior
  if(decision.recobro)assert.ok(elegido.rms<anterior.rms&&elegido.coste<anterior.coste)
  assert.equal(decision.coste,elegido.coste)
  for(const l of ['es','en']){
   const p=leer('Control/accion-'+i+'-'+l+'.json')
   assert.equal(p.plan.ajuste.liberar,decision.recobro)
   assert.equal(p.actor.sha256,leer('Movimiento/'+i+'-'+l+'/origen.json').actor)
  }
 }
})
