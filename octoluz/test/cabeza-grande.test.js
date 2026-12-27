// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {SphereGeometry} from 'three'
import {separarCabeza} from '../src/cabeza-grande.js'

// Mascota de altura 1: cuello estrecho a .75 y cabeza ancha que empieza en .76.
function mascota(cuello,{brazo=false}={}){
  const p=[],tri=[]
  const esfera=(x,y,z,rx,ry,rz)=>{
    const g=new SphereGeometry(1,40,60).scale(rx,ry,rz).translate(x,y,z),n=p.length/3
    p.push(...g.getAttribute('position').array);tri.push(...[...g.index.array].map(i=>i+n))
  }
  esfera(0,.60,0,.10,.16,.08);esfera(0,.75,0,.035,.06,.035);esfera(0,.88,0,.12,.12,.11)
  if(brazo)esfera(.27,.82,0,.03,.10,.03)
  const joints=[['Neck',[0,cuello,0]],['Head',[0,cuello+.04,0]],['LeftArm',[.08,.74,0]],['RightArm',[-.08,.74,0]]].map(([name,position])=>({name,position}))
  const n=p.length/3,indices=new Uint8Array(4*n),weights=new Float32Array(4*n)
  for(let i=0;i<n;i++){indices[4*i]=2;indices[4*i+1]=1;weights[4*i]=.6;weights[4*i+1]=.4}
  return {p:Float64Array.from(p),T:Uint32Array.from(tri),joints,piel:{indices,weights}}
}
const peso=({piel:{indices,weights}},i,hueso)=>[0,1,2,3].reduce((s,k)=>s+(indices[4*i+k]===hueso?weights[4*i+k]:0),0)

test('Una cabeza grande se mueve entera con su hueso y el cuello baja a su sitio',()=>{
  const m=mascota(.80,{brazo:true}),r=separarCabeza(m.p,1,m.T,m.joints,m.piel)
  assert.ok(Math.abs(r.altura-.75)<=.02)
  for(let i=0;i<m.p.length/3;i++){
    const [x,y]=[m.p[3*i],m.p[3*i+1]]
    assert.ok(Math.abs([0,1,2,3].reduce((s,k)=>s+m.piel.weights[4*i+k],0)-1)<1e-6)
    if(x>.2||y<.70)assert.ok(peso(m,i,1)<.41,'El brazo levantado y el cuerpo conservan su reparto')
    else if(y>.80)assert.ok(peso(m,i,1)>.999)
  }
  assert.ok(m.joints[0].position[1]<r.altura&&m.joints[1].position[1]>r.altura)
})
test('Un cuello bien colocado no se toca',()=>{
  const m=mascota(.755),antes=m.piel.weights.slice()
  assert.equal(separarCabeza(m.p,1,m.T,m.joints,m.piel),null)
  assert.deepEqual(m.piel.weights,antes)
})
