import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Bone,Group,Vector3,AnimationMixer,AnimationClip,QuaternionKeyframeTrack,Quaternion} from 'three'
import {createActor} from '../src/actor.js'
import {fresh,change} from '../src/scene.js'
import {build} from '../src/stage.js'
import {createIK,detectIK,describeIK,sampleIK,validateIK,validateGLBIK,updateIK} from '../src/ik.js'

const pos=b=>b.getWorldPosition(new Vector3())
const v=(...xyz)=>new Vector3(...xyz)
const close=(a,b,eps=1e-6)=>assert.ok(a.distanceTo(b)<eps,'Distancia '+a.distanceTo(b))
const names=['J0','J1','J2']
const key=(frame=0,target=[1,1,0],pole=[0,0,1],weight=1)=>({frame,target,pole,weight,ease:'linear'})
function rig(keys=[key()],lengths=[1,1]){
  const obj=new Group(),members=new Map()
  let parent=obj
  for(const [i,name] of names.entries()){
    const b=new Bone()
    b.name=name;b.position.x=lengths[i-1]??0
    parent.add(b);members.set(name,b);parent=b
  }
  obj.updateMatrixWorld(true)
  const document={objects:[{id:'m',type:'box',rig:{count:3,axis:'x'}}],frames:20,ik:[{id:'m',chain:names,keys}]}
  const ik=createIK({nodes:new Map([['m',obj]]),bones:new Map([['m',members]]),document})
  const [a,b,c]=members.values()
  return {a,b,c,obj,ik,document}
}
test('Faro identifica hombro, codo y muñeca, y los dos tríos de pierna',()=>{
  const actor=createActor(),members=new Map()
  actor.traverse(b=>{if(b.isBone)members.set(b.name,b)})
  const items=detectIK(members)
  assert.deepEqual(items.map(c=>c.chain[2]),['ManoI','ManoD','PieI','PieD'])
  const ik=items.map(({chain,arm})=>{
    const {root,mid}=describeIK(members,chain,arm)
    return {id:'f',chain,keys:[key(0,[root[0],root[1]-.36,root[2]+.24],[mid[0],mid[1],arm?-.5:.5])]}
  })
  const engine=createIK({nodes:new Map([['f',actor]]),bones:new Map([['f',members]]),document:{frames:10,objects:[{id:'f',type:'actor'}],ik}})
  engine.pose(0)
  for(const {chain,keys} of ik)close(pos(members.get(chain[2])),v(...keys[0].target))
})
test('Dos polos opuestos conservan el objetivo y las dos longitudes',()=>{
  const {a,b,c,ik}=rig([key(),key(10,[1,1,0],[0,0,-1])])
  for(const f of [0,5,10,5,0]){
    ik.reset();ik.pose(f)
    close(pos(c),v(1,1,0))
    assert.ok(Math.abs(pos(a).distanceTo(pos(b))-1)<1e-6)
    assert.ok(Math.abs(pos(c).distanceTo(pos(b))-1)<1e-6)
    if(f!==5)assert.ok(pos(b).z*(f===0?1:-1)>.7)
  }
})
test('El alcance exterior e interior se limitan, incluso con polo paralelo',()=>{
  const {b,c,ik}=rig([key(0,[100,0,0],[1,0,0]),key(5,[0,0,0],[0,0,0])],[2,1])
  ik.pose(0);close(pos(c),v(3,0,0))
  ik.reset();ik.pose(5);close(pos(c),v(1,0,0))
  assert.ok(Math.abs(b.quaternion.length()-1)<1e-6)
  const equal=rig([key(0,[0,0,0],[0,0,0])])
  equal.ik.pose(0);close(pos(equal.c),v())
})
test('Se resuelve en metros de mundo con traslación, giro y escala desigual en el padre',()=>{
  const {obj,c,ik,document}=rig()
  obj.scale.set(.5,2,1.4);obj.rotation.set(.5,.4,-.9);obj.position.set(-2,3,7)
  obj.updateMatrixWorld(true)
  const expected=obj.localToWorld(v(1,.7,.5))
  document.ik[0].keys[0].target=expected.toArray()
  ik.pose(0)
  close(pos(c),expected)
})
test('Repetir una muestra de clip con delta FK y fuerza parcial no acumula rotación',()=>{
  const {a,b,c,obj,ik}=rig([key(0,[0,1,0],[0,0,1],0),key(10,[0,1,0],[0,0,1],1)])
  const mixer=new AnimationMixer(obj)
  const q=new Quaternion().setFromAxisAngle(v(0,0,1),.6)
  const track=new QuaternionKeyframeTrack('J0.quaternion',[0,1],[0,0,0,1,...q.toArray()])
  mixer.clipAction(new AnimationClip('Base',1,[track])).play()
  function pose(f){
    ik.reset();mixer.setTime(.5)
    b.rotation.z=.24
    obj.updateMatrixWorld(true)
    ik.pose(f)
    return pos(c)
  }
  const original=pose(0)
  assert.ok(Math.abs(a.rotation.z-.3)<1e-6)
  const half=pose(5)
  assert.ok(original.distanceTo(half)>.1&&half.distanceTo(v(0,1,0))>.1)
  for(let i=0;i<8;i++)close(pose(5),half)
  close(pose(10),v(0,1,0));close(pose(0),original)
})
test('Claves, borrado puntual y comprobación de campos',()=>{
  const {document}=rig()
  const list=updateIK(document.ik,'m',names,key(10,[0,1,0],[0,1,0],0))
  const sampled=sampleIK(list[0].keys,5)
  assert.deepEqual(sampled.target,[.5,1,0]);assert.equal(sampled.weight,.5)
  assert.deepEqual(updateIK(list,'m',names,{frame:10},true),document.ik)
  assert.deepEqual(updateIK(document.ik,'m',names,{frame:0},true),[])
  for(const patch of [{frame:-1},{weight:1.1},{target:[1,2,Infinity]},{pole:[1]},{extra:1}]){
    assert.throws(()=>validateIK({...document,ik:[{...document.ik[0],keys:[{...key(),...patch}]}]}),/IK/)
  }
  assert.throws(()=>validateIK({...document,ik:[...list,...list]}),/compartir/)
  assert.throws(()=>validateIK({...document,ik:[{...list[0],chain:['J1','J0','J2']}]}),/Cadena/)
})
test('El estudio aplica IK tras el gesto, admite saltos de tiempo y quita las restricciones con el actor',async()=>{
  const goal=[.7,1.1,.38]
  const constraints=[{id:'nova',chain:['BrazoI','CodoI','ManoI'],keys:[key(24,goal,[.8,1,-.5])]}]
  const scene=change(fresh(),[{op:'ik',constraints},{op:'world',patch:{bloom:0}}])
  const stage=await build(scene,{renderer:{},env:{}})
  try{
    const tip=stage.bones.get('nova').get('ManoI')
    for(const frame of [24,42,0,24,24]){
      stage.pose(frame)
      close(pos(tip),v(...goal))
    }
    assert.deepEqual(change(scene,[{op:'remove',id:'nova'}]).ik,[])
    assert.throws(()=>change(scene,[{op:'settings',patch:{frames:10}}]))
  }finally{stage.dispose()}
})
test('La validación de GLB detecta enlaces falsos aunque los tres huesos existan',()=>{
  const doc={nodes:[{name:'A',children:[1]},{name:'B',children:[2]},{name:'C'}],skins:[{joints:[0,1,2]}]}
  const bytes=Buffer.concat([Buffer.alloc(20),Buffer.from(JSON.stringify(doc))])
  bytes.writeUInt32LE(bytes.length-20,12)
  const n={id:'g',type:'glb',file:'prueba.glb'}
  const verify=chain=>validateGLBIK({ik:[{id:'g',chain}]},n,bytes)
  verify(['A','B','C'])
  assert.throws(()=>verify(['A','C','B']),/desconectada/)
})

