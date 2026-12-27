// SPDX-License-Identifier: MIT
// Refinamiento de la transición de labio a mucosa. Conserva los índices de piel y dentición.
import {abrirGLB,verificar} from './face-glb.js'

const cero=[0,0,0]
const combinar=(a,b,t)=>a.map((x,k)=>x+(b[k]-x)*t)
const interpolar=(a,b,x)=>{const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)}
function disperso(bytes,doc,id){
 const a=doc.accessors[id],s=a.sparse
 verificar(a.type==='VEC3'&&a.componentType===5126&&a.bufferView===undefined,'Se requiere una forma dispersa de posición')
 const datos=new Map()
 if(!s)return datos
 function vista(v,Clase,n){
   const b=doc.bufferViews[v.bufferView],offset=v.byteOffset??0
   const inicio=28+bytes.readUInt32LE(12)+(b?.byteOffset??0)+offset
   verificar(b?.buffer===0&&Number.isSafeInteger(inicio)&&Number.isSafeInteger(offset)&&offset>=0&&inicio>=0&&
     n*4+offset<=b.byteLength&&inicio+n*4<=bytes.length,'Forma de boca fuera de rango')
   return new Clase(bytes.buffer,bytes.byteOffset+inicio,n)
 }
 verificar(s.indices.componentType===5125&&s.count<=a.count&&s.count>0,'Índices no previstos')
 const ids=vista(s.indices,Uint32Array,s.count),d=vista(s.values,Float32Array,3*s.count)
 for(let i=0;i<ids.length;i++)datos.set(ids[i],[d[3*i],d[3*i+1],d[3*i+2]])
 return datos
}
function sustituir(io,p,formas,n){
 for(const [i,t] of p.targets.entries()){
  io.forma(n,new Map([...formas[i]].sort(([a],[b])=>a-b)))
  io.doc.accessors[t.POSITION]=io.doc.accessors.pop()
 }
}
function rango(a,p){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 for(let j=0;j<p.length;j++){
  const i=j%3
  min[i]=Math.min(min[i],p[j]);max[i]=Math.max(max[i],p[j])
 }
 a.min=min;a.max=max
}
export function labios34(bytes,report){
 const cara=report?.cara,lista=cara?.anatomy?.mouths,m=lista?.[0]
 if(report?.perfil!=='bipedo'||lista?.length!==1||m.kind!=='lips'||m.gap>0||!(m.width>.015&&m.width<.22))return bytes
 const b=Buffer.from(new Uint8Array(bytes)),io=abrirGLB(b),{doc,leer}=io
 const mesh=doc.meshes?.[0],p=mesh?.primitives?.[0],q=mesh?.primitives?.[1],N=mesh?.extras?.targetNames
 const oral=q?.extras?.octoluzOral?.[0],a=q?.extras?.anclajes
 if(mesh?.extras?.labios34||oral?.metodo!=='arcadas/1'||!Array.isArray(a)||oral.primero!==0||
   !N||N.length!==q.targets?.length||N.length!==p.targets?.length||!N.includes('Apertura1'))return bytes
 const filas=oral.bordes,limite=filas*15
 if(!Number.isSafeInteger(filas)||filas<15||filas>4096||a.length!==10*filas)return bytes
 const ids=a.filter(x=>x[2]===1)
 if(ids.length!==filas*2||ids.some(([i],j)=>i!==(j>>1)*15+14*(j%2)))return bytes
 const atributos=Object.entries(q.attributes).map(([nombre,id])=>{
  const ac=doc.accessors[id],tipo=ac.type,dim={VEC3:3,VEC4:4}[tipo]
  verificar(dim&&['POSITION','NORMAL','COLOR_0','WEIGHTS_0','JOINTS_0'].includes(nombre),'Atributo oral inesperado')
  const v=leer(id,tipo,[5126,5123,5121])
  return {nombre,id,tipo,dim,v}
 })
 const n=doc.accessors[q.attributes.POSITION].count
 if(n<limite||atributos.some(({dim,v})=>v.length!==dim*n))return bytes
 const P=leer(p.attributes.POSITION,'VEC3'),Q=leer(q.attributes.POSITION,'VEC3')
 const [cx,cy,cz]=m.center,w=m.width
 const original=leer(q.indices,'SCALAR',[5125]),tri=[],anillos=new Map()
 // Las dos filas vecinas de cada borde comparten pesos de la cabeza y se interpolan por sección.
 for(const [k,id]of ids){
  const paso=k%15===0?1:-1
  const base=n+anillos.size*2
  if(!Number.isInteger(id)||id<0||id>=P.length/3||Math.abs(P[3*id]-cx)>.66*w||
    Math.hypot(...[0,1,2].map(j=>P[3*id+j]-Q[3*k+j]))>w*1e-5)return bytes
  anillos.set(k,{paso,base})
 }
 // Reemplazar cada banda entera, sin dejar un vértice nuevo sobre el borde de un triángulo intacto.
 let bandas=0
 for(let j=0;j<original.length;){
  const l=original[j],r=original[j+1]
  const u=l%15===0?l:l+1,v=r%15===0?r:r+1
  if(l<limite&&r<limite&&anillos.has(u)&&anillos.has(v)&&u%15===v%15&&
    original[j+2]===l+1&&original[j+3]===l+1&&original[j+4]===r&&original[j+5]===r+1){
   const seccion=k=>{
    const {paso,base}=anillos.get(k),s=[k,base,base+1,k+paso]
    return paso>0?s:s.reverse()
   }
   const A=seccion(u),B=seccion(v)
   for(let h=0;h<3;h++)tri.push(A[h],B[h],A[h+1],A[h+1],B[h],B[h+1])
   bandas++;j+=6
  }else{tri.push(l,r,original[j+2]);j+=3}
 }
 if(bandas!==2*cara.cuts?.[0])return bytes
 const F=p.targets.map(t=>disperso(b,doc,t.POSITION)),G=q.targets.map(t=>disperso(b,doc,t.POSITION))
 const iA=N.indexOf('Apertura1')
 // Volumen del bermellón y surco en reposo. La misma función actúa en ambas caras de la incisión.
 const cambios=new Map()
 for(let i=0;i<P.length/3;i++){
  const j=i*3,u=Math.abs(P[j]-cx)/w,v=(P[j+1]-cy-(m.curve||0)*Math.min(1,4*u*u))/w,z=(P[j+2]-cz)/w
  if(u>=.61||Math.abs(v)>.27||Math.abs(z)>.26)continue
  const f=interpolar(.61,.24,u)*interpolar(.26,.12,Math.abs(z))*interpolar(.27,.088,Math.abs(v))
  const roll=Math.exp(-(((Math.abs(v)-.053)/.047)**2))
  const d=[0,w*f*.007*(Math.exp(-(((u-.145)/.087)**2))-.43),w*f*(.009*roll-.009*Math.exp(-((v/.027)**2)))]
  cambios.set(i,d)
  for(let k=0;k<3;k++)P[j+k]+=d[k]
  // La comisura permanece contenida. La zona media articula las vocales y el cierre.
  for(const [canal,k]of [[iA,.164],[N.indexOf('Sellado'),.24],[N.indexOf('Redondeo1'),.066],[N.indexOf('Estirar'),.074]]){
   const x=F[canal]?.get(i)
   if(x)F[canal].set(i,x.map(t=>t*(1+k*f)))
  }
 }
 for(const [k,id,peso]of a){
  const d=cambios.get(id)??cero
  for(let j=0;j<3;j++)Q[k*3+j]+=d[j]*peso
  for(let c=0;c<G.length;c++){
   const ref=F[c].get(id)??cero,propio=G[c].get(k)??cero
   if(ref!==cero||propio!==cero)G[c].set(k,combinar(propio,ref,peso**4))
  }
 }
 const total=n+anillos.size*2
 for(const {nombre,id,tipo,dim,v} of atributos){
  const salida=new v.constructor(total*dim)
  salida.set(v)
  for(const [k,{paso,base}]of anillos)for(const h of [0,1]){
   const t=(h+1)/3
   const v0=Array.from(v.slice(k*dim,(k+1)*dim)),v1=Array.from(v.slice((k+paso)*dim,(k+paso+1)*dim))
   let x=combinar(v0,v1,t)
   if(nombre==='POSITION'){
    // Sección convexa, con un espesor que decrece hasta desaparecer en las comisuras.
    x[1]+=paso*w*.0014*interpolar(.51,.28,Math.abs(x[0]-cx)/w)*4*t*(1-t)
   }else if(nombre==='NORMAL'){
    x[2]+=.35*(1-t)
    const l=Math.hypot(...x)||1
    x=x.map(a=>a/l)
   }else if(nombre==='WEIGHTS_0'||nombre==='JOINTS_0')x=v0
   salida.set(x,(base+h)*dim)
  }
  io.atributo(salida,tipo,{rango:nombre==='POSITION',target:34962,sustituir:id})
 }
 for(const [k,{paso,base}]of anillos)for(const gestos of G){
  const a=gestos.get(k)??cero,b=gestos.get(k+paso)??cero
  if(a===cero&&b===cero)continue
  for(let j=0;j<2;j++)gestos.set(base+j,combinar(a,b,(j+1)/3))
 }
 // En la región central, predecir la separación de las dos orillas en cada muestra del diálogo.
 // Los incrementos son lineales entre claves y los anclajes comparten el sistema de la cabeza.
 const clip=doc.animations?.[0],pista=clip?.channels.find(c=>c.target.path==='weights')
 const sampler=pista&&clip.samplers[pista.sampler]
 if(!sampler||!['LINEAR','STEP'].includes(sampler.interpolation??'LINEAR'))return bytes
 const dialogo=leer(sampler.output,'SCALAR')
 if(dialogo.length!==N.length*doc.accessors[sampler.input].count||dialogo.length*filas>4e7)return bytes
 const factores=N.map(n=>/^Apertura/.test(n)?.8:/^ArcoMandibula/.test(n)?.71:/^Sonrisa/.test(n)?.66:/^Lengua/.test(n)?.61:1)
 let abertura=0,contactos=0
 for(let i=0;i<filas;i++){
  const alto=ids[2*i][1],bajo=ids[2*i+1][1]
  if(Math.abs(P[alto*3]-cx)>.21*w)continue
  if(Math.hypot(...[0,1,2].map(k=>P[alto*3+k]-P[bajo*3+k]))>w*1e-5)return bytes
  const v=(F[iA].get(alto)??cero)[1]-(F[iA].get(bajo)??cero)[1]
  if(v<0||v>.39*w)return bytes
  const pasos=F.map((mapa,k)=>((mapa.get(alto)??cero)[1]-(mapa.get(bajo)??cero)[1])*factores[k])
  for(let f=0;f<dialogo.length;f+=N.length){
   let espacio=0
   for(let k=0;k<N.length;k++)espacio+=dialogo[f+k]*pasos[k]
   if(!Number.isFinite(espacio)||espacio<-.00001||espacio>.39*w)return bytes
  }
  abertura=Math.max(abertura,v);contactos++
 }
 if(contactos<4||abertura<.04*w)return bytes
 rango(doc.accessors[p.attributes.POSITION],P)
 io.atributo(Uint32Array.from(tri),'SCALAR',{target:34963,sustituir:q.indices})
 sustituir(io,p,F,P.length/3);sustituir(io,q,G,total)
 mesh.extras.labios34={metodo:'bermellon/1',filas,contactos,abertura,bandas,verticesNuevos:total-n,verticesPiel:cambios.size}
 return io.cerrar()
}
