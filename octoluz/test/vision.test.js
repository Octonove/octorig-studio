// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {inferir,reconocer} from '../src/vision.js'
import {actuacion,faceControls} from '../src/face-voice.js'

test('inferencia HWIO de la red incluida frente a la convolución de referencia en PyTorch',()=>{
  const pred=inferir(Float32Array.from({length:112*112*4},(_,i)=>i%257/128-1))
  assert.equal(pred.length,28*28*7)
  const indices=[0,6,155,2890,3024,4100,5480]
  const referencia=[.00280495,.10543421,.00145541,-.02204756,-.00306082,-.58581471,.09155287]
  indices.forEach((p,i)=>assert(Math.abs(pred[p]-referencia[i])<.00002))
  assert.throws(()=>inferir(new Float32Array(2)),/112/)
})
test('un fondo sin rasgos no activa la aceptación por visión',()=>{
  const n=800*540
  const v=reconocer({cols:800,rows:540,rgb:Buffer.alloc(n*3,87),shade:new Float32Array(n).fill(.8)})
  assert.equal(v.ojos,false)
  assert.equal(v.labios,false)
})
test('cada cierre alcanza uno durante un fotograma y vuelve a cero, incluso con pausa al final',()=>{
  for(const fps of [15,24,25,30,60]){
    const {valores}=actuacion({duration:5,mouthCues:[{start:0,end:1,value:'D'},{start:1,end:1.26,value:'X'},{start:1.26,end:5,value:'F'}]},fps)
    const pesos=valores.filter((_,i)=>i%faceControls.length===faceControls.indexOf('Parpadeo'))
    assert.equal(pesos.filter(v=>v===1).length,2)
    assert.equal(pesos.at(-1),0)
    const corto=actuacion({duration:1,mouthCues:[{start:.82,end:1,value:'X'}]},fps)
    const c=corto.valores.filter((_,i)=>i%faceControls.length===6)
    assert.equal(Math.max(...c),1)
    assert.equal(c.at(-1),0)
  }
})
