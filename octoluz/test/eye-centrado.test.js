// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {centrarIris} from '../src/eye-centrado.js'

// Superficie plana sintética. La textura distingue la ceja horizontal,
// la pupila con esclerótica y la sombra de la cuenca inferior.
function escena(alturas){
  const datos={POSITION:{a:[-2,-1,0,2,-1,0,2,1,0,-2,1,0]},
    TEXCOORD_0:{a:[0,1,1,1,1,0,0,0]}}
  const indices=[0,1,2,0,2,3],mapa={w:320,h:160,pixels:Buffer.alloc(320*160*3)}
  const ojos=[-1,1].map(x=>({center:[x,0,0],width:1,height:.4,evidence:{semantic:'iris'},
    upper:[.2],lower:[-.2]}))
  for(let j=0;j<160;j++)for(let i=0;i<320;i++){
    const x=i%160-80,y=j-80+80*alturas[Number(i>=160)]
    let c=[172,116,91]
    if(Math.abs(x)<40&&Math.abs(y+24)<5)c=[44,36,26]
    if((x/36)**2+(y/13)**2<1)c=Math.hypot(x,y)<15?[33,24,16]:[185,180,177]
    mapa.pixels.set(c,3*(320*j+i))
  }
  return [datos,indices,mapa,ojos]
}

test('La pareja con esclerótica corrige una sombra inferior sin alterar la malla',()=>{
  const entrada=escena([.4,.375]),antes=structuredClone(entrada[0]),ojos=entrada[3]
  assert.equal(centrarIris(...entrada),true)
  assert.deepEqual(entrada[0],antes)
  for(const [i,o] of ojos.entries()){
    assert.ok(Math.abs(o.center[1]-[.4,.375][i])<.08)
    assert.equal(o.center[2],0)
    assert.ok(Math.abs(o.upper[0]-o.lower[0]-.4)<1e-8)
  }
  assert.equal(centrarIris(...entrada),false)
})

test('No mover ojos centrados ni señales unilaterales, opuestas o tapadas',()=>{
  for(const alturas of [[0,0],[.4,2],[.4,-.4],[2,2]]){
    const entrada=escena(alturas),antes=structuredClone(entrada[3])
    assert.equal(centrarIris(...entrada),false)
    assert.deepEqual(entrada[3],antes)
  }
  const entrada=escena([.4,.4])
  entrada[3][0].covered=true
  assert.equal(centrarIris(...entrada),false)
})

test('En una cara humana cada ojo va a su iris y el que no se distingue sigue la altura del otro',()=>{
  for(const [alturas,esperado] of [[[-.1,-.22],[-.1,-.22]],[[-.15,2],[-.15,-.15]]]){
    const entrada=escena(alturas),ojos=entrada[3]
    for(const o of ojos)o.evidence.completo=true
    assert.equal(centrarIris(...entrada),true)
    for(const [i,o] of ojos.entries())assert.ok(Math.abs(o.center[1]-esperado[i])<.06,o.center[1]+' en vez de '+esperado[i])
  }
  const vacia=escena([2,2])
  for(const o of vacia[3])o.evidence.completo=true
  assert.equal(centrarIris(...vacia),false)
})
