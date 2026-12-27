// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {superficie} from './body-dedos.js'
const V=()=>new Vector3()
const suave=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
const dist=(a,b)=>a.p.distanceTo(b.p)
const clave=(j,n)=>j.findIndex(x=>x.name===n)
const punto=(j,i,h)=>V().fromArray(j[i].position).divideScalar(h)

// Secciones distales conectadas sobre aristas. Dos superficies próximas en el aire
// se tratan como ramas independientes hasta que comparten una arista.
function cortes(nodos,r){
 const resto=new Set(nodos.filter(a=>a.r>=r))
 const partes=[]
 while(resto.size){
   const g=new Set([resto.values().next().value])
   for(const a of g){
     resto.delete(a)
     for(const b of a.vecinos)if(resto.has(b))g.add(b)
   }
   if(g.size>=10)partes.push(g)
 }
 return partes.sort((a,b)=>b.size-a.size)
}
function centro(g,nivel){
 const c=V()
 let n=0
 for(const a of g)if(a.r>=nivel)for(const b of a.vecinos)if(b.r<nivel){
   c.add(a.p.clone().lerp(b.p,(a.r-nivel)/(a.r-b.r)));n++
 }
 return n>=4?c.divideScalar(n):null
}
// Una rama corta y lateral separada del bloque de dedos no basta por sí
// sola. Contrastar con la longitud y la dirección del pulgar opuesto.
function medirPulgar(nodos,j,lado,h,base,s){
 const otro=lado==='Left'?'Right':'Left'
 const referencia=[1,2,3].map(k=>punto(j,clave(j,otro+'HandThumb'+k),h))
 const desde=punto(j,clave(j,otro+'Hand'),h)
 const dir=referencia[2].clone().sub(desde)
 dir.x*=-1
 const largo=dir.length()
 if(largo<.035||largo>.105)return
 dir.normalize()
 let mejor
 for(const ang of [35,45,55,65,75]){
  const t=ang*Math.PI/180
  const eje=new Vector3(s*Math.sin(t),-Math.cos(t),0)
  let fin=0
  for(const a of nodos){a.r=V().subVectors(a.p,base).dot(eje);fin=Math.max(fin,a.r)}
  if(fin<.064||fin>.143)continue
  let prev,votos=0
  for(let r=fin-.013;r>=Math.max(.034,fin-.067);r-=.002){
   const partes=cortes(nodos,r)
   if(partes.length!==2){votos=0;continue}
   const [principal,g]=partes
   if(g.size>principal.size*.38||principal.size<65){votos=0;continue}
   if(!votos||!g.has(prev))votos=0
   prev=g.values().next().value
   if(++votos<4)continue
   const max=Math.max(...[...g].map(a=>a.r)),delta=max-r
   if(delta<.014||delta>.046||fin-max<.01)continue
   const pts=[0,.44,.77].map(x=>centro(g,r+x*delta))
   if(pts.some(v=>!v))continue
   const d=pts[2].clone().sub(base)
   if(d.length()/largo<.7||d.length()/largo>1.45||d.normalize().dot(dir)<.86)continue
   if(pts[2].y-base.y<-.062||pts[2].y-base.y>.024)continue
   const score=votos*delta*d.dot(dir)
   if(!mejor||score>mejor.score)mejor={score,pts,g,votos,eje,delta,r}
  }
 }
 return mejor
}
function vincular(r,j,lado,h,base,{indices,weights}){
 const ids=[1,2,3].map(k=>clave(j,lado+'HandThumb'+k))
 const palma=clave(j,lado+'Hand')
 for(let i=0;i<ids.length;i++)j[ids[i]].position=r.pts[i].toArray().map(x=>x*h)
 for(const a of r.g){
   const t=(V().subVectors(a.p,base).dot(r.eje)-r.r)/r.delta
   const f=suave(t/.32),q=suave((t-.18)/.42),v=suave((t-.53)/.41)
   for(const i of a.indices){
     indices.set([palma,...ids],4*i)
     weights.set([1-f,f*(1-q),f*q*(1-v),f*q*v],4*i)
   }
 }
}
function difundir(nodos,datos,indice){
 const mano=indice
 const {indices,weights}=datos
 const propios=new Set(nodos.filter(a=>{
  const k=4*a.i
  for(let j=k;j<k+4;j++)if(weights[j]&&(indices[j]<mano||indices[j]>mano+15))return false
  return true
 }))
 const filas=[...propios]
 if(!filas.length)return
 const iniciales=new Float64Array(16)
 const conectados=[]
 for(const a of filas){
  const k=a.i*4
  a.pesos=new Float64Array(16)
  for(let j=k;j<k+4;j++)if(weights[j])a.pesos[indices[j]-mano]+=weights[j]
  a.prev=a.pesos.slice()
  a.arcos=[]
  let total=0
  for(const b of a.vecinos)if(propios.has(b)){
   const peso=1/Math.max(.00024,dist(a,b))
   a.arcos.push([b,peso]);total+=peso
  }
  if(total){a.paso=.77/total;conectados.push(a)}
  for(let k=0;k<16;k++)iniciales[k]+=a.pesos[k]
 }
 let salto=0
 for(const a of conectados)for(const [b] of a.arcos)if(dist(a,b)<.002)
   for(let j=0;j<16;j++)salto=Math.max(salto,Math.abs(a.pesos[j]-b.pesos[j]))
 if(salto<.49)return
 // Difusión antes del truncamiento a los cuatro canales del GLB. Se
 // rechaza si una falange pierde más de tres cuartas partes de su peso.
 for(let t=0;t<42;t++){
   for(const a of conectados){
    const v=a.prev
    for(let k=0;k<16;k++)v[k]=.23*a.pesos[k]
    for(const [b,peso] of a.arcos){
     const u=peso*a.paso
     for(let k=0;k<16;k++)v[k]+=b.pesos[k]*u
    }
   }
   for(const a of conectados){const tmp=a.prev;a.prev=a.pesos;a.pesos=tmp}
 }
 const final=new Float64Array(16)
 for(const a of conectados){
  a.ids=Array.from({length:16},(_,i)=>i).sort((i,j)=>a.pesos[j]-a.pesos[i]).slice(0,4)
  a.suma=a.ids.reduce((s,j)=>s+a.pesos[j],0)
  for(const k of a.ids)final[k]+=a.pesos[k]/a.suma
 }
 if(iniciales.some((v,i)=>v>.01&&final[i]<v*.24))return
 for(const a of conectados)for(const i of a.indices)for(const [k,id]of a.ids.entries()){
   indices[4*i+k]=mano+id;weights[4*i+k]=a.pesos[id]/a.suma
 }
 return {salto,vertices:conectados.length}
}

