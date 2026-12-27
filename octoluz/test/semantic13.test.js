// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {detectarOrganos} from '../src/face-organs.js'

// Una sola malla, sin UV, identificadores ni componentes independientes.
// Cada región se define en el plano x,y de la malla, con y hacia arriba.
function superficie(trazos){
  const n=320,pos=[],tri=[],color=[]
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const x=i/n,y=j/n,k=i+j*(n+1)
    let c=[129,168,173],z=0
    for(const [tipo,cx,cy,rx,ry=rx] of trazos){
      const u=(x-cx)/rx,t=(y-cy)/ry,r=Math.hypot(u,t)
      if(r>=1)continue
      if(tipo==='ojo'||tipo==='insignia'){
        c=r<.36?[10,13,22]:r<.77?[27,103,143]:[239,247,240]
        if(tipo==='ojo'){
          z+=rx*.57*(1-r*r)
          if(Math.hypot(u+.16,t-.15)<.1)c=[255,255,255]
        }
      }else if(tipo==='iris'){
        z+=rx*.48*(1-r*r)
        c=r<.46?[7,12,22]:r<.86?[225,151,35]:[19,12,8]
      }else if(tipo==='pico'){
        z+=rx*2.35*(1-r)
        c=[38,46,53]
      }else if(tipo==='radial'){
        c=r<.72?[26,15,28]:[237,195,132]
        z-=rx*.76*Math.max(0,1-r/.84)
      }else if(tipo==='labios'){
        z-=rx*.28*(1-r*r)
        c=[27,13,27]
      }else if(tipo==='pluma'){
        c=Math.sin(6*u-5*Math.abs(t))>0?[54,29,18]:[209,177,128]
      }else c=[19,13,21]
    }
    pos.push(x,y,z)
    color.push(...c.map(t=>(t/255)**2.2))
    if(i&&j)tri.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
  }
  return {pos,tri,color,stride:3}
}

const cerca=(o,x,y)=>assert.ok(Math.hypot(o.center[0]-x,o.center[1]-y)<.018,JSON.stringify(o))

test('La depresión local conserva dos bocas profundas bajo un globo grande',()=>{
  const r=detectarOrganos(superficie([['ojo',.42,.65,.14],['labios',.26,.422,.102,.033],['labios',.58,.398,.109,.032]]))
  assert.equal(r.eyes.length,1)
  assert.equal(r.mouths.length,2)
  cerca(r.eyes[0],.42,.65)
  cerca(r.mouths[0],.26,.422)
  cerca(r.mouths[1],.58,.398)
  assert.ok(r.mouths.every(m=>m.evidence.recess>.4&&m.kind==='lips'))
})

test('Una garganta circular no suprime la segunda ni la hendidura lateral',()=>{
  const r=detectarOrganos(superficie([['ojo',.49,.72,.101],['radial',.27,.495,.09],
    ['radial',.48,.422,.084],['labios',.687,.474,.083,.019]]))
  assert.equal(r.eyes.length,1)
  assert.deepEqual(r.mouths.map(m=>m.kind),['radial','radial','lips'])
  cerca(r.mouths[0],.27,.495)
  cerca(r.mouths[1],.48,.422)
  cerca(r.mouths[2],.687,.474)
  assert.ok(r.mouths.slice(0,2).every(m=>m.evidence.recess>.65&&m.radius>0))
})

test('Distingue iris sin blanco y pico vertical entre marcas de plumaje',()=>{
  const r=detectarOrganos(superficie([['iris',.334,.64,.084],['iris',.696,.63,.079],
    ['pico',.508,.436,.05,.118],['pluma',.37,.838,.065,.09],['pluma',.635,.81,.053,.085]]))
  assert.equal(r.eyes.length,2)
  assert.ok(r.eyes.every(o=>o.evidence.semantic==='iris'&&o.evidence.iris>.65))
  cerca(r.eyes[0],.334,.64)
  cerca(r.eyes[1],.696,.63)
  assert.equal(r.mouths.length,1)
  assert.equal(r.mouths[0].kind,'beak')
  assert.equal(r.mouths[0].evidence.axis,'vertical')
  cerca(r.mouths[0],.508,.436)
})

test('La repetición de manchas e insignias planas no justifica una cara',()=>{
  const g=superficie([['insignia',.29,.71,.083],['insignia',.704,.72,.086],
    ['pluma',.49,.697,.082,.14],['mancha',.355,.5,.058],['mancha',.646,.515,.047],
    ['labios',.49,.325,.147,.025]])
  const r=detectarOrganos(g)
  assert.deepEqual([r.eyes,r.mouths,r.confidence],[[],[],0])
})

test('No exige pares ni un radio compartido y mantiene el resultado determinista',()=>{
  const g=superficie([['ojo',.195,.584,.038],['ojo',.467,.707,.121],['ojo',.711,.648,.062],
    ['labios',.427,.391,.12,.018],['mancha',.81,.81,.051]])
  const r=detectarOrganos(g)
  assert.deepEqual(detectarOrganos(g),r)
  assert.equal(r.eyes.length,3)
  assert.equal(r.mouths.length,1)
  cerca(r.eyes[0],.195,.584)
  cerca(r.eyes[1],.467,.707)
  cerca(r.eyes[2],.711,.648)
  assert.ok(r.eyes[0].width<.42*r.eyes[1].width)
})
