// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {apendice} from '../src/quad-fit.js'
test('La punta de la cola y un casco vecino conservan destinos distintos incluso con costuras UV',()=>{
 const m={tras:0,altura:.8},patas=[{puntos:[[.07,.08,-.06]]},{puntos:[[-.08,.08,-.03]]}]
 const v=[[.04,.02,-.08],[.06,.02,-.08],[.06,.02,-.06],[.06,.02,-.06],[.04,.02,-.06],[.04,.02,-.08]]
 const cola=[[.05,.17,-.27],[.05,.18,-.25],[.03,.21,-.24],[.03,.21,-.24],[.04,.19,-.25],[.05,.17,-.27]]
 const P=v.concat(cola)
 const a=apendice(P,P.map((_,i)=>i),m,patas,[1,2,3])
 assert.deepEqual([...a],Array(6).fill(-1).concat(Array(6).fill(1)))
 assert.ok(apendice(P,P.map((_,i)=>i),m,patas,[]).every(x=>x===0))
})
