// SPDX-License-Identifier: MIT
// Reconstruir en el espacio de escena las arcadas de la familia variable, incluso
// si piel y mucosa reciben una mezcla distinta de cuello y cabeza.
import {Vector3,Quaternion,Matrix4} from 'three'
import {abrirGLB,verificar} from './face-glb.js'
import {limites,arbol,actualizar,choque,sparse} from './contacto-3d.js'

export function revisarArcadas(bytes,clip='actuacion'){
 const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0]
 const p=m.primitives.find(p=>p.extras?.octoluzOral?.length)
 const oral=p?.extras?.octoluzOral
 if(oral?.length!==1||oral[0].metodo!=='arcadas/1')return {estado:'sin_etiquetas',muestras:0}
 const o=oral[0],N=m.extras.targetNames.length
 const nodo=doc.nodes.findIndex(n=>n.mesh===0&&n.skin!==undefined)
 const a=doc.animations.find(g=>g.name===clip),skin=doc.skins[doc.nodes[nodo].skin]
 const inv=leer(skin.inverseBindMatrices,'MAT4')
 const attrs=p.attributes,P=leer(attrs.POSITION,'VEC3'),J=leer(attrs.JOINTS_0,'VEC4',[5121,5123]),W=leer(attrs.WEIGHTS_0,'VEC4')
 const indices=leer(p.indices,'SCALAR',[5125,5123])
 const padres=new Map()
 for(const [i,n] of doc.nodes.entries())for(const h of n.children||[])padres.set(h,i)
 const canales=new Map()
 for(const c of a.channels){
  const k=c.target.node,t=c.target.path,s=a.samplers[c.sampler]
  verificar((s.interpolation??'LINEAR')==='LINEAR','Se requieren pistas lineales')
  if(!canales.has(k))canales.set(k,{})
  canales.get(k)[t]={val:leer(s.output,t==='weights'?'SCALAR':t==='rotation'?'VEC4':'VEC3'),reloj:s.input}
 }
 const {val:pesos,reloj}=canales.get(nodo).weights,tiempos=leer(reloj,'SCALAR')
 verificar(tiempos.length<=1200&&pesos.length===N*tiempos.length&&o.primero===0&&o.bordes<=4096&&p.targets.length===N,'Dimensiones orales inválidas')
 const grupos=['labioSuperior','labioInferior','arcadaSuperior','arcadaInferior','lengua']
 const fin=o.bordes*15,partes=grupos.map(()=>[]),puntos=new Map(),orden=[],huesos=new Map()
 const clase=i=>{
  if(i<fin){
   const f=i%15
   return f<=2?0:f>=12?1:-1
  }
  for(const [j,[desde,n]] of [...o.arcadas,o.lengua].entries())if(i>=desde&&i<desde+n)return j+2
  // Bandas interpoladas en labios34 después de la construcción del interior.
  if(m.extras.labios34&&i>=P.length/3-m.extras.labios34.verticesNuevos)return -2
  return -1
 }
 function punto(i){
  if(puntos.has(i))return puntos.get(i)
  const pt={i,x:P[i*3]*1000,y:P[i*3+1]*1000,z:P[i*3+2]*1000,d:[],piel:[]}
  for(let h=4*i;h<4*i+4;h++)if(W[h]>0){
   const j=J[h]
   if(!huesos.has(j))huesos.set(j,{inv:new Matrix4().fromArray(inv,16*j),M:new Matrix4(),id:skin.joints[j]})
   pt.piel.push({w:W[h],m:huesos.get(j).M.elements})
  }
  puntos.set(i,pt)
  return pt
 }
 for(let i=0;i<indices.length;i+=3){
  const v=indices.subarray(i,i+3),tipos=Array.from(v,clase),g=tipos.find(k=>k>=0)
  if(g===undefined||tipos.some(k=>k!==g&&k!==-2))continue
  partes[g].push({a:punto(v[0]),b:punto(v[1]),c:punto(v[2]),n:1,id:i/3})
 }
 verificar(partes.every(g=>g.length>0),'Boca sin superficies suficientes')
 for(const [k,target] of p.targets.entries()){
  const datos=sparse(bytes,doc,target.POSITION,P.length/3)
  if(!datos)continue
  const [ids,d]=datos
  for(let j=0;j<ids.length;j++)puntos.get(ids[j])?.d.push([k,d[3*j],d[3*j+1],d[3*j+2]])
 }
 const bvh=partes.map(g=>arbol(g,orden)),tri=partes.flat(),vertices=[...puntos.values()]
 const clave=new Float64Array(N)
 const matrices=new Map()
 function mundo(id,f,g,t){
  if(matrices.has(id))return matrices.get(id)
  const n=doc.nodes[id],c=canales.get(id)||{}
  verificar(!n.matrix,'Matriz no descompuesta')
  for(const x of Object.values(c))if(x.reloj!==reloj){
   const T=leer(x.reloj,'SCALAR')
   verificar(T.length===tiempos.length&&T.every((u,i)=>u===tiempos[i]),'Relojes distintos')
  }
  function v(chan,base){
   const x=c[chan]?.val
   return x?new Vector3().fromArray(x,f*3).lerp(new Vector3().fromArray(x,g*3),t):new Vector3(...(n[chan]||base))
  }
  const r=c.rotation?.val,q=r?new Quaternion().fromArray(r,4*f).slerp(new Quaternion().fromArray(r,4*g),t):new Quaternion(...(n.rotation||[0,0,0,1]))
  const M=new Matrix4().compose(v('translation',[0,0,0]),q,v('scale',[1,1,1]))
  if(padres.has(id))M.premultiply(mundo(padres.get(id),f,g,t))
  matrices.set(id,M)
  return M
 }
 let cruces=0,afectadas=0
 const pares={},muestras=2*tiempos.length-1
 for(let k=0;k<muestras;k++){
  const f=k>>1,g=(k+1)>>1,t=(k%2)/2
  matrices.clear()
  for(const h of huesos.values())h.M.multiplyMatrices(mundo(h.id,f,g,t),h.inv)
  for(let i=0;i<N;i++)clave[i]=pesos[f*N+i]*(1-t)+pesos[g*N+i]*t
  for(const pt of vertices){
   let x=P[3*pt.i],y=P[3*pt.i+1],z=P[3*pt.i+2]
   for(const [i,a,b,c] of pt.d){
    const u=clave[i];x+=a*u;y+=b*u;z+=c*u
   }
   pt.x=pt.y=pt.z=0
   for(const {m,w} of pt.piel){
    pt.x+=1000*w*(x*m[0]+y*m[4]+z*m[8]+m[12])
    pt.y+=1000*w*(x*m[1]+y*m[5]+z*m[9]+m[13])
    pt.z+=1000*w*(x*m[2]+y*m[6]+z*m[10]+m[14])
   }
   verificar(Number.isFinite(pt.x+pt.y+pt.z),'Superficie oral inválida')
  }
  for(const a of tri)limites(a)
  for(const i of orden)actualizar(i)
  const previo=cruces
  for(let i=0;i<bvh.length;i++)for(let j=i+1;j<bvh.length;j++){
   const etiqueta=grupos[i]+'-'+grupos[j]
   const par=pares[etiqueta]??={muestras:0,cruces:0,mayorMm:0}
   const n=par.cruces
   choque(bvh[i],bvh[j],(a,b,l)=>{
    par.cruces++;cruces++
    if(l>par.mayorMm)Object.assign(par,{mayorMm:l,clave:k/2,caras:[a.id,b.id]})
   })
   if(par.cruces>n)par.muestras++
  }
  if(cruces>previo)afectadas++
 }
 return {estado:cruces?'cruces_pendientes':'sin_cruces_muestreados',metodo:'arcadas/1, triángulos deformados con los pesos originales, claves y mitades',muestras,cruces,afectadas,pares,vertices:vertices.length,caras:tri.length}
}
