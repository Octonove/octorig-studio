import fs from 'node:fs'
import {z} from 'zod'
import {assetPath,putAsset,glbInfo} from './files.js'
const num=z.number().finite()
const name=z.string().min(1).max(160)
const box=z.tuple([num,num,num,num])
const schema={file:z.string(),donors:z.array(name).min(1).max(128),recipients:z.tuple([name,name]),
  x:box,y:box,side:z.enum(['left','right']),transition:z.tuple([num,num]),
  limit:z.array(z.tuple([num,num,num.positive()])).min(2).max(32),dryRun:z.boolean().optional()}
const smooth=(a,b,t)=>{
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
const region=([lo,a,b,hi],x)=>smooth(lo,a,x)*(1-smooth(b,hi,x))
function interpolate(rows,y,k){
  if(y<=rows[0][0])return rows[0][k]
  const i=rows.findIndex(row=>row[0]>y)
  if(i<0)return rows.at(-1)[k]
  const [a,b]=[rows[i-1],rows[i]]
  return a[k]+(b[k]-a[k])*(y-a[0])/(b[0]-a[0])
}
// Limita la influencia conjunta de un brazo en un costado. La frontera en X
// y el ancho del fundido se miden por secciones de altura en la pose de enlace.
export function refine(source,a){
  const check=(v,m='Se requiere un GLB de un solo cuerpo con pesos Float32 y cuatro influencias')=>{if(!v)throw Error(m)}
  glbInfo(source)
  for(const rows of [a.x,a.y,a.transition,a.limit.map(r=>r[0])])
    check(rows.every((v,i)=>!i||v>rows[i-1]),'Los límites y alturas deben ser crecientes')
  const bytes=Buffer.from(source),len=bytes.readUInt32LE(12)
  const d=JSON.parse(bytes.toString('utf8',20,20+len))
  check(d.meshes.length===1&&d.meshes[0].primitives.length===1&&d.skins?.length===1&&d.buffers.length===1)
  const bones=d.skins[0].joints.map(i=>d.nodes[i].name)
  check(bones.every(Boolean)&&new Set(bones).size===bones.length,'Se necesitan nombres inequívocos')
  const ids=[...a.donors,...a.recipients].map(v=>bones.indexOf(v))
  check(!ids.includes(-1)&&new Set(ids).size===ids.length,'Hueso ausente o repetido')
  const [low,high]=ids.splice(-2),donors=new Set(ids)
  const attr=d.meshes[0].primitives[0].attributes
  check(attr.WEIGHTS_1===undefined&&bytes.toString('ascii',24+len,28+len)==='BIN\0')
  const count=d.accessors[attr.POSITION].count
  function vector(key,type,n){
    const v=d.accessors[attr[key]],view=d.bufferViews[v.bufferView]
    const Typed=v.componentType===5121?Uint8Array:v.componentType===5123?Uint16Array:Float32Array
    const start=view.byteOffset||0,end=start+view.byteLength
    check(count>0&&v.count===count&&v.type===type&&!v.normalized&&!v.sparse&&!view.byteStride&&!v.byteOffset&&view.buffer===0)
    check(view.byteLength===count*n*Typed.BYTES_PER_ELEMENT&&end<=d.buffers[0].byteLength&&28+len+end<=bytes.length)
    check(key==='JOINTS_0'?[5121,5123].includes(v.componentType):v.componentType===5126)
    if(key!=='POSITION'){
      check(d.accessors.filter(x=>x.bufferView===v.bufferView).length===1)
      check(d.bufferViews.every(q=>q===view||(q.byteOffset||0)>=end||(q.byteOffset||0)+q.byteLength<=start))
    }
    return new Typed(bytes.buffer,bytes.byteOffset+28+len+start,count*n)
  }
  const p=vector('POSITION','VEC3',3),j=vector('JOINTS_0','VEC4',4),w=vector('WEIGHTS_0','VEC4',4)
  check(bones.length<=2**(j.BYTES_PER_ELEMENT*8))
  let changed=0,maxDeviation=0
  for(let i=0;i<count;i++){
    const x=(a.side==='left'?1:-1)*p[3*i],y=p[3*i+1]
    const strength=region(a.x,x)*region(a.y,y)
    const weights=new Map(),add=(k,v)=>weights.set(k,(weights.get(k)||0)+v)
    for(let k=i*4;k<i*4+4;k++){
      check(j[k]<bones.length&&w[k]>=0&&w[k]<=1.00001)
      add(j[k],w[k])
    }
    const arm=[...weights].reduce((s,[id,w])=>s+(donors.has(id)?w:0),0)
    if(arm>.000001&&strength>0){
      const edge=interpolate(a.limit,y,1),band=interpolate(a.limit,y,2)
      const ratio=1-strength*(1-Math.min(1,smooth(edge-band,edge+band,x)/arm))
      if(ratio<.99999){
        const q=smooth(...a.transition,y),freed=arm*(1-ratio)
        for(const [id,v] of weights)if(donors.has(id))weights.set(id,v*ratio)
        add(low,freed*(1-q));add(high,freed*q)
        const top=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4)
        const total=top.reduce((s,t)=>s+t[1],0)
        check(total>0)
        for(let k=0;k<4;k++){
          j[i*4+k]=top[k]?.[0]??0
          w[i*4+k]=(top[k]?.[1]??0)/total
        }
        changed++
      }
    }
    maxDeviation=Math.max(maxDeviation,Math.abs(w[4*i]+w[4*i+1]+w[4*i+2]+w[4*i+3]-1))
  }
  check(maxDeviation<.001,'Pesos desnormalizados')
  return {bytes,changed,maxDeviation}
}
export function installWeights(tool){
  tool('octorig_weights','Ajusta en una copia el reparto de pesos de una axila. X local positiva para left, negativa para right. Usa x e y como [inicio,pleno,finPleno,fin], limit como filas [altura,distanciaAlEje,semiancho], transition entre dos vértebras.',schema,a=>{
    const {bytes,changed,maxDeviation}=refine(fs.readFileSync(assetPath(a.file)),a)
    return {changed,maxDeviation,...(!a.dryRun&&changed?putAsset(bytes,'pesos'):{saved:false})}
  })
}
