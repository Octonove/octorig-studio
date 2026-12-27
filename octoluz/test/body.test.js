// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Matrix4,Vector3} from 'three'
import {rigBody} from '../src/body.js'

const asset=process.env.OCTOLUZ_TEST_ORCO||new URL('../.local/assets/Orco-base.glb',import.meta.url)
function decode(b){
  const n=b.readUInt32LE(12),g=JSON.parse(b.toString('utf8',20,20+n)),raw=b.subarray(n+28)
  assert.equal(b.readUInt32LE(8),b.length)
  assert.equal(raw.length,g.buffers[0].byteLength)
  const data=i=>{const v=g.bufferViews[i];return raw.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength)}
  function accessor(i){
    const a=g.accessors[i],b=data(a.bufferView)
    const type={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
    return new type(b.buffer,b.byteOffset+(a.byteOffset??0),a.count*({MAT4:16,VEC4:4,VEC3:3,VEC2:2,SCALAR:1}[a.type]))
  }
  return {g,data,accessor,mesh:g.meshes[0].primitives[0]}
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

test('La preparación rechaza entradas inválidas y alturas no finitas',async()=>{
  await assert.rejects(rigBody(Buffer.alloc(10)),/GLB/)
  await assert.rejects(rigBody(Buffer.alloc(128)),/Cabecera/)
  await assert.rejects(rigBody(Buffer.alloc(128),{height:NaN}),/Altura/)
})
test('Orco original · conservación binaria, costuras, reposo y flexión real',{skip:!existsSync(asset)},async()=>{
  const input=readFileSync(asset),hash=digest(input)
  const original=decode(input),{bytes,report}=await rigBody(input)
  assert.equal(digest(input),hash)
  assert.ok(bytes.length<75*1024*1024)
  assert.equal(report.bones,52)
  assert.equal(report.vertices,298916)
  assert.equal(report.triangles,499964)
  const {g,data,accessor,mesh}=decode(bytes)
  assert.equal(g.skins.length,1)
  assert.equal(g.skins[0].joints.length,52)
  assert.equal(g.nodes[0].skin,0)
  assert.equal(g.meshes[0].primitives.length,1)
  assert.ok(g.nodes.every(n=>!n.rotation&&!n.scale&&!n.matrix))
  assert.ok(!g.nodes[0].translation)
  assert.deepEqual(g.materials,original.g.materials)
  assert.deepEqual(g.textures,original.g.textures)
  assert.deepEqual(g.images,original.g.images)
  for(const image of g.images)assert.ok(data(image.bufferView).equals(original.data(image.bufferView)))
  for(const i of [mesh.indices,mesh.attributes.TEXCOORD_0])assert.ok(data(g.accessors[i].bufferView).equals(original.data(original.g.accessors[i].bufferView)))
  const {POSITION,NORMAL,JOINTS_0,WEIGHTS_0}=mesh.attributes
  const p=accessor(POSITION),norm=accessor(NORMAL),id=accessor(JOINTS_0),w=accessor(WEIGHTS_0),tri=accessor(mesh.indices)
  assert.equal(g.accessors[POSITION].min[1],0)
  assert.ok(Math.abs(g.accessors[POSITION].max[1]-2.1)<1e-6)
  assert.deepEqual(report.weights.unused,[])
  const skin=g.skins[0],ibm=accessor(skin.inverseBindMatrices)
  const transforms=new Map(),rest=[],pose=[]
  const rotations={
    LeftArm:new Matrix4().makeRotationZ(.55),
    LeftForeArm:new Matrix4().makeRotationX(-.82),
    RightUpLeg:new Matrix4().makeRotationX(-.48),
    RightLeg:new Matrix4().makeRotationX(.68),
    Head:new Matrix4().makeRotationY(.42)
  }
  for(const [k,index] of skin.joints.entries()){
    const n=g.nodes[index],j=report.joints[k]
    assert.equal(n.name,j.name)
    const parent=transforms.get(j.parent)
    if(parent)assert.ok(g.nodes[parent.index].children.includes(index))
    const local=new Matrix4().makeTranslation(...n.translation)
    const initial=(parent?.initial.clone()??new Matrix4()).multiply(local)
    const posed=(parent?.posed.clone()??new Matrix4()).multiply(local).multiply(rotations[n.name]??new Matrix4())
    transforms.set(n.name,{index,initial,posed})
    const inverse=new Matrix4().fromArray(ibm,16*k)
    rest.push(initial.clone().multiply(inverse))
    pose.push(posed.clone().multiply(inverse))
  }
  const posed=new Float64Array(p.length),seen=new Map()
  const v=new Vector3(),r=new Vector3(),moving=new Vector3(),q=new Vector3()
  let maxError=0,seams=0,displacement=0
  for(let i=0;i<report.vertices;i++){
    v.fromArray(p,3*i);r.set(0,0,0);moving.set(0,0,0)
    assert.ok(Math.abs(q.fromArray(norm,3*i).length()-1)<1e-5)
    let sum=0
    for(let k=4*i;k<4*i+4;k++){
      assert.ok(id[k]<52&&w[k]>=0&&w[k]<=1)
      sum+=w[k]
      if(!w[k])continue
      r.addScaledVector(q.copy(v).applyMatrix4(rest[id[k]]),w[k])
      moving.addScaledVector(q.copy(v).applyMatrix4(pose[id[k]]),w[k])
    }
    assert.ok(Math.abs(sum-1)<1e-6)
    maxError=Math.max(maxError,v.distanceTo(r))
    displacement=Math.max(displacement,v.distanceTo(moving))
    moving.toArray(posed,i*3)
    const key=v.x+','+v.y+','+v.z
    if(seen.has(key)){
      const j=seen.get(key)
      for(let k=0;k<4;k++)assert.ok(id[i*4+k]===id[j*4+k]&&w[i*4+k]===w[j*4+k])
      seams++
    }else seen.set(key,i)
  }
  assert.ok(seams>0&&maxError<1e-6&&displacement>.25)
  let edges=0,outliers=0,maximum=0
  for(let k=0;k<tri.length;k++){
    const a=3*tri[k],b=3*tri[k%3===2?k-2:k+1]
    const len=v.fromArray(p,a).distanceTo(q.fromArray(p,b))
    if(len<.0001)continue
    const ratio=v.fromArray(posed,a).distanceTo(q.fromArray(posed,b))/len
    maximum=Math.max(maximum,ratio)
    if(ratio>2)outliers++
    edges++
  }
  console.log({maxError,seams,displacement,edges,outliers,maximum})
  assert.ok(outliers/edges<.001&&Number.isFinite(maximum))
})
