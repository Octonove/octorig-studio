// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {requiereVariable,contrastar} from '../src/face-adaptive.js'
const ojos=[-.13,.13].map(x=>({covered:true,center:[x,.14,0],width:.09,height:.023}))
const boca={center:[0,-.08,0],width:.19,height:.04}
const p={eyes:ojos,mouths:[boca]}
const confirmado=o=>({...o,confidence:.62,votes:4})
test('un arco sin confirmación no bloquea la detección de ojos abiertos',()=>{
 const cmp=contrastar(p,{span:1,eyes:ojos.map(confirmado),mouths:[confirmado(boca)]})
 assert.equal(cmp.eyes.length,0)
 assert.equal(requiereVariable(p,cmp,false),false)
})
test('el testigo distingue pliegues verificados y se respeta el cierre de origen',()=>{
 const cmp=contrastar(p,{span:1,eyes:ojos.map(o=>({...confirmado(o),source:'pliegue'})),mouths:[confirmado(boca)]})
 assert.equal(cmp.eyes.length,2)
 assert.equal(requiereVariable(p,cmp,true),true)
})