// Prueba opcional de integración con un GLB propio. Solo se leen las
// transformaciones y el árbol de nodos. No se exportan datos del archivo.
if(process.env.OCTOLUZ_IK_SAMPLE)test('GLB humanoide local: cuatro cadenas, cuatro objetivos',()=>{
  const bytes=readFileSync(process.env.OCTOLUZ_IK_SAMPLE)
  const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const members=new Map(),obj=new Group()
  const nodes=gltf.nodes.map((n,i)=>{
    const b=gltf.skins[0].joints.includes(i)?new Bone():new Group()
    b.name=n.name
    if(n.translation)b.position.fromArray(n.translation)
    if(n.rotation)b.quaternion.fromArray(n.rotation)
    if(n.scale)b.scale.fromArray(n.scale)
    if(b.isBone)members.set(b.name,b)
    return b
  })
  gltf.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])))
  for(const b of nodes)if(!b.parent)obj.add(b)
  obj.updateMatrixWorld(true)
  const items=detectIK(members)
  assert.equal(items.length,4)
  const ik=items.map(({chain,arm})=>{
    const {root,pole,reach}=describeIK(members,chain,arm)
    return {id:'g',chain,keys:[key(0,[root[0],root[1]-.48*reach,root[2]+.36*reach],pole)]}
  })
  const n={id:'g',type:'glb',file:'ejemplo.glb'},document={objects:[n],frames:20,ik}
  validateGLBIK(document,n,bytes)
  const solver=createIK({document,nodes:new Map([['g',obj]]),bones:new Map([['g',members]])})
  solver.pose(0)
  for(const entry of ik)close(pos(members.get(entry.chain[2])),v(...entry.keys[0].target),.0001)
})
