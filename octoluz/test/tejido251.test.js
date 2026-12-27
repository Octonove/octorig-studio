// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {coserFondo} from '../src/oral-tejido.js'
import {vincularManga} from '../src/manga.js'
test('La costura interior no modifica la superficie ni conecta dos bocas separadas',()=>{
 const ids=[0,1,2,3,4],filas=new Map(ids.map(i=>[i,Array.from({length:15},(_,j)=>15*i+j)]))
 const tri=[],P=[-.35,0,0,-.2,0,0,-.1,0,0,.1,0,0,.42,0,0]
 assert.equal(coserFondo([[[0],[1]],[[2],[3]]],filas,ids,P,0,1,tri),1)
 assert.equal(tri.length,48)
 assert.ok(tri.every(i=>i%15>=3&&i%15<=11&&[1,2].includes(Math.floor(i/15))))
})
test('Una manga deformada por el pecho vuelve al brazo sin arrastrar el tronco',()=>{
 const j=[{name:'Spine2',position:[0,.75,0]},{name:'LeftArm',position:[.1,.78,0]},{name:'LeftForeArm',position:[.23,.7,0]}]
 const p=[0,.75,0,...Array(9).fill([.18,.73,0]).flat()]
 const indices=new Uint8Array(40),weights=Float32Array.from(indices,(_,i)=>+(i%4===0))
 assert.equal(vincularManga(p.slice(0,12),1,j,{weights,indices}).length,0)
 const r=vincularManga(p,1,j,{indices,weights})
 assert.equal(r[0].fuera,9)
 assert.equal(indices[0],0);assert.equal(indices[4],1)
 assert.equal(weights.reduce((a,b)=>a+b),10)
 assert.equal(vincularManga(p,1,j,{weights,indices}).length,0)
})
