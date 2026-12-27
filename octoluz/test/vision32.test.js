import test from 'node:test'
import assert from 'node:assert/strict'
import {reforzarApertura,decidirRodaje,fiable,redirigir} from '../src/vision32.js'
const buena={muestras:20,aceptados:21,ventana:23,seguimiento:true,correlacion:.72,desfaseSeis:.32,desfaseMenosSeis:.15}
const mala={...buena,seguimiento:false,correlacion:.1}
test('El contraste respeta los cierres y conserva el orden de las aperturas',()=>{
 assert.equal(reforzarApertura(0),0);assert.equal(reforzarApertura(1),1)
 for(let i=1;i<=200;i++)assert.ok(reforzarApertura(i/200)>reforzarApertura((i-1)/200))
 assert.throws(()=>reforzarApertura(NaN))
})
test('El segundo render necesita suficientes intervalos, cobertura y ventaja',()=>{
 assert.equal(decidirRodaje(mala,buena).elegir,'propuesta')
 for(const caso of [mala,undefined,{...buena,muestras:16},{...buena,desfaseSeis:.64},{...buena,aceptados:2}]){
  assert.equal(decidirRodaje(mala,caso).elegir,'base')
 }
 assert.equal(decidirRodaje(buena,buena).elegir,'base')
 assert.equal(fiable({...buena,correlacion:NaN}),false)
})
test('No traslada una corrección de un clip a otro',()=>{
 assert.throws(()=>redirigir({bytes:Buffer.from('x'),report:{cara:{}}},'a'.repeat(64)),/inspeccionado/)
})