export function repararPalmas(p,h,modelo,fit,datos,comprobar){
 if(fit.pose!=='A'||fit.manos?.length!==1||modelo.tri.count>1800000)return
 const j=fit.joints
 const cambios=[]
 for(const [lado,s] of [['Left',1],['Right',-1]]){
  const mano=clave(j,lado+'Hand'),base=punto(j,mano,h)
  if(base.x*s<.155||base.y<.39||base.y>.65)continue
  const nodos=superficie(p,h,modelo,base,new Vector3(0,-1,0),.158)
  if(nodos.length>12500||nodos.length<120)continue
  if(fit.manos[0].lado===lado){
   const difusion=difundir(nodos,datos,mano)
   if(difusion)cambios.push({lado,difusion})
   continue
  }
  const r=medirPulgar(nodos,j,lado,h,base,s)
  if(!r)continue
  const prev=j.map(k=>k.position),ids=datos.indices.slice(),w=datos.weights.slice()
  vincular(r,j,lado,h,base,datos)
  const v=comprobar()
  if([...v.fuera,...v.indeterminados].some(n=>n.startsWith(lado+'HandThumb'))){
    j.forEach((q,i)=>q.position=prev[i]);datos.indices.set(ids);datos.weights.set(w)
    cambios.push({lado,rechazo:'Pulgar sin paridad volumétrica'})
  }else cambios.push({lado,pulgar:{cortes:r.votos,vertices:r.g.size,separacion:r.delta},resto:'pasivo'})
 }
 return cambios
}
