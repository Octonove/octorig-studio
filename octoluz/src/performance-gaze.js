// SPDX-License-Identifier: MIT
import {Vector3,Quaternion} from 'three'
import {tracksOf,sample} from './scene.js'
import {estacion} from './performance-scene.js'

// Evaluación de la dirección de cámara a partir del clip esquelético ya resuelto.
// Se comparte la dirección media de mirada. No se presupone que haya dos ojos.
export function direccionOcular(io,clip,anatomy,report){
 const {doc,leer}=io,nodos=doc.nodes,head=nodos.findIndex(n=>n.name==='Head')
 if(head<0||!anatomy.eyes.length)return null
 const escena=estacion('actor.glb','voz.wav',{...report,cara:{anatomy}})
 const track=tracksOf(escena).find(t=>t[0].channel==='position')
 const cadena=[]
 for(let id=head;id>=0;id=nodos.findIndex(n=>n.children?.includes(id))){
   if(cadena.length>128)throw Error('Jerarquía no válida')
   const canal=path=>{
      const c=clip.channels.find(c=>c.target.node===id&&c.target.path===path)
      return c?leer(clip.samplers[c.sampler].output,path==='rotation'?'VEC4':'VEC3'):null
   }
   cadena.unshift({r:canal('rotation'),p:canal('translation'),base:new Vector3().fromArray(nodos[id].translation??[0,0,0])})
 }
 const fijo=new Vector3(),giro=anatomy.audit?.giro||0
 if(giro)fijo.fromArray(anatomy.audit.centro).multiplyScalar(anatomy.eyes.length)
 else for(const o of anatomy.eyes)fijo.add(new Vector3(...o.center))
 fijo.divideScalar(anatomy.eyes.length)
 for(const j of cadena)fijo.sub(j.base)
 const limitar=x=>Math.min(.94,Math.max(-.94,x))
 return f=>{
   const origen=new Vector3(),q=new Quaternion()
   for(const j of cadena){
     const x=j.p?new Vector3().fromArray(j.p,3*Math.min(f,j.p.length/3-1)):j.base.clone()
     origen.add(x.applyQuaternion(q))
     if(j.r)q.multiply(new Quaternion().fromArray(j.r,4*Math.min(f,j.r.length/4-1)).normalize())
   }
   origen.add(fijo.clone().applyQuaternion(q))
   const d=new Vector3(...sample(track,f)).sub(origen).normalize().applyQuaternion(q.invert())
   return [limitar((Math.atan2(d.x,d.z)-giro)/.33),limitar(Math.asin(Math.max(-1,Math.min(1,d.y)))/.28)]
 }
}
