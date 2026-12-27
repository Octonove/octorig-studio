// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {rigBody} from '../src/body.js'
import {identificarBandas} from '../src/body-bandas.js'

test('Una única mano distinguible no autoriza a separar ambas mangas',()=>{
 const fit={palmasVerticales:true,regions:{Left:{wristX:.105},Right:{wristX:.105}}}
 const torso={min:[-.09,0,0],max:[.11,.53,.2]}
 const lateral={min:[.072,.41,0],max:[.128,.53,.08],tam:[.056,.12,.08],ids:Array(110),centro:[.1,.47,.04]}
 identificarBandas([],1,fit,()=>[torso,lateral],[])
 assert.equal(fit.bandas,undefined)
})
for(const i of [1,2]){
 const origen=new URL('../../../../work/ciego26/'+i+'.glb',import.meta.url)
 test('Regresión abierta 26/'+i+' · separa manos de pelvis sin atribuirles falanges',{skip:!existsSync(origen)},async()=>{
   const r=(await rigBody(readFileSync(origen),{tejidos:true,alternativa:true,height:1.78,up:'+Y',front:'+Z'})).report
   assert.equal(r.pose,'vertical')
   assert.equal(r.anatomia.verticales.length,2)
   assert.ok(r.anatomia.verticales.every(v=>v.cambiados>0))
   assert.ok(!r.anatomia.volumen.fuera.some(v=>v.endsWith('UpLeg')))
   assert.ok(r.anatomia.lados.every(l=>!l.articulados))
   assert.ok(r.weights.maxWeightError<1e-5)
 })
}
