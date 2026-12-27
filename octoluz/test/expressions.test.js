import {test} from 'node:test'
import assert from 'node:assert/strict'
import {change,expressionNames,fresh,sample,tracksOf,validate} from '../src/scene.js'
import {build} from '../src/stage.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b)
const key=(name,frame,value)=>({op:'expression',id:'actor',name,frame,value,ease:'linear'})
const scene=()=>change(fresh('empty'),[
  {op:'settings',patch:{fps:20,frames:40}},{op:'world',patch:{bloom:0}},
  {op:'add',node:{id:'actor',type:'glb',file:'cara.glb',clip:'habla'}}
])
// Dos primitivas independientes afectadas por un solo canal de pesos.
function glb(){
  const bin=[],bufferViews=[],accessors=[]
  let offset=0
  function add(data,type,count,bounds={}){
    const block=Buffer.from(Float32Array.from(data).buffer)
    bin.push(block)
    const bufferView=bufferViews.push({buffer:0,byteOffset:offset,byteLength:block.length})-1
    offset+=block.length
    return accessors.push({bufferView,type,count,componentType:5126,...bounds})-1
  }
  const primitive=dx=>({
    attributes:{POSITION:add([dx,0,0,dx+1,0,0,dx,1,0],'VEC3',3,{min:[dx,0,0],max:[dx+1,1,0]})},
    targets:[.1,.2].map(d=>({POSITION:add([0,0,0,0,d,0,0,0,0],'VEC3',3,{min:[0,0,0],max:[0,d,0]})}))
  })
  const meshes=[{name:'Piel',weights:[.1,.3],extras:{targetNames:['Ceja','Boca']},primitives:[primitive(0),primitive(2)]}]
  const input=add([0,1,2],'SCALAR',3,{min:[0],max:[2]})
  const output=add([.1,.2,.3,.8,.1,.2],'SCALAR',6)
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Cabeza',mesh:0}],
    animations:[{name:'habla',channels:[{sampler:0,target:{node:0,path:'weights'}}],samplers:[{input,output,interpolation:'LINEAR'}]}],
    meshes,accessors,bufferViews,buffers:[{byteLength:offset}]}
  const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-json.length%4)%4,32)
  const size=json.length+pad.length
  const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
  return Buffer.concat([Buffer.from('glTF'),u32(2),u32(28+size+offset),u32(size),Buffer.from('JSON'),json,pad,u32(offset),u32(0x004e4942),...bin])
}
test('Dos expresiones en el mismo fotograma tienen pistas y curvas independientes',()=>{
  const base=scene()
  const next=change(base,[key('Ceja',0,.2),key('Ceja',20,.6),{...key('Boca',0,.1),ease:'step'},key('Boca',20,.9)])
  const [brow,mouth]=tracksOf(next)
  close(sample(brow,10),.4);close(sample(mouth,10),.1)
  const updated=change(next,[key('Ceja',20,1)])
  assert.equal(updated.keys.length,4)
  close(sample(tracksOf(updated)[0],10),.6)
  const after=change(updated,[{op:'expression',id:'actor',name:'Boca',frame:0,remove:true}])
  assert.equal(after.keys.length,3)
  assert.equal(base.keys.length,0)
  assert.equal(next.keys.length,4)
  assert.deepEqual(change(next,[{op:'remove',id:'actor'}]).keys,[])
  assert.throws(()=>validate({...next,keys:[...next.keys,next.keys[0]]}),/duplicada/)
})
test('El contrato rechaza objetos sin GLB, rangos inválidos y operaciones ambiguas',()=>{
  const s=scene()
  for(const patch of [{name:''},{frame:.1},{frame:41},{value:1.01},{value:-.1},{value:null},{value:NaN},{id:'camera'},{remove:true},{ease:'no'},{bone:'Head'}]){
    assert.throws(()=>change(s,[{...key('Ceja',0,.3),...patch}]))
  }
  assert.throws(()=>change(fresh(),[{...key('Ceja',0,.3),id:'nova'}]))
  assert.deepEqual(expressionNames({meshes:[{extras:{targetNames:['Ceja','Boca']},primitives:[{targets:[{},{}]},{targets:[{},{}]}]}]}),['Ceja','Boca'])
  assert.deepEqual(expressionNames({meshes:[{primitives:[{targets:[{}]}]}]}),['0'])
})
test('El visor recupera el clip al volver a la versión anterior, sin deriva al rebobinar o repetir una muestra',async()=>{
  const fetchOriginal=globalThis.fetch
  const bytes=glb()
  globalThis.fetch=async url=>{
    assert.equal(url,'/asset/cara.glb')
    return new Response(bytes)
  }
  const open=s=>build(s,{env:{},renderer:{}})
  const original=scene()
  const override=change(original,[key('Ceja',0,.4),key('Ceja',20,1)])
  const removed=change(override,[0,20].map(frame=>({op:'expression',id:'actor',name:'Ceja',frame,remove:true})))
  try{
    for(const [doc,manual] of [[original,false],[override,true],[removed,false],[override,true],[original,false]]){
      const stage=await open(doc)
      try{
        const parts=[]
        stage.nodes.get('actor').traverse(n=>{if(n.morphTargetInfluences)parts.push(n.morphTargetInfluences)})
        assert.equal(parts.length,2)
        const face=stage.expressions
        assert.deepEqual(face.names('actor'),['Ceja','Boca'])
        for(const f of [0,20,10,10,5,39,0,10]){
          stage.pose(f)
          const t=Math.min(f,40-f)/20
          for(const values of parts){
            close(values[0],manual ? .4+.6*Math.min(1,f/20) : .1+.2*t)
            close(values[1],.2+.6*t)
          }
          face.preview('actor','Boca',.94)
          for(const values of parts)close(values[1],.94)
          face.clear()
          for(const values of parts)close(values[1],.2+.6*t)
          face.preview('actor','Ceja',.92)
        }
      }finally{stage.dispose()}
    }
    await assert.rejects(open(change(original,[key('Ausente',0,.5)])),/Expresión ausente/)
  }finally{globalThis.fetch=fetchOriginal}
})
test('Las dos primitivas de la secuencia se exportan con las claves horneadas',async()=>{
  const before=globalThis.FileReader,fetchOriginal=globalThis.fetch
  let stage
  try{
    globalThis.FileReader=class{
      async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
    }
    const bytes=glb()
    globalThis.fetch=async()=>new Response(bytes)
    const doc=change(scene(),[
      {op:'set',id:'actor',patch:{sequence:[{clip:'habla',start:0},{clip:'habla',start:20,fade:5}]}},
      key('Ceja',0,.2),key('Ceja',20,.8)
    ])
    stage=await build(doc,{env:{},renderer:{}})
    stage.pose(10)
    close(stage.expressions.value('actor','Ceja'),.5)
    close(stage.expressions.value('actor','Boca'),.5)
    const out=Buffer.from(await stage.glb())
    const json=JSON.parse(out.toString('utf8',20,20+out.readUInt32LE(12)))
    const anim=json.animations[0],morphs=anim.channels.filter(c=>c.target.path==='weights')
    assert.equal(morphs.length,2)
    for(const entry of morphs){
      const a=json.accessors[anim.samplers[entry.sampler].output]
      const offset=28+out.readUInt32LE(12)+(a.byteOffset||0)+json.bufferViews[a.bufferView].byteOffset
      close(out.readFloatLE(offset+8*10),.5)
      close(out.readFloatLE(offset+8*20),.8)
      close(out.readFloatLE(offset+8*20+4),.8)
    }
    close(stage.expressions.value('actor','Ceja'),.5)
  }finally{
    stage?.dispose()
    if(before===undefined)delete globalThis.FileReader
    else globalThis.FileReader=before
    globalThis.fetch=fetchOriginal
  }
})
