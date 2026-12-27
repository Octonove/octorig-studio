// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {segmentoCruce3D,resolverContactos} from '../src/contacto-3d.js'

const a=[[0,0,0],[4,0,0],[0,4,0]]
const b=[[1,1,-1],[1,1,1],[1,3,1]]

test('Dos caras oblicuas se cortan en un segmento de un milímetro',()=>{
 assert.equal(segmentoCruce3D(a,b),1)
 assert.equal(segmentoCruce3D(b,a),1)
 const girar=t=>t.map(([x,y,z])=>[.6*x-.8*z+9,y-3,.8*x+.6*z-7])
 assert.ok(Math.abs(segmentoCruce3D(girar(a),girar(b))-1)<1e-10)
})
test('Separación en profundidad pese a solape frontal y vertical',()=>{
 assert.equal(segmentoCruce3D(a,b.map(([x,y,z])=>[x,y,z+1.1])),0)
})
test('Se distinguen tangencia, arista soldada, coplanaridad y degeneración',()=>{
 assert.equal(segmentoCruce3D(a,[[1,1,0],[1,1,1],[1,3,1]]),0)
 assert.equal(segmentoCruce3D(a,[a[0],a[1],[1,1,1]]),0)
 assert.equal(segmentoCruce3D(a,a),0)
 assert.equal(segmentoCruce3D(a,[b[0],b[1],b[1]]),0)
})
test('Contacto de duración inferior a un intervalo de claves',()=>{
 const mover=dz=>b.map(([x,y,z])=>[x,y,z+dz])
 assert.deepEqual([-2,0,2].map(z=>segmentoCruce3D(a,mover(z))),[0,1,0])
})
test('El umbral de las secciones se expresa en milímetros',()=>{
 assert.equal(segmentoCruce3D(a,b.map(([x,y,z])=>[x,y,z*.00005])),0)
 assert.equal(segmentoCruce3D(a,b.map(([x,y,z])=>[x,y,z*.0002])),1)
})
test('Se rechazan entradas sin medición válida',()=>{
 assert.throws(()=>segmentoCruce3D(a,[[NaN,0,0],...b.slice(1)]),/puntos/)
 assert.throws(()=>resolverContactos([]),/GLB/)
 assert.throws(()=>resolverContactos([Buffer.alloc(64)]),/GLB/)
})
