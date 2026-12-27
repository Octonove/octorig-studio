import {test} from 'node:test'
import assert from 'node:assert/strict'
import {animateBody,actionNames,animateProfile,retargetBody} from '../src/motion.js'
import {makeWriter,unpack} from '../src/motion-glb.js'

function synthetic(scale=1){
  const nodes=[],ids=new Map()
  function joint(name,parent,x,y,z){
    if(parent)nodes[ids.get(parent)].children.push(nodes.length)
    ids.set(name,nodes.length)
    nodes.push({name,translation:[x*scale,y*scale,z*scale],children:[]})
  }
  joint('Hips',null,0,1.1,0)
  joint('Spine','Hips',0,.12,0)
  joint('Spine1','Spine',0,.17,0)
  joint('Spine2','Spine1',0,.16,0)
  joint('Neck','Spine2',0,.17,0)
  joint('Head','Neck',0,.12,.02)
  for(const [side,s] of [['Left',1],['Right',-1]]){
    joint(side+'Shoulder','Spine2',.11*s,.07,0)
    joint(side+'Arm',side+'Shoulder',.18*s,-.03,0)
    joint(side+'ForeArm',side+'Arm',.14*s,-.27,-.015)
    joint(side+'Hand',side+'ForeArm',.18*s,-.26,.07)
    for(const [i,d] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
      const n=side+'Hand'+d
      joint(n+'1',side+'Hand',.02*s,-.12,.1-i*.04)
      joint(n+'2',n+'1',0,-.045,0)
      joint(n+'3',n+'2',0,-.047,0)
    }
    joint(side+'UpLeg','Hips',.15*s,-.1,0)
    joint(side+'Leg',side+'UpLeg',.05*s,-.43,.02)
    joint(side+'Foot',side+'Leg',.044*s,-.43,-.05)
    joint(side+'ToeBase',side+'Foot',.03*s,-.07,.15)
  }
  const doc={asset:{version:'2.0'},nodes,skins:[{joints:[...nodes.keys()]}],buffers:[{byteLength:4}],bufferViews:[{buffer:0,byteOffset:0,byteLength:4}],accessors:[],images:[{name:'muestra',bufferView:0}],materials:[{name:'mate'}]}
  return makeWriter({doc,bin:Buffer.from([1,2,3,4])}).finish()
}
function data({doc,bin},animation,column){
  const a=doc.accessors[animation.samplers[column].output],v=doc.bufferViews[a.bufferView]
  return new Float32Array(bin.buffer,bin.byteOffset+v.byteOffset,v.byteLength/4)
}
test('Seis acciones deterministas, con 52 articulaciones y BIN original intacto',()=>{
  const rig=synthetic(),{bytes,report}=animateBody(rig)
  assert.deepEqual(bytes,animateBody(rig).bytes)
  const asset=unpack(bytes),old=unpack(rig)
  assert.deepEqual(asset.bin.subarray(0,old.bin.length),old.bin)
  for(const key of ['nodes','skins','materials','images'])assert.deepEqual(asset.doc[key],old.doc[key])
  assert.equal(report.bones,52)
  assert.equal(report.fps,30)
  assert.deepEqual(asset.doc.animations.map(a=>a.name),actionNames)
  for(const [index,clip] of asset.doc.animations.entries()){
    const info=report.clips[index]
    assert.equal(info.samples,Math.round(info.duration*30)+1)
    assert.ok(info.maxFootError<1e-5)
    assert.ok(info.maxAngle<50,clip.name+' '+info.maxAngle)
    assert.equal(clip.channels.length,53)
    for(let i=1;i<53;i++){
      const channel=data(asset,clip,i)
      for(let j=0;j<channel.length;j+=4){
        assert.ok(Math.abs(Math.hypot(...channel.slice(j,j+4))-1)<1e-6)
        if(j>=4)assert.ok(channel.slice(j,j+4).reduce((a,v,k)=>a+v*channel[j+k-4],0)>=0)
      }
    }
  }
  const hipY=name=>data(asset,asset.doc.animations.find(a=>a.name===name),0).filter((_,i)=>i%3===1)
  const idle=hipY('idle')
  assert.ok(Math.max(...idle)-Math.min(...idle)<.001)
  assert.ok(Math.max(...hipY('jump'))>idle[0]+.3)
})
test('Escala del personaje, subconjunto y conservación de clips existentes',()=>{
  const input=synthetic(.5)
  const {bytes}=animateBody(input,{actions:['idle'],fps:24})
  const second=animateBody(bytes,{actions:['punch'],fps:24})
  assert.deepEqual(unpack(second.bytes).doc.animations.map(a=>a.name),['idle','punch'])
  assert.throws(()=>animateBody(input,{actions:['wave','wave']}))
  assert.throws(()=>animateBody(input,{actions:['desconocido']}))
  assert.throws(()=>animateBody(input,{fps:0}))
  assert.throws(()=>animateBody(Buffer.alloc(12)))
})
test('Perfil en segundos con claves XYZ y transferencia solo entre rigs idénticos',()=>{
  const input=synthetic()
  const profile={name:'giro',duration:1,keys:[{time:0,bone:'Head',rotation:[0,0,0]},{time:1,bone:'Head',rotation:[0,60,0]}]}
  const {bytes}=animateProfile(input,profile)
  const moved=retargetBody(bytes,input)
  const result=unpack(moved.bytes)
  const angles=data(result,result.doc.animations[0],0)
  assert.ok(Math.abs(angles[15*4+1]-Math.sin(Math.PI/12))<1e-6)
  assert.throws(()=>retargetBody(bytes,synthetic(.8)),/idénticos/)
  assert.throws(()=>animateProfile(input,{...profile,keys:[profile.keys[0],profile.keys[0]]}),/coinciden/)
})
