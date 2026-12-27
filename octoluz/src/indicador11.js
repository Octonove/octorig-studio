// SPDX-License-Identifier: MIT
import {Quaternion} from 'three'
import {abrirGLB} from './face-glb.js'
export function aceleracion(b,r){
 const apoyos=r.apoyos.slice().sort((a,b)=>a.inicio-b.inicio)
 const rangos=[[1,3],[5,8],[10,13],[22,24]].map(([i,j])=>[apoyos[i].inicio,apoyos[j].inicio])
 let ca=0,na=0,peorPaso=0
 const {doc,leer}=abrirGLB(b),clip=doc.animations.find(c=>c.name==='parkour')
 let peor=0,brazos=0,suma=0,n=0
 for(const c of clip.channels){
  if(c.target.path!=='rotation'||!/^(Left|Right)(UpLeg|Leg|Foot|ForeArm|Arm|Hand)$/.test(doc.nodes[c.target.node].name))continue
  const v=leer(clip.samplers[c.sampler].output,'VEC4'),factor=v.length===4*697?2:1
  const q=f=>new Quaternion().fromArray(v,f*4*factor).normalize()
  for(let f=1;f<273;f++){
   const a=2*q(f).angleTo(q(f-1).slerp(q(f+1),.5))*180/Math.PI
   if(/Arm|Hand/.test(doc.nodes[c.target.node].name))brazos=Math.max(brazos,a)
   else {peor=Math.max(peor,a);suma+=a*a;n++;if(rangos.some(([u,v])=>f>=u&&f<=v)){ca+=a*a;na++;peorPaso=Math.max(peorPaso,a)}}
  }
 }
 return {peorPaso,carrera:Math.sqrt(ca/na),aceleracion:peor,rms:Math.sqrt(suma/n),picoBrazo:brazos}
}
