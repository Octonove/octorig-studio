// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {rutaGlobo} from '../src/aerodromo.js'
import {cicloQ} from '../src/quad-cycle.js'
test('Aproximación sincronizada con el último turno de voz',()=>{
 const t=[{}, {habla:109},{},{fin:270}]
 assert.deepEqual(rutaGlobo(t,0),[14.2,4.27,-13])
 assert.ok(rutaGlobo(t,150)[0]>rutaGlobo(t,250)[0])
 assert.equal(rutaGlobo(t,288)[0],rutaGlobo(t,321)[0])
 assert.equal(rutaGlobo(t,288)[2],-6)
})
test('El trote activa la flexión en diagonales con ventana limitada',()=>{
 const patas=Array.from({length:4},(_,i)=>({cadena:[{rest:{y:.63}},null,null,{rest:{y:.05,z:i%2?.5:-.5}}],ancho:.08,largoZ:.12}))
 const c=cicloQ({h:1,patas},{accion:'correr',fps:24,frames:139,inicioVoz:48,finVoz:91})
 assert.ok(c.flexion>0 && c.activo>0 && c.activo<=1)
 assert.deepEqual(c.fase,[0,.5,.5,0])
 assert.ok(c.paso<.58 && c.altura>0)
})
