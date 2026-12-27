// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {clasificar,paleta} from '../src/face-segment.js'
import {orcFaceProfile,rigFace} from '../src/face.js'

test('El mapa conserva la silueta y distingue iris, esclerótica y boca en el mismo recorte',()=>{
  const n=448,rgb=Buffer.alloc(n*n*3),z=new Float32Array(n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let c=[205,149,111]
    const u=Math.abs(x-224)
    if(u>193)z[y*n+x]=-Infinity
    if(((u-80)/44)**2+((y-136)/26)**2<1)c=[245,244,235]
    if((u-80)**2+(y-136)**2<22**2)c=[34,48,75]
    if((u/77)**2+((y-279)/21)**2<1)c=[148,47,63]
    if((u/68)**2+((y-279)/13)**2<1)c=[36,14,24]
    rgb.set(c,3*(y*n+x))
  }
  const m=clasificar({rgb,z},279)
  assert.equal(paleta.length,11)
  assert.equal(m.length,n*n)
  assert.equal(m[136*n],0)
  for(const s of [-1,1]){
    assert.equal(m[136*n+224+s*80],3)
    assert.equal(m[136*n+224+s*112],2)
  }
  assert.equal(m[279*n+224],8)
})
test('El rig rechaza órbitas duplicadas y curvas de boca incompletas antes de leer el GLB',async()=>{
  const eye=side=>({side,covered:false,center:[side*.04,1.97,.118],width:.04,height:.03})
  const validar=(eyes,contact)=>rigFace(null,{profile:{...orcFaceProfile,auto:true,mouthWidth:.048,regions:{eyes,mouth:{excursion:.82,contact}}}})
  await assert.rejects(validar([eye(-1),eye(-1)]),/Regiones oculares/)
  await assert.rejects(validar([eye(-1),eye(1)],[1.89]),/Contorno de boca/)
})
