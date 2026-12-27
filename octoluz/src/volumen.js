// SPDX-License-Identifier: MIT
import {Vector3,Matrix4} from 'three'
import {suave} from './face-voice.js'
import {verificar} from './face-glb.js'
// Corrección de volumen localizada en la banda donde los dos segmentos de
// la articulación participan en la piel. Los centros salen de la pose de enlace.
export function volumen(io,mesh,skin){
 const {leer,doc,forma}=io,inv=leer(skin.inverseBindMatrices,'MAT4')
 const indice=n=>skin.joints.findIndex(i=>doc.nodes[i].name===n)
 const centro=i=>new Vector3().setFromMatrixPosition(new Matrix4().fromArray(inv,i*16).invert())
 const resultado=[]
 for(const lado of ['Left','Right'])for(const [a,b,c,radio] of [['UpLeg','Leg','Foot',.139],['Arm','ForeArm','Hand',.133]]){
  const [i,j,k]=[a,b,c].map(n=>indice(lado+n))
  verificar(Math.min(i,j,k)>=0,'Cadena corporal incompleta')
  const eje=centro(k).sub(centro(i)).normalize(),o=centro(j),p=new Vector3()
  let vertices=0,max=0
  for(const g of mesh.primitives){
   const xyz=leer(g.attributes.POSITION,'VEC3'),h=leer(g.attributes.JOINTS_0,'VEC4',[5121,5123]),w=leer(g.attributes.WEIGHTS_0,'VEC4')
   const delta=new Map()
   for(let v=0;v<xyz.length/3;v++){
    p.fromArray(xyz,3*v).sub(o)
    if(p.lengthSq()>radio*radio*2)continue
    let x=0,y=0
    for(let d=4*v;d<4*v+4;d++){
     if(h[d]===i)x+=w[d]
     if(h[d]===j)y+=w[d]
    }
    const z=p.dot(eje)
    p.addScaledVector(eje,-z)
    const r=p.length(),s=4*x*y*suave(radio,0,Math.abs(z))*suave(radio*1.3,radio*.76,r)
    if(s<.001||r<.0001)continue
    const mm=Math.min(5,r*52)*s
    max=Math.max(max,mm)
    delta.set(v,p.multiplyScalar(mm*.001/r).toArray())
   }
   vertices+=delta.size
   g.targets.push({POSITION:forma(xyz.length/3,delta)})
  }
  verificar(vertices>0,'No hay transición de pesos entre '+lado+a+' y '+lado+b)
  const nombre='Volumen'+lado+b
  mesh.extras.targetNames.push(nombre)
  mesh.weights.push(0)
  for(const n of doc.nodes)if(doc.meshes[n.mesh]===mesh&&n.weights)n.weights.push(0)
  resultado.push({nombre,articulacion:lado+b,vertices,maximoMm:max})
 }
 return resultado
}
