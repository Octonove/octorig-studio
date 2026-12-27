// SPDX-License-Identifier: MIT
import {abrirGLB,verificar} from './face-glb.js'
import {rotar} from './skull.js'
// Cambio de base temporal para el corte y los campos de deformación.
// Los huesos, las pistas y las matrices inversas nunca se reescriben.
export function marco(anatomy){
 const angulo=anatomy.audit?.giro||0
 const cx=angulo?rotar(anatomy.audit.centro,angulo)[0]:0
 const local=p=>{const q=rotar(p,angulo);q[0]-=cx;return q}
 const cara=structuredClone(anatomy)
 if(angulo)for(const o of [...cara.eyes,...cara.mouths])o.center=local(o.center)
 const transformar=(bytes,restituir=false)=>{
   if(!angulo)return bytes
   const copia=Buffer.from(bytes)
   const {doc,leer,cerrar}=abrirGLB(copia),m=doc.meshes[0]
   const usados=new Set(),a=restituir?-angulo:angulo,c=Math.cos(a),s=Math.sin(a)
   function girar(id,trasladar=false){
     if(id===undefined||usados.has(id))return
     usados.add(id)
     const ac=doc.accessors[id],d=ac.type==='VEC4'?4:3
     let v
     if(ac.sparse){
       const sv=ac.sparse.values,b=doc.bufferViews[sv.bufferView]
       const off=28+copia.readUInt32LE(12)+(b.byteOffset??0)+(sv.byteOffset??0)
       verificar(ac.componentType===5126&&off+ac.sparse.count*12<=copia.length,'Forma en marco craneal inválida')
       v=new Float32Array(copia.buffer,copia.byteOffset+off,ac.sparse.count*3)
     }else if(ac.bufferView!==undefined)v=leer(id,ac.type)
     else return
     const origen=trasladar&&restituir?cx:0,destino=trasladar&&!restituir?cx:0
     for(let j=0;j<v.length;j+=d){
       const x=v[j]+origen,z=v[j+2]
       v[j]=x*c-z*s-destino;v[j+2]=x*s+z*c
     }
     if(ac.min||ac.max){
       const ceros=ac.sparse&&ac.sparse.count<ac.count
       ac.min=Array(d).fill(ceros?0:Infinity);ac.max=Array(d).fill(ceros?0:-Infinity)
       for(let j=0;j<v.length;j++){
         const k=j%d
         ac.min[k]=Math.min(ac.min[k],v[j]);ac.max[k]=Math.max(ac.max[k],v[j])
       }
     }
   }
   for(const p of m.primitives){
     girar(p.attributes.POSITION,true);girar(p.attributes.NORMAL);girar(p.attributes.TANGENT)
     for(const t of p.targets??[]){girar(t.POSITION);girar(t.NORMAL);girar(t.TANGENT)}
   }
   if(restituir){
     for(const o of m.extras?.octoluzOrbits??[])o.yaw=(o.yaw??0)+angulo*180/Math.PI
     doc.nodes.find(n=>n.mesh===0).extras.octoluzAnatomy=anatomy
   }
   return cerrar()
 }
 return {cara,transformar}
}