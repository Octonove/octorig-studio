import test from 'node:test'
import assert from 'node:assert/strict'
import {refine,installWeights} from '../src/weights.js'
import {glbInfo} from '../src/files.js'
import {z} from 'zod'

function sample(){
  const p=new Float32Array([.1,1,0,.7,1,0,.2,0,0])
  const j=new Uint8Array([0,1,2,0, 0,1,2,0, 0,1,2,0])
  const w=new Float32Array([1,0,0,0, 1,0,0,0, 1,0,0,0])
  const b=Buffer.concat([p,j,w].map(x=>Buffer.from(x.buffer)))
  const data={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{name:'brazo'},{name:'pecho'},{name:'espalda'}],
    skins:[{joints:[0,1,2]}],buffers:[{byteLength:b.length}],meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2}}]}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:12},{buffer:0,byteOffset:48,byteLength:48}],
    accessors:[0,1,2].map(i=>({bufferView:i,count:3,type:i?'VEC4':'VEC3',componentType:i===1?5121:5126}))}
  let json=JSON.stringify(data)
  while(json.length%4)json+=' '
  const head=Buffer.alloc(20),chunk=Buffer.alloc(8)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+json.length+b.length,8)
  head.writeUInt32LE(json.length,12);head.write('JSON',16)
  chunk.writeUInt32LE(b.length);chunk.write('BIN',4)
  return Buffer.concat([head,Buffer.from(json),chunk,b])
}
test('El ajuste local transfiere un solo vértice, preserva el exterior y normaliza pesos',()=>{
  const a={file:'test.glb',x:[0,.05,.4,.5],y:[.3,.5,1.3,1.6],side:'left',transition:[.5,1.5],donors:['brazo'],recipients:['pecho','espalda'],limit:[[.5,.3,.1],[1.5,.3,.1]]}
  const b=sample(),original=Buffer.from(b)
  const {bytes,changed,maxDeviation}=refine(b,a)
  assert.equal(changed,1);assert.equal(maxDeviation,0);assert(b.equals(original))
  assert.equal(glbInfo(bytes).bones.length,3)
  assert.equal(bytes.readFloatLE(bytes.length-48),.5)
  assert.equal(bytes.readFloatLE(bytes.length-44),.5)
  assert(bytes.subarray(-32).equals(b.subarray(-32)))
  assert.throws(()=>refine(b,{...a,side:'right',donors:['a']}),/Hueso/)
  assert.throws(()=>refine(b,{...a,x:[1,.5,.75,.9]}),/crecientes/)
  installWeights((name,_,schema)=>assert.deepEqual(z.object(schema).parse(a),a))
})
