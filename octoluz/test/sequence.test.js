import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,BoxGeometry,MeshStandardMaterial,VectorKeyframeTrack,QuaternionKeyframeTrack,AnimationClip} from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createSequence,validateSequence} from '../src/sequence.js'
import {fresh,change} from '../src/scene.js'
import {build} from '../src/stage.js'
import {installSequence} from '../src/sequence-mcp.js'
import {z} from 'zod'

const clock={fps:20,frames:80}
const sequence=[{clip:'inicio',start:0},{clip:'avance',start:20,fade:10},{clip:'inicio',start:60,fade:8}]
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b)
const clips=()=>[
  new AnimationClip('inicio',2,[new VectorKeyframeTrack('Pieza.position',[0,2],[0,0,0,2,0,0])]),
  new AnimationClip('avance',2,[new VectorKeyframeTrack('Pieza.position',[0,2],[10,0,0,14,0,0]),
    new QuaternionKeyframeTrack('Pieza.quaternion',[0,2],[0,0,1,0,0,0,1,0])])
]
function evaluator(items=sequence){
  const root=new Group(),node=new Group()
  node.name='Pieza';root.add(node)
  const sample=createSequence(root,clips(),{sequence:items},clock)
  return frame=>{sample(frame);return [node.position.x,node.quaternion.z]}
}
test('El clip anterior sigue avanzando durante el fundido y se puede rebobinar',()=>{
  const at=evaluator()
  const middle=at(25)
  close(middle[0],(1.25+10.5)/2)
  close(middle[1],Math.SQRT1_2)
  close(at(30)[0],11)
  close(at(20)[0],1)
  close(at(20)[1],0)
  const expected=at(22.5)
  for(const f of [0,20,73,25,60,30,31,8]){
    at(f)
    assert.deepEqual(at(25),middle)
    assert.deepEqual(at(22.5),expected)
  }
})
test('Un mismo clip puede entrar dos veces con velocidad, entrada y repetición independientes',()=>{
  const at=evaluator([{clip:'inicio',start:0,loop:false},{clip:'inicio',start:45,fade:10,offset:.3,speed:2}])
  close(at(42)[0],2)
  close(at(50)[0],(2+.8)/2)
  close(at(55)[0],1.3)
  close(at(65)[0],.3)
  close(at(50)[0],1.4)
})
test('Corte directo y validación de clips, tiempos, tipos y campos',()=>{
  const at=evaluator([sequence[0],{clip:'avance',start:10}])
  close(at(9.9)[0],.495)
  close(at(10)[0],10)
  const valid=items=>validateSequence(items,80,['inicio','avance'])
  for(const patch of [{clip:'otro'},{start:0},{start:1.5},{start:81},{fade:61},{fade:-1},{speed:0},{offset:-1},{loop:0},{otro:0}]){
    assert.throws(()=>valid([sequence[0],{...sequence[1],...patch}]),/Secuencia/)
  }
  assert.throws(()=>valid([...sequence.slice(0,2),{clip:'inicio',start:29}]),/fundido/)
  assert.throws(()=>valid([{clip:'inicio',start:1}]),/primer tramo/)
  assert.throws(()=>validateSequence([sequence[0]],80,['inicio','inicio']),/varios clips/)
})
test('Una secuencia puede retirarse sin perder el clip original',()=>{
  const add={op:'add',node:{id:'g',type:'glb',file:'prototipo.glb',clip:'avance',speed:2}}
  const original=change(fresh('empty'),[add])
  const apply=seq=>({op:'set',id:'g',patch:{sequence:seq}})
  const scene=change(original,[apply(sequence)])
  assert.deepEqual(change(scene,[apply(null)]),original)
  assert.throws(()=>change(scene,[{op:'settings',patch:{frames:65}}]),/fundido/)
  installSequence((name,description,schema)=>{
    assert.equal(name,'animation_sequence')
    const args={id:'g',revision:1,sequence}
    assert.deepEqual(z.object(schema).parse(args),args)
  })
})
test('El GLB horneado reproduce las posiciones de la secuencia sin clip único',async()=>{
  // Todo el recorrido del importador y el exportador sucede en memoria.
  const before=globalThis.FileReader,fetchOriginal=globalThis.fetch
  let stage
  try{
    globalThis.FileReader=class{
      async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
    }
    const mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial())
    mesh.name='Pieza'
    const root=new Group()
    root.add(mesh)
    const buffer=await new GLTFExporter().parseAsync(root,{binary:true,trs:true,animations:clips()})
    globalThis.fetch=async url=>{
      assert.equal(url,'/asset/prototipo.glb')
      return new Response(buffer)
    }
    const scene=change(fresh('empty'),[
      {op:'settings',patch:clock},{op:'world',patch:{bloom:0}},
      {op:'add',node:{id:'g',type:'glb',file:'prototipo.glb',sequence}}
    ])
    stage=await build(scene,{renderer:{},env:{}})
    const actual=stage.nodes.get('g').getObjectByName('Pieza')
    const times=[0,5,20,25,30,49,60,64,76,80,25]
    const poses=times.map(f=>{stage.pose(f);return actual.position.x})
    close(poses.at(-1),5.875)
    const result=await new GLTFLoader().parseAsync(await stage.glb(),'')
    close(actual.position.x,poses.at(-1))
    const tr=result.animations[0].tracks.find(t=>t.name==='Pieza.position')
    assert.ok(tr)
    times.forEach((f,i)=>close(tr.values[3*f],poses[i]))
  }finally{
    stage?.dispose()
    if(before===undefined)delete globalThis.FileReader
    else globalThis.FileReader=before
    globalThis.fetch=fetchOriginal
  }
})
