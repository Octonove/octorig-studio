// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {crewScore,crewClip,serialize,capture,roles} from '../src/crew.js'
import {unpack} from '../src/motion-glb.js'
import {rigBody} from '../src/body.js'
import {original} from './humanoide.mjs'
test('apoyos en coordenadas de la cubierta, entradas escalonadas y prismáticos rígidos',()=>{
  for(const opts of [{fps:24,sea:1,alarm:2.6},{fps:60,sea:0,alarm:3.5}]){
    const sc=crewScore(opts)
    assert.equal(sc.shots.length,5)
    assert.equal(sc.events.filter(e=>e.type==='boot').length,20)
    const land=roles.slice(1).map(role=>sc.events.find(e=>e.role===role).t)
    assert.ok(land[0]<land[1])
    for(const a of sc.actors)for(const [k,f] of a.frames.entries()){
      for(const i of [0,1]){
        if(f.support[i]&&a.frames[k-1]?.support[i])assert.deepEqual(f.feet[i],a.frames[k-1].feet[i])
        if(f.gear)assert.ok(Math.abs(Math.hypot(...f.hands[0].map((x,j)=>x-f.hands[1][j]))-.228)<1e-6)
      }
    }
    assert.ok(sc.actors.every(a=>a.frames.some(f=>f.duck>.95)))
    assert.equal(sc.deck.length,12*sc.fps+1)
    assert.ok(!serialize(sc).includes('null,null'))
  }
})
test('un BVH modifica la actuación sin desplazar los pies',()=>{
  const text=['HIERARCHY','ROOT Spine','{','OFFSET 0 0 0','CHANNELS 6 Xposition Yposition Zposition Xrotation Yrotation Zrotation','End Site','{','OFFSET 0 1 0','}','}','MOTION','Frames: 3','Frame Time: 0.1','0 0 0 0 0 0','2 0 0 20 0 0','4 0 0 0 0 0'].join('\n')
  const run=capture(text)
  assert.ok(run(.5)[0]>.3)
  const a=crewScore().actors[1].frames,b=crewScore({run,dodge:run}).actors[1].frames
  assert.deepEqual(a.map(f=>f.feet),b.map(f=>f.feet))
  assert.ok(a.some((f,k)=>f.lean!==b[k].lean))
  assert.throws(()=>capture('not BVH'))
  assert.throws(()=>crewScore({sea:Infinity}))
})
test('tres papeles exportables con raíz móvil, sin pérdidas de apoyo ni giros bruscos',async()=>{
  const rig=await rigBody(original({uv:true}),{height:1.75,up:'auto',front:'auto'})
  const score=crewScore()
  for(const role of roles){
    const {glb,clip}=crewClip(rig.bytes,score,role),{doc}=unpack(glb)
    const root=doc.scenes[doc.scene??0].nodes[0]
    assert.equal(doc.nodes[root].name,'Moving deck')
    assert.equal(doc.animations.at(-1).channels.filter(c=>c.target.node===root).length,2)
    assert.equal(clip.samples,289)
    console.log(role,clip.maxAngle,clip.maxFootError)
    assert.ok(clip.maxFootError<.0001)
    assert.ok(clip.maxAngle<30)
    assert.throws(()=>crewClip(glb,score,role))
  }
})
