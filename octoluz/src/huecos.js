// SPDX-License-Identifier: MIT
// Alojamiento en reposo. La envolvente puede tener doble pared, costuras o piezas huecas.
// El segundo diagnóstico nunca certifica anatomía ni modifica el veredicto del rig.
import {abrirGLB,verificar} from './face-glb.js'

function sondear(p,tri,puntos,min,max,resolucion,fraccion,rayos){
 const paso=Math.max(...max.map((v,k)=>v-min[k]))/resolucion
 const origen=min.map(v=>v-(2+fraccion)*paso)
 const dim=max.map((v,k)=>Math.ceil((v-origen[k])/paso)+3)
 const [nx,ny,nz]=dim,plano=nx*ny,total=plano*nz
 const salto=[1,nx,plano]
 const caras=new Uint8Array(total)
 const xyz=Float64Array.from(p,(v,k)=>(v-origen[k%3])/paso)
 const q=puntos.map(({position:a})=>a.map((v,k)=>(v-origen[k])/paso))
 let presupuesto=4e7
 // Cada celda representa un punto de la retícula. Solo se corta una conexión
 // si su segmento atraviesa un triángulo. No rellenar ni dilatar la coraza.
 for(let k=0;k<3;k++){
  const i=(k+1)%3,j=(k+2)%3
  for(let f=0;f<tri.length;f+=3){
   const a=3*tri[f],b=3*tri[f+1],c=3*tri[f+2]
   const x=xyz[a+i],y=xyz[a+j],z=xyz[a+k]
   const bx=xyz[b+i]-x,by=xyz[b+j]-y,bz=xyz[b+k]-z
   const cx=xyz[c+i]-x,cy=xyz[c+j]-y,cz=xyz[c+k]-z
   const det=bx*cy-cx*by
   if(Math.abs(det)<1e-12)continue
   const x0=Math.min(x,xyz[b+i],xyz[c+i]),x1=Math.max(x,xyz[b+i],xyz[c+i])
   const y0=Math.min(y,xyz[b+j],xyz[c+j]),y1=Math.max(y,xyz[b+j],xyz[c+j])
   const l=Math.ceil(x0),r=Math.floor(x1),d=Math.ceil(y0),u=Math.floor(y1)
   presupuesto-=(r-l+1)*(u-d+1)
   verificar(presupuesto>=0,'Demasiadas proyecciones para la comprobación de huecos')
   for(let v=d;v<=u;v++)for(let h=l;h<=r;h++){
    const s=((h-x)*cy-(v-y)*cx)/det,t=((v-y)*bx-(h-x)*by)/det
    if(s< -1e-9||t< -1e-9||s+t>1+1e-9)continue
    const cruce=Math.floor(z+s*bz+t*cz)
    caras[h*salto[i]+v*salto[j]+cruce*salto[k]]|=1<<k
   }
   if(!rayos)continue
   // Una salida libre desde el punto exacto veta el diagnóstico de encierro.
   for(let n=0;n<q.length;n++){
    const h=q[n][i],v=q[n][j]
    if(h<x0||h>x1||v<y0||v>y1)continue
    const s=((h-x)*cy-(v-y)*cx)/det,t=((v-y)*bx-(h-x)*by)/det
    if(s< -1e-9||t< -1e-9||s+t>1+1e-9)continue
    const delta=z+s*bz+t*cz-q[n][k]
    if(Math.abs(delta)<1e-5)rayos[n].superficie=true
    else rayos[n].cruces[2*k+Number(delta>0)]++
   }
  }
 }
 const cola=new Uint32Array(total)
 let primero=0,fin=1
 caras[0]|=8
 const visitar=id=>{
  if(!(caras[id]&8)){caras[id]|=8;cola[fin++]=id}
 }
 while(primero<fin){
  const n=cola[primero++],x=n%nx,y=Math.floor(n/nx)%ny
  if(x+1<nx&&!(caras[n]&1))visitar(n+1)
  if(x>0&&!(caras[n-1]&1))visitar(n-1)
  if(y+1<ny&&!(caras[n]&2))visitar(n+nx)
  if(y>0&&!(caras[n-nx]&2))visitar(n-nx)
  if(n+plano<total&&!(caras[n]&4))visitar(n+plano)
  if(n>=plano&&!(caras[n-plano]&4))visitar(n-plano)
 }
 const interiores=q.map(v=>{
  if(v.some((x,k)=>x<0||x>=dim[k]-1))return 0
  const n=Math.floor(v[0])+nx*Math.floor(v[1])+plano*Math.floor(v[2])
  let cerca=0
  for(const z of [0,plano])for(const y of [0,nx])for(const x of [0,1])if(!(caras[n+x+y+z]&8))cerca++
  return cerca
 })
 return {interiores,rejilla:{resolucion,paso,dim,exteriores:fin,total}}
}

export function revisarHuecos(bytes,rig){
 const {doc,leer}=abrirGLB(bytes),m=doc.meshes?.[0]?.primitives?.[0],puntos=rig?.joints
 verificar(m?.indices!=null&&(m.mode??4)===4&&puntos?.length>0&&puntos.length<=128&&
  puntos.every(a=>typeof a.name==='string'&&Array.isArray(a.position)&&a.position.length===3&&a.position.every(Number.isFinite)),
  'Se requieren articulaciones finitas y una primitiva corporal indexada')
 const p=leer(m.attributes.POSITION,'VEC3'),tri=leer(m.indices,'SCALAR',[5121,5123,5125])
 verificar(p.length<=3*300000&&tri.length<=3*500000&&tri.length%3===0&&p.every(Number.isFinite)&&tri.every(i=>i<p.length/3),
  'Malla no compatible con el control de huecos')
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 for(const i of tri)for(let k=0;k<3;k++){
  const v=p[3*i+k]
  min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v)
 }
 verificar(max.every((v,k)=>v>min[k]),'Malla sin volumen')
 const rayos=puntos.map(()=>({cruces:[0,0,0,0,0,0],superficie:false}))
 const a=sondear(p,tri,puntos,min,max,144,.29,rayos)
 const b=sondear(p,tri,puntos,min,max,256,.71)
 const previas=rig.anatomia?.volumen?.fuera??[]
 const articulaciones=puntos.map(({name},i)=>{
  const {cruces,superficie}=rayos[i]
  const vecinos=[a.interiores[i],b.interiores[i]]
  const estado=superficie?'limite':cruces.includes(0)?'exterior':
   vecinos.every(n=>n===8)?'alojada':vecinos.every(n=>n===0)?'accesible':'dudosa'
  return {nombre:name,estado,vecinos,cruces,fueraInicial:previas.includes(name)}
 })
 const contar=lista=>Object.fromEntries(['alojada','exterior','accesible','limite','dudosa'].map(k=>[k,lista.filter(a=>a.estado===k).length]))
 return {metodo:'inundacion-exterior/1',total:puntos.length,recuento:contar(articulaciones),
  fueraInicial:previas.length,segundaLectura:contar(articulaciones.filter(a=>a.fueraInicial)),
  anatomiaCertificada:false,conservarAvisos:true,rejillas:[a.rejilla,b.rejilla],articulaciones}
}
