// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {arcoNecesario,comprobarPaso} from '../src/ajuste-031.js'
import {orientar,comprobarGuia} from '../src/guia-ia.js'
test('La cota de cierre sigue la superficie conservando resguardo a lo largo de la banda',()=>{
 for(const r of [.005,.03,.067]){
  const puntos=Array.from({length:41},(_,k)=>{const s=k/40;return {s,d:.02+4*s*(1-s)*r-.006-.009*(1-s*s)}})
  const arco=arcoNecesario(puntos,.02,.02,.075)
  assert.ok(arco>=r&&arco<=r+.0021)
  for(const {s,d} of puntos)assert.ok(.02+4*s*(1-s)*arco>=d+.006+.009*(1-s*s)-1e-8)
 }
})
test('El ajuste parcial de la apertura se mide contra la guía original',()=>{
 const boca={center:[0,.54,0],width:.13,height:.02,kind:'lips'}
 const cara={eyes:[{center:[-.15,.72,0]},{center:[.15,.72,0]}],mouths:[boca]}
 const consulta=Object.assign([null,null,[0,.48,0]],{amortiguar:true,apoyo:{ancho:.16,curva:.02,visibles:5}})
 const cambio=orientar(cara,consulta,{height:1,transform:{turnY:0,sourceUp:'+Y',sourceFront:'+Z',scale:1,origin:[0,0,0]}},true)
 assert.ok(Math.abs(comprobarGuia(cara,cambio,1)[2].despues-.0075)<1e-8)
 assert.equal(consulta[2][1],.48)
})
test('Rechazar reducción de avance, pérdida de apoyo o de reloj y saltos de rotación',()=>{
 const b={frames:120,fps:24,avance:1,fisica:{viable:true,sinReparto:0},maxAngulo:21}
 assert.deepEqual(comprobarPaso(b,b),[])
 assert.deepEqual(comprobarPaso(b,{...b,maxAngulo:22,fps:12,avance:.81,fisica:{viable:true,sinReparto:1}}),['avance','reloj','carga','articulación'])
})
