// SPDX-License-Identifier: MIT
import {Triangle,Vector3,Box3} from 'three'

// Distancia de superficies para dos mallas trianguladas ya certificadas
// como disjuntas. Basta el mínimo vértice-cara o arista-arista. No usar la
// distancia como sustituto del control de intersección.
const acotar=x=>Math.max(0,Math.min(1,x))
function segmentos(p,q,r,s,u,v,w){
  u.subVectors(q,p);v.subVectors(s,r);w.subVectors(p,r)
  const a=u.lengthSq(),b=u.dot(v),c=v.lengthSq(),d=u.dot(w),e=v.dot(w)
  const den=a*c-b*b
  let t=den>0?acotar((b*e-c*d)/den):0
  let z=c?(b*t+e)/c:0
  if(z<0||!c){z=0;t=a?acotar(-d/a):0}
  else if(z>1){z=1;t=a?acotar((b-d)/a):0}
  return w.addScaledVector(u,t).addScaledVector(v,-z).lengthSq()
}
export function distanciaDental(p,conjunto,mover,centroAlto,centroBajo){
  const u=new Vector3(),v=new Vector3(),w=new Vector3()
  function caras(tri,movil,centro){
    const centrales=new Set(centro),puntos=new Map()
    return tri.map(ids=>{
      const a=ids.map(i=>{
        if(!puntos.has(i)){
          const origen=[p[3*i],p[3*i+1],p[3*i+2]]
          const x=new Vector3().fromArray(origen)
          if(movil)x.add(v.fromArray(mover(i,origen)[3]))
          puntos.set(i,x)
        }
        return puntos.get(i)
      })
      return {ids,a,t:new Triangle(...a),caja:new Box3().setFromPoints(a),central:centrales.has(ids[0])}
    })
  }
  const alta=caras(conjunto.superior,false,centroAlto),baja=caras(conjunto.inferior,true,centroBajo)
  let min=Infinity,centro=Infinity,par=null
  for(const a of alta)for(const b of baja){
    const media=a.central&&b.central
    const l=a.caja,h=b.caja
    const x=Math.max(0,l.min.x-h.max.x,h.min.x-l.max.x)
    const y=Math.max(0,l.min.y-h.max.y,h.min.y-l.max.y)
    const z=Math.max(0,l.min.z-h.max.z,h.min.z-l.max.z)
    if(x*x+y*y+z*z>=(media?centro:min))continue
    let d=Infinity
    for(const i of a.a)d=Math.min(d,b.t.closestPointToPoint(i,w).distanceToSquared(i))
    for(const i of b.a)d=Math.min(d,a.t.closestPointToPoint(i,w).distanceToSquared(i))
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)
      d=Math.min(d,segmentos(a.a[i],a.a[(i+1)%3],b.a[j],b.a[(j+1)%3],u,v,w))
    if(d<min){min=d;par={superior:a.ids,inferior:b.ids}}
    if(media&&d<centro)centro=d
  }
  return {distancia3D:Math.sqrt(min),incisivos3D:Math.sqrt(centro),par}
}
