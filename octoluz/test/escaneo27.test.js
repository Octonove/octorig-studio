// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {rigBody} from '../src/body.js'
import {separarSuelas,explorarManos} from '../src/body-escaneo.js'

test('Sin dos pies delimitados o manga identificada el ajuste se abstiene',()=>{
 const modelo={raw:Buffer.alloc(0),tri:{count:0}},p=new Float32Array([0,.1,.1])
 const copia=p.slice()
 assert.equal(separarSuelas(p,1,new Float32Array(3),modelo),undefined)
 assert.equal(explorarManos(p,1,modelo,{}),undefined)
 assert.deepEqual(p,copia)
})

for(const i of [1,2]){
 const origen=new URL('../../../../work/ciego26/'+i+'.glb',import.meta.url)
 test('Escaneo 26/'+i+' · articulación con acoplamientos declarados y pesos normalizados',{skip:!existsSync(origen)},async()=>{
   const r=(await rigBody(readFileSync(origen),{tejidos:true,alternativa:true,adaptativo:true,height:1.78,up:'+Y',front:'+Z'})).report
   const {manos,piel}=r.anatomia.escaneo
   assert.equal(manos.length,2)
   assert.ok(manos.every(m=>m.pulgar&&m.articulada&&m.ramasLargas>=2&&m.ramasLargas<=4&&m.riesgo==='falanges acopladas'))
   assert.ok(piel.vertices>0&&piel.palmas>0)
   assert.ok(r.anatomia.lados.every(l=>l.articulados&&l.controlDedos.grupos.some(g=>g.length>1)))
   assert.deepEqual(r.anatomia.volumen.fuera,[])
   assert.ok(r.weights.maxWeightError<1e-5)
   if(i===2){
     const [ajuste]=r.transform.suelas
     assert.ok(ajuste.dx>0&&ajuste.dx<.017*r.height)
   }else assert.equal(r.transform.suelas,undefined)
 })
}
