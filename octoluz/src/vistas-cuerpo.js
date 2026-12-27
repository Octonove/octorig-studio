// SPDX-License-Identifier: MIT
import {Matrix4,Quaternion,Vector3} from 'three'
import {abrirGLB} from './face-glb.js'
import {texture,png,project,preview} from './face-view.js'

// Reconstrucción de la pose desde el GLB exportado, separada de los gestos faciales.
export function vistasCuerpo(bytes,report){
 const {doc,leer}=abrirGLB(bytes),piel=doc.skins[0],p=doc.meshes[0].primitives[0],a=p.attributes
 const pos=leer(a.POSITION,'VEC3'),juntas=leer(a.JOINTS_0,'VEC4',[5121,5123]),pesos=leer(a.WEIGHTS_0,'VEC4')
 const uv=a.TEXCOORD_0==null?null:leer(a.TEXCOORD_0,'VEC2'),map=uv&&texture(bytes,doc,p)
 const tri=leer(p.indices,'SCALAR',[5121,5123,5125]),tipo=doc.accessors[a.COLOR_0]?.type
 const color=tipo?leer(a.COLOR_0,tipo):null
 const clip=doc.animations[0],inv=leer(piel.inverseBindMatrices,'MAT4')
 const mat=piel.joints.map((id,j)=>{
   const pista=(nombre,tipo)=>{
     const x=clip.channels.find(c=>c.target.node===id&&c.target.path===nombre)
     return x?leer(clip.samplers[x.sampler].output,tipo):null
   }
   return {id,n:doc.nodes[id],T:pista('translation','VEC3'),R:pista('rotation','VEC4'),inversa:new Matrix4().fromArray(inv,16*j),m:new Matrix4(),fin:new Matrix4()}
 })
 for(const b of mat)b.padre=mat.find(n=>n.n.children?.includes(b.id))
 const v=new Vector3(),q=new Vector3(),uno=new Vector3(1,1,1),rot=new Quaternion(),xyz=pos.slice()
 const mano=report.movimiento.interaccion?.mano
 const animal=report.perfil==='cuadrupedo'
 const h=report.rig.height,f=report.tiempo.frames
 const pasos=[Math.round(report.tiempo.inicioVoz*.46),Math.floor(f/2),Math.min(f-1,report.tiempo.finVoz+18)]
 const N=448,ret=Buffer.alloc(3*N*N*6)
 const detalle=!!(mano?.length&&pasos.every(t=>mano[t]?.length===3))
 for(const [k,t] of pasos.entries()){
   for(const b of mat){
     if(b.T)v.fromArray(b.T,3*t);else v.fromArray(b.n.translation??[0,0,0])
     if(b.R)rot.fromArray(b.R,4*t).normalize();else rot.fromArray(b.n.rotation??[0,0,0,1])
     b.m.compose(v,rot,uno)
     if(b.padre)b.m.premultiply(b.padre.m)
     b.fin.multiplyMatrices(b.m,b.inversa)
   }
   for(let fila=0;fila<2;fila++){
     const lateral=fila&&detalle
     const origen=lateral?mano[t]:report.movimiento.raiz[t]
     const angulo=fila?(animal?1.48:.76):-.18,c=Math.cos(angulo),s=Math.sin(angulo)
     const span=lateral?.36:animal?2.16*h:1.28*h
     for(let i=0;i<pos.length/3;i++){
       v.set(0,0,0)
       for(let j=4*i;j<4*i+4;j++)if(pesos[j])v.addScaledVector(q.fromArray(pos,3*i).applyMatrix4(mat[juntas[j]].fin),pesos[j])
       const x=v.x-origen[0],z=v.z-origen[2]
       v.set(c*x+s*z,v.y,c*z-s*x).toArray(xyz,3*i)
     }
     const plano=project({pos:xyz,map,uv,tri,color,stride:tipo==='VEC4'?4:3},{cx:0,top:(lateral?origen[1]:.5*h)+span/2,span,cols:N,rows:N})
     const b=preview(plano)
     for(let y=0;y<N;y++)b.copy(ret,3*N*((fila*N+y)*3+k),3*N*y,3*N*(y+1))
   }
 }
 return {archivo:png(N*3,N*2,ret),pasos,detalle:detalle?'mano sin accesorio':'vista lateral',alcance:'Piel y huesos sin capa facial ni accesorios. Comprobar el contacto en la escena.'}
}