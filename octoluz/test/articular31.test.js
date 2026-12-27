// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {articular} from '../src/articular-031.js'
test('La articulación anticipa la vocal sin abrir pausas, borrar la bilabial ni desplazar el reloj',()=>{
 const v=[0,.41,1,.08,0,.68,0].flatMap((a,i)=>[a,0,i===2?1:0,0,0])
 articular(v,5,24,new Set([3]))
 assert.equal(v.length,35)
 assert.ok(v[10]<1&&v[10]>.85&&v[7]>0)
 assert.deepEqual([v[0],v[15],v[20],v[30]],[0,.08,0,0])
})
