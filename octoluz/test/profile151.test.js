// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {perfilAnimal} from '../src/semantic-profile.js'

// Cabeza paramétrica con ojos parcialmente embebidos y un hocico continuo.
// Cambiar la línea de cierre altera únicamente el albedo local.
function rostro({ranura=false,estrecho=false,ocultar=false}={}){
  const pos=[],color=[],tri=[]
  function pieza(cx,cy,cz,a,b,c,pintar){
    const n=72,m=84
    for(let i=0;i<=m;i++)for(let j=0;j<n;j++){
      const v=Math.PI*i/m,u=2*Math.PI*j/n,k=pos.length/3
      const x=cx+a*Math.cos(u)*Math.sin(v),y=cy+b*Math.cos(v),z=cz+c*Math.sin(u)*Math.sin(v)
      pos.push(2+1.4*x,3+1.4*y,1.4*z-.4)
      color.push(...pintar(x,y,z).map(q=>(q/255)**2.2))
      const q=j===n-1?k-j:k+1
      if(i)tri.push(k-n,q-n,k,q-n,q,k)
    }
  }
  pieza(0,0,0,.54,.47,.30,()=>[177,118,92])
  for(const s of [-1,1]){
    if(ocultar&&s>0)continue
    pieza(.355*s,.13,.20,.044,.044,.044,()=>[28,21,32])
  }
  pieza(0,-.08,.386,.268,estrecho ? .044 : .20,.366,
    (x,y)=>ranura&&Math.abs(y+.205-.31*x*x)<.009 ? [21,15,17] : [144,103,87])
  return {pos,tri,color,stride:3}
}

test('El frontal y los dos perfiles confirman globos con posición y escala originales',()=>{
  const r=perfilAnimal(rostro())
  assert.equal(r.eyes.length,2)
  for(const [i,o] of r.eyes.entries()){
    const s=i===0?-1:1
    assert.ok(o.evidence.lateral&&o.evidence.yaw*s>0)
    assert.ok(Math.abs(o.center[0]-2-1.4*s*.355)<.07)
    assert.ok(Math.abs(o.center[1]-3-1.4*.13)<.036)
    assert.ok(o.width>.06&&o.width<.17)
  }
  assert.equal(r.mouths.length,1)
  assert.ok(r.mouths[0].evidence.estimated)
  assert.equal(r.mouths[0].evidence.sections,0)
  assert.ok(r.issues.length)
})

test('Un surco continuo bajo el hocico se distingue de la silueta',()=>{
  const r=perfilAnimal(rostro({ranura:true}))
  const [m]=r.mouths
  assert.equal(m.kind,'jaw')
  assert.equal(m.evidence.estimated,false)
  assert.ok(m.evidence.sections>=7)
  assert.ok(Math.abs(m.center[1]-3+1.4*.205)<.022)
})

test('Un ojo ausente no se rellena por simetría y un saliente fino no prueba hocico',()=>{
  assert.equal(perfilAnimal(rostro({ocultar:true})),null)
  assert.equal(perfilAnimal(rostro({estrecho:true})),null)
  assert.equal(perfilAnimal({pos:[1,1,1],tri:[]}),null)
})
