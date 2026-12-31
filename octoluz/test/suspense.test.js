// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {partitura,foley,actuar,suspense} from '../src/suspense.js'
import {rigBody} from '../src/body.js'
import {unpack,makeWriter} from '../src/motion-glb.js'
import {original} from './humanoide.mjs'

test('respiración, silencio e impacto comparten tiempo incluso al retrasar el susto',()=>{
  for(const beat of [3,4,7.5,12]){
    const score=partitura(beat),wav=foley(score)
    assert.equal(wav.length,44+(beat+3)*48000)
    assert.equal(wav.readUInt32LE(24),24000)
    const peak=(a,b)=>{
      let p=0
      for(let i=Math.round(a*24000);i<Math.round(b*24000);i++)
        p=Math.max(p,Math.abs(wav.readInt16LE(44+2*i)))
      return p
    }
    assert(peak(.1,.3*beat)>200)
    assert.equal(peak(beat-.35,beat-.01),0)
    assert(peak(beat,beat+.12)>3500)
    assert.equal(score.at(beat-.35).air,.69)
    assert(score.at(beat-1.28).eye>score.at(beat-1.28).watch)
    assert(score.at(beat+.05).shock>score.at(beat+.05).recoil)
    const f=actuar(score,beat+.17).hands[1].falanges
    assert(f.Pinky[1]>f.Index[1]+15)
    assert.equal(score.at(beat-.01).change,0)
    assert.equal(score.at(beat+.4).change,1)
  }
  const still=partitura(4,1,[[0,.5],[3,.5]])
  assert.equal(foley(still).subarray(44,44+48000*3).some(Boolean),false)
  for(const bad of [[],[[1,.2],[2,.1]],[[0,0],[.01,1]],[[0,0],[2,1.3]],[[0,0],[8,1]]])
    assert.throws(()=>partitura(4,1,bad))
  for(const x of [2.9,12.1,NaN])assert.throws(()=>partitura(x))
  assert.throws(()=>partitura(4,Infinity))
})

test('conserva clips y geometría, usa un morph existente, valida límites y evita duplicados',async()=>{
  const rig=await rigBody(original({uv:true}),{height:1.75,up:'auto',front:'auto'})
  const asset=unpack(rig.bytes),writer=makeWriter(asset)
  writer.clip('before',[0,1],[{node:asset.doc.skins[0].joints[0],path:'rotation',values:[0,0,0,1,0,0,0,1]}])
  const m=asset.doc.meshes[0]
  m.extras={...m.extras,targetNames:['hiddenEye']}
  for(const p of m.primitives)p.targets=[{POSITION:p.attributes.POSITION}]
  const src=writer.finish()
  const {glb,wav,timing,clip}=suspense(src,{reveal:3.333,intensity:.65,morph:'hiddenEye'})
  const {doc,bin}=unpack(glb),a=doc.animations.at(-1)
  assert.deepEqual(doc.animations.map(a=>a.name),['before','suspense'])
  assert.deepEqual(doc.animations[0],unpack(src).doc.animations[0])
  assert.deepEqual(doc.meshes,unpack(src).doc.meshes)
  assert.equal(clip.samples,timing.frames.length)
  assert.equal(clip.samples-1,(wav.length-44)/2000)
  assert(clip.maxFootError<.0001)
  assert(clip.maxAngle<25)
  const weights=a.channels.find(c=>c.target.path==='weights')
  const acc=doc.accessors[a.samplers[weights.sampler].output]
  const offset=doc.bufferViews[acc.bufferView].byteOffset
  assert.equal(acc.type,'SCALAR')
  assert.equal(bin.readFloatLE(offset+80*4),0)
  assert.equal(bin.readFloatLE(offset+91*4),1)
  assert.throws(()=>suspense(glb),/already exists/)
  assert.throws(()=>suspense(src,{morph:'missing'}),/exactly one/)
  assert.throws(()=>suspense(src,{reveal:0}))
})
