// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {bordeInferior} from '../src/skull.js'

function costura(relieve,contraste,radio=18){
 const marco={point:(x,y)=>[x,y,y>=40?1-relieve:1],px:100}
 const brillo=(x,y)=>y>=40?140-contraste:140
 const piel=(x,y)=>Math.abs(x-53)<=radio&&y<50
 return bordeInferior(marco,brillo,50,0,50,100,1,piel)
}
test('El labio en escorzo exige profundidad, pigmento y extensión transversal',()=>{
 const q=costura(.07,46)
 assert.ok(q.votos>=8)
 assert.equal(q.centro[0],53)
 assert.ok(Math.abs(q.centro[1]-40)<=1)
 assert.equal(q.fuerza,46)
})
test('Una raya, un borde sin pigmento o el fondo tras el mentón no dan una boca',()=>{
 assert.equal(costura(0,49),undefined)
 assert.equal(costura(.09,0),undefined)
 assert.equal(costura(.8,49),undefined)
 assert.equal(costura(.09,49,2),undefined)
})
