// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {dirigir,nivelar} from '../src/doblaje.js'
import {local} from '../src/reparto.js'
test('En la escena de grupo no se salta el cuadro de transición al hablar',()=>{
 const t={habla:151,entrada:2,fin:211,salida:400}
 assert.deepEqual([149,150,151,152].map(f=>local(t,f)),[46,47,48,49])
})
import {dictamen,riesgoCorporal,elegirRig} from '../src/supervision.js'
import {medirPinza,distanciaAsa,crucesAsa} from '../src/mano.js'
import {Vector3,Triangle} from 'three'
test('Detecta el paso del asa por una cara aunque los tres vértices se mantengan fuera',()=>{
 const t=new Triangle(new Vector3(-.12,0,0),new Vector3(.12,.15,0),new Vector3(.12,-.15,0))
 const datos=[{t,y0:-.15,y1:.15,z0:0,z1:0}]
 for(const v of [t.a,t.b,t.c])assert.ok(distanciaAsa(...v.toArray())>0)
 assert.equal(crucesAsa(datos,new Vector3()),1)
 assert.equal(crucesAsa(datos,new Vector3(0,0,.03)),0)
})
test('La caja distingue proximidad, contacto y penetración',()=>{
 assert.ok(distanciaAsa(0,0,0)<0)
 assert.equal(distanciaAsa(.0635,0,0),0)
 const c=new Vector3()
 const a=medirPinza([{id:'Thumb2',p:new Vector3(0,.007,0)},{id:'Index3',p:new Vector3(0,-.007,0)}],c)
 assert.deepEqual(a.dedos,['Thumb','Index'])
 assert.equal(a.penetran,0)
 assert.ok(a.normal*.68>9)
})
test('Falta de fuerza, anatomía y fricción no quedan ocultas por la silueta',()=>{
 const r=riesgoCorporal({anatomia:{valido:false,alertas:['Mano']}},{fisica:{viable:false,sinReparto:2},interaccion:{tipo:'llevar'}})
 assert.equal(r.causas.length,3)
 assert.equal(dictamen({movimiento:{},rig:{}}).estado,'revisar')
})
test('Compara dos esqueletos y conserva la variante anatómicamente válida',async()=>{
 const construir=async x=>({report:{anatomia:{valido:x}}})
 const interpretar=async r=>({report:{inspeccion:{intentos:[{causas:['Riesgo'],coste:r.report.anatomia.valido?1:45}],seleccion:0}}})
 const a=await elegirRig(construir,interpretar,true)
 assert.equal(a.control.seleccion,1)
 const b=await elegirRig(async x=>{if(x)throw Error('Sin perfil');return construir(x)},interpretar,true)
 assert.equal(b.control.seleccion,0)
 assert.equal(b.control.intentos[1].error,'Sin perfil')
 await assert.rejects(elegirRig(async()=>{throw Error('Error')},interpretar,true))
})
test('Dirección en dos idiomas con texto literal, rechazo de etiquetas y silencios',()=>{
 for(const lang of ['es','en']){
   const frase=lang==='es'?'¿Ves el faro?':'Can you see the light?'
   const p=dirigir({lang,frase})
   assert.equal(p.transcript[0].text,frase)
   assert.ok(p.transcript[0].end<p.seconds)
 }
 assert.throws(()=>dirigir({lang:'es',frase:'[otra voz]'}))
 assert.throws(()=>dirigir({lang:'es',frase:'Sí',segundos:27}))
 assert.throws(()=>nivelar(Buffer.alloc(24000)))
})
