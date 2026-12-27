import {Quaternion,Euler} from 'three'
import {check,unpack,makeWriter} from './motion-glb.js'

function jointMap(doc){
  const indices=doc.skins[0].joints
  const byName=new Map(indices.map(i=>[doc.nodes[i]?.name,i]))
  check(indices.length>0&&indices.length<=256&&byName.size===indices.length&&!byName.has(undefined),'Se necesitan huesos con nombres distintos')
  return byName
}
const okName=name=>typeof name==='string'&&name.trim()&&name.length<=120&&!/[\x00-\x1f]/.test(name)
export function animateProfile(inputBuffer,{name,duration,fps=30,keys}={}){
  check(okName(name)&&Number.isFinite(duration)&&duration>=.1&&duration<=60&&Number.isInteger(fps)&&fps>=12&&fps<=120,'Nombre, duración o frecuencia inválidos')
  check(Array.isArray(keys)&&keys.length>=1&&keys.length<=4096,'Se requieren entre 1 y 4096 claves')
  const asset=unpack(inputBuffer),writer=makeWriter(asset),joints=jointMap(asset.doc)
  const groups=new Map()
  for(const key of keys){
    const {time,bone,rotation}=key
    check(joints.has(bone)&&Number.isFinite(time)&&time>=0&&time<=duration&&Array.isArray(rotation)&&rotation.length===3&&rotation.every(v=>Number.isFinite(v)&&Math.abs(v)<=360),'Clave de perfil inválida')
    const n=asset.doc.nodes[joints.get(bone)]
    check(!n.matrix&&!n.rotation,'El perfil requiere huesos sin giro de reposo')
    const q=new Quaternion().setFromEuler(new Euler(...rotation.map(v=>v*Math.PI/180),'XYZ'))
    if(!groups.has(bone))groups.set(bone,[])
    groups.get(bone).push({time,q})
  }
  const steps=Math.round(duration*fps)
  const times=Array.from({length:steps+1},(_,i)=>duration*i/steps)
  const tracks=[]
  for(const [bone,group] of groups){
    group.sort((a,b)=>a.time-b.time)
    for(let i=1;i<group.length;i++){
      const a=group[i-1],b=group[i]
      check(a.time!==b.time,'Dos claves del mismo hueso coinciden')
      if(a.q.dot(b.q)<0)b.q.fromArray(b.q.toArray().map(n=>-n))
    }
    const values=[]
    let index=0
    for(const t of times){
      while(index+1<group.length&&group[index+1].time<=t)index++
      const a=group[index],b=group[index+1]
      const u=b?Math.max(0,(t-a.time)/(b.time-a.time)):0
      const q=b?a.q.clone().slerp(b.q,u*u*(3-2*u)):a.q
      values.push(...q.toArray())
    }
    tracks.push({node:joints.get(bone),path:'rotation',values})
  }
  writer.clip(name,times,tracks)
  return {bytes:writer.finish(),report:{name,duration,fps,tracks:tracks.length,samples:times.length}}
}

function values(asset,index,type){
  const a=asset.doc.accessors[index],v=asset.doc.bufferViews[a?.bufferView],width={SCALAR:1,VEC4:4,VEC3:3}[type]
  const start=v?.byteOffset??0,offset=a?.byteOffset??0
  check(a&&v&&v.buffer===0&&a.componentType===5126&&a.type===type&&!a.sparse&&!v.byteStride&&!v.extensions&&
    [start,offset,a.count,v.byteLength].every(n=>Number.isSafeInteger(n)&&n>=0)&&a.count>0&&a.count<=7201&&
    offset+a.count*width*4<=v.byteLength&&start+v.byteLength<=asset.bin.length,'Pista no contigua o fuera de rango')
  return Array.from({length:a.count*width},(_,i)=>asset.bin.readFloatLE(start+offset+4*i))
}
function fingerprint(doc,index){
  const n=doc.nodes[index]
  return JSON.stringify([doc.nodes.find(o=>o.children?.includes(index))?.name,n.translation,n.rotation,n.scale,n.matrix])
}
// Transferencia uno a uno. No se suponen correspondencias entre rigs distintos.
export function retargetBody(source,target,{actions}={}){
  const from=unpack(source),to=unpack(target),src=jointMap(from.doc),dst=jointMap(to.doc)
  check(src.size===dst.size&&[...src].every(([name,i])=>dst.has(name)&&fingerprint(from.doc,i)===fingerprint(to.doc,dst.get(name))),'Los esqueletos deben ser idénticos en jerarquía y pose de reposo')
  const clips=from.doc.animations||[]
  actions??=clips.map(c=>c.name)
  check(Array.isArray(actions)&&actions.length>0&&actions.length<=32&&actions.every(okName)&&new Set(actions).size===actions.length,'Elige entre 1 y 32 clips sin repetir')
  const writer=makeWriter(to)
  let count=0
  for(const name of actions){
    const clip=clips.find(c=>c.name===name)
    check(clip?.channels?.length&&clip.channels.length<=src.size+1,'No existe el clip corporal '+name)
    const tracks=[],seen=new Set()
    let times
    for(const c of clip.channels){
      const sampler=clip.samplers[c.sampler]
      const {node,path}=c.target
      check(sampler&&(sampler.interpolation??'LINEAR')==='LINEAR'&&from.doc.skins[0].joints.includes(node)&&['rotation','translation'].includes(path)&&!seen.has(node+path),'Solo clips corporales lineales sin pistas repetidas')
      const input=values(from,sampler.input,'SCALAR')
      if(!times)times=input
      check(input.length===times.length&&input[0]===0&&input.every((v,i)=>v===times[i]&&Number.isFinite(v)&&(i===0||v>input[i-1])),'Las pistas deben compartir tiempos y empezar en 0')
      count+=input.length
      check(count<=1200000,'Exceso de muestras')
      const data=values(from,sampler.output,path==='rotation'?'VEC4':'VEC3')
      tracks.push({node:dst.get(from.doc.nodes[node].name),path,values:data})
      seen.add(node+path)
    }
    writer.clip(name,times,tracks)
  }
  return {bytes:writer.finish(),report:{clips:actions,bones:src.size}}
}
