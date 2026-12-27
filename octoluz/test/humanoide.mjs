// SPDX-License-Identifier: MIT
import {SphereGeometry} from 'three'

export const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')

// Humanoide de prueba en T. La escena rota todo el cuerpo y una malla
// separada sitúa la cabeza mediante una traslación relativa al tronco.
export function original({uv=false,indexed=false,tocado=false,edit=()=>{}}={}){
  const g={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{children:[1,2],rotation:[Math.SQRT1_2,0,0,Math.SQRT1_2]},
      {mesh:0},{mesh:1,translation:[0,.88,0]}],
    meshes:[{primitives:[]},{primitives:[]}],materials:[{name:'Túnica'}],accessors:[],bufferViews:[]}
  const blocks=[]
  let length=0
  function buffer(data,byteStride){
    const id=g.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length,byteStride})-1
    blocks.push(data);length+=data.length
    if(length%4){blocks.push(Buffer.alloc(4-length%4));length+=4-length%4}
    return id
  }
  function sphere(mesh,x,y,z,rx,ry,rz){
    const geo=new SphereGeometry(1,12,10).scale(rx,ry,rz).translate(x,y,z).toNonIndexed()
    const p=geo.getAttribute('position'),blob=Buffer.alloc(p.count*20)
    for(let i=0;i<p.count;i++){
      const off=20*i
      blob.writeFloatLE(p.getX(i),off);blob.writeFloatLE(p.getY(i),off+4);blob.writeFloatLE(p.getZ(i),off+8)
      blob.writeUInt16LE(i%2?65535:0,off+12);blob.writeUInt16LE(32768,off+14)
      blob.writeUInt32LE(0xff8000ff,off+16)
    }
    const view=buffer(blob,20)
    function add(type,componentType,byteOffset){
      return g.accessors.push({type,componentType,count:p.count,bufferView:view,byteOffset,normalized:componentType!==5126})-1
    }
    const attributes={POSITION:add('VEC3',5126,0)}
    if(uv)attributes.TEXCOORD_0=add('VEC2',5123,12)
    if(uv)attributes.COLOR_0=add('VEC4',5121,16)
    const primitive={material:0,attributes}
    if(indexed){
      const indices=Buffer.alloc(p.count*2)
      for(let i=0;i<p.count;i++)indices.writeUInt16LE(i,i*2)
      primitive.indices=g.accessors.push({bufferView:buffer(indices),componentType:5123,count:p.count,type:'SCALAR'})-1
    }
    g.meshes[mesh].primitives.push(primitive)
  }
  sphere(0,0,.574,0,.118,.218,.073)
  sphere(1,0,0,0,.080,.12,.08)
  for(const s of [-1,1]){
    sphere(0,.085*s,.255,0,.06,.22,.059)
    sphere(0,.085*s,.03,.044,.058,.03,.115)
    sphere(0,.245*s,.715,0,.189,.04,.05)
    sphere(0,.444*s,.715,0,.055,.042,.04)
    if(tocado)sphere(1,.285*s,-.014,0,.112,.134,.07)
  }
  if(uv){
    g.images=[{mimeType:'image/png',bufferView:buffer(pixel)}]
    g.textures=[{source:0}]
    g.materials[0].pbrMetallicRoughness={baseColorTexture:{index:0}}
  }
  g.buffers=[{byteLength:length}]
  edit(g,buffer)
  g.buffers[0].byteLength=length
  const json=Buffer.from(JSON.stringify(g)),n=Math.ceil(json.length/4)*4
  const head=Buffer.alloc(n+28,32)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(head.length+length,8)
  head.writeUInt32LE(n,12);head.write('JSON',16);json.copy(head,20)
  head.writeUInt32LE(length,n+20);head.writeUInt32LE(0x004e4942,n+24)
  return Buffer.concat([head,...blocks])
}
