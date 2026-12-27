// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {unificarPliegues} from '../src/quad-fit.js'
test('La transferencia de carga en aristas cortas respeta hojas separadas',()=>{
 const P=[[0,0,0],[.001,0,0],[.0005,0,0],[.02,0,0]]
 const ids=new Uint8Array([0,0,0,0,1,0,0,0,2,0,0,0,3,0,0,0])
 const pesos=new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0])
 unificarPliegues(P,new Map([[0,[1]],[1,[0,3]],[3,[1]]]),ids,pesos)
 assert.deepEqual([...pesos],[.5,.5,0,0,.5,.5,0,0,1,0,0,0,1,0,0,0])
 assert.deepEqual([...ids],[0,1,0,0,0,1,0,0,2,0,0,0,3,0,0,0])
})
