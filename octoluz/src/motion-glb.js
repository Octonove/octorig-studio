// Añade únicamente las pistas nuevas al final del BIN sin reescribir los datos del artista.
export function check(value,why){if(!value)throw Error('Movimiento · '+why)}
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
export function unpack(bytes){
  check(Buffer.isBuffer(bytes)&&bytes.length>=28&&bytes.length<=134217728&&bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length,'Se requiere GLB 2.0 de hasta 128 MiB')
  const end=20+bytes.readUInt32LE(12)
  check(end+8<=bytes.length&&bytes.readUInt32LE(16)===0x4e4f534a&&bytes.readUInt32LE(end+4)===0x004e4942&&end+8+bytes.readUInt32LE(end)===bytes.length,'Bloques JSON y BIN no válidos')
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  const bin=bytes.subarray(end+8)
  check(doc.buffers?.length===1&&doc.buffers[0].byteLength<=bin.length&&![...doc.buffers,...doc.images||[]].some(o=>o.uri!==undefined),'El GLB debe ser autocontenido')
  check(doc.skins?.length===1&&doc.nodes?.length&&doc.accessors&&doc.bufferViews,'Se necesita un esqueleto nativo')
  return {doc,bin}
}
export function makeWriter({doc,bin}){
  let offset=bin.length
  const parts=[bin]
  function append(values,type,range={}){
    const array=Float32Array.from(values)
    check(array.every(Number.isFinite),'Muestra de movimiento no finita')
    const bytes=Buffer.from(array.buffer)
    const bufferView=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length})-1
    parts.push(bytes)
    offset+=bytes.length
    const width={SCALAR:1,VEC3:3,VEC4:4}[type]
    return doc.accessors.push({bufferView,componentType:5126,count:array.length/width,type,...range})-1
  }
  function clip(name,times,tracks){
    const input=append(times,'SCALAR',{min:[0],max:[Math.fround(times.at(-1))]})
    const anim={name,channels:[],samplers:[]}
    for(const {node,path,values,width} of tracks){
      const size=path==='weights'?width:path==='rotation'?4:3
      check(values.length===size*times.length,'Pista desalineada')
      const output=append(values,path==='weights'?'SCALAR':size===3?'VEC3':'VEC4')
      const sampler=anim.samplers.push({input,output,interpolation:'LINEAR'})-1
      anim.channels.push({sampler,target:{node,path}})
    }
    doc.animations??=[]
    doc.animations=doc.animations.filter(a=>a.name!==name)
    doc.animations.push(anim)
  }
  function finish(){
    doc.buffers[0].byteLength=offset
    const json=Buffer.from(JSON.stringify(doc),'utf8')
    const size=json.length+(4-json.length%4)%4
    const length=28+size+offset
    check(length<=134217728,'La animación excede 128 MiB')
    return Buffer.concat([Buffer.from('glTF'),u32(2),u32(length),u32(size),Buffer.from('JSON'),json,Buffer.alloc(size-json.length,32),u32(offset),u32(0x004e4942),...parts],length)
  }
  return {clip,finish}
}
