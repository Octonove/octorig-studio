// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {puntuacion,seleccionar} from '../src/semantic-filter.js'
import {contrastar} from '../src/face-adaptive.js'
const p={semanticScore:.26,confidence:.62,scales:1,votes:4,width:.1,center:[0,0,0]}
test('los máximos débiles requieren varias observaciones de la red frontal',()=>{
 const red={span:1,eyes:[p,{...p,source:'perfil',votes:40},{...p,votes:2},{...p,semanticScore:.15}],mouths:[]}
 const f=seleccionar(red)
 assert.equal(f.eyes.length,1)
 assert.equal(f.eyes[0].uncertain,true)
 assert.equal(red.eyes.length,4)
 assert.ok(!p.uncertain)
})
test('un testigo descartado por la evidencia visual no confirma un ojo',()=>{
 const red={span:1,eyes:[{...p,semanticScore:.1}],mouths:[]}
 assert.equal(contrastar({eyes:[p],mouths:[]},seleccionar(red)).eyes.length,0)
})
test('el filtro rechaza valores no finitos y vectores incompletos',()=>{
 assert.throws(()=>puntuacion([1]))
 assert.throws(()=>puntuacion(Array(70).fill(NaN)))
 const s=puntuacion(Array(70).fill(0))
 assert.ok(s>=0&&s<=1)
})
test('no se limita a caras bilaterales ni se mezclan las clases',()=>{
 const punto={...p,semanticScore:.78}
 const red=seleccionar({span:1,eyes:Array(7).fill(punto),mouths:Array(4).fill(punto)})
 assert.equal(red.eyes.length,7)
 assert.equal(red.mouths.length,4)
})
