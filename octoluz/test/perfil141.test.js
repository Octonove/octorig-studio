// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {casquetes} from '../src/sight-profile.js'
test('el testigo distingue el relieve de una esfera de una marca plana a igual color',()=>{
  const n=81,v={cols:n,rows:n,z:new Float32Array(n*n),rgb:new Uint8Array(3*n*n).fill(60),px:160}
  assert.deepEqual(casquetes(v,1),[])
  for(let i=0;i<n*n;i++){
    const r2=(i%n-40)**2+(Math.floor(i/n)-40)**2
    v.z[i]=Math.sqrt(Math.max(0,324-r2))/v.px
  }
  const p=casquetes(v,1)
  assert.equal(p.length,1)
  assert.deepEqual([p[0].x,p[0].y],[40,40])
  assert.ok(p[0].radio>9&&p[0].radio<=18)
})
