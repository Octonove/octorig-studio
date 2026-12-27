// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {coserUV} from '../src/eye-seams.js'
import {mandibula,labios} from '../src/oral-tejido.js'

// Dos abanicos que comparten tres aristas y conservan sus atlas.
function islas({paso=0,sentido=1,cambioUV=true,aristas=3}={}){
  const pos=[],norm=[],uv=[],tri=[],grupos=[]
  for(let j=0;j<2;j++){
    const a=5*j
    for(let i=0;i<5;i++){
      pos.push(i===4?(j?1:-1):0,i===4?1.5:i,j*paso)
      norm.push(0,0,j?sentido:1)
      uv.push(cambioUV?j:0,i/5)
      grupos.push(a)
    }
    for(let k=0;k<aristas;k++)tri.push(a+k+j,a+k+1-j,a+4)
  }
  const copia=structuredClone({pos,norm,uv,tri})
  const n=coserUV(pos,tri,uv,norm,grupos)
  assert.deepEqual({pos,norm,uv,tri},copia)
  return n
}
test('La costura UV cambia la conectividad lógica sin tocar la malla',()=>{
  assert.equal(islas(),1)
})
test('No confundir con una pieza ocular separada o coincidente por azar',()=>{
  assert.equal(islas({paso:1e-8}),0)
  assert.equal(islas({sentido:-1}),0)
  assert.equal(islas({cambioUV:false}),0)
  assert.equal(islas({aristas:1}),0)
})
test('La rotación maxilar conserva el fulcro y deja los extremos del corte unidos',()=>{
  const m={center:[0,0,0],width:1,evidence:{semantic:'borde maxilar'}}
  const giro=mandibula(m,[0,.41,-1.12],1.2)
  assert.ok(giro.flat().every(x=>x===0))
  const incisor=mandibula(m,[0,0,0],1.2)
  assert.ok(incisor[0][1]<0)
  for(const x of [-.5,.5]){
    const superior=labios(m,[x,0,0],1,1.2),inferior=labios(m,[x,0,0],-1,1.2)
    assert.ok(superior.flat().every((v,k)=>v===inferior.flat()[k]))
  }
})
