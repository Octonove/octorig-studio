// SPDX-License-Identifier: MIT
// Preparación del bloqueo de las palmas y recobro de los codos al abandonar
// la superficie. No se toca ninguna clave que tenga un pie o una mano en carga.
import {Quaternion,Vector3} from 'three'
import {segmentos,masaArticulada} from './body-segments.js'
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion(),grados=180/Math.PI
const kg=segmentos.flatMap(s=>[s.masa/2,s.masa/2])
const activo=(f,v)=>v.inicio<=f&&f<v.fin
function giro(de,a){
 const q=a.clone().multiply(de.clone().invert()).normalize(),v=V(q.x,q.y,q.z),s=v.length()
 return s<1e-10?V():v.multiplyScalar((q.w<0?-2:2)*Math.atan2(s,Math.abs(q.w))/s)
}
const paso=v=>v.lengthSq()<1e-18?Q():Q().setFromAxisAngle(v.clone().normalize(),v.length())
// Mínimos cuadrados en la tangente local. Cada clave libre contribuye a
// tres segundas diferencias, incluidas las dos a los lados del contacto.
export function enlazarBrazo(curva,libres,rigidez=.45){
 const q=curva.map(a=>a.clone().normalize()),ordenes=[libres,[...libres].reverse()]
 if(!Number.isFinite(rigidez)||rigidez<=0||libres.some(f=>!Number.isInteger(f)||f<2||f>=q.length-2))throw Error('Ventana de brazo inválida')
 for(let j=0;j<8;j++)for(const orden of ordenes)for(const f of orden){
  const u=q[f],d=giro(u,curva[f]).multiplyScalar(rigidez)
  for(const k of [-1,1])d.addScaledVector(giro(u,q[f+k]),4).sub(giro(u,q[f+2*k]))
  u.premultiply(paso(d.divideScalar(6+rigidez))).normalize()
 }
 return q
}
function muestra(rig,canal,f){
 const cache=new Map()
 function hueso(h){
  if(cache.has(h))return cache.get(h)
  const w=Q().fromArray(canal.get(h.node),4*f).normalize(),p=V()
  if(h.parent){
   const b=hueso(h.parent)
   p.copy(h.offset).applyQuaternion(b.w).add(b.p)
   w.premultiply(b.w)
  }
  const b={p,w}
  cache.set(h,b)
  return b
 }
 const b=Object.fromEntries([...rig.joints].map(([n,h])=>[n,hueso(h)]))
 const posiciones=masaArticulada(b),c=posiciones.reduce((s,p,k)=>s.addScaledVector(p,kg[k]),V())
 return {c,rel:posiciones.map(p=>p.sub(c))}
}
// En el primer y último instante de vuelo se conserva la contribución
// al momento de reacción XZ de la clave vecina en carga. Rotación mínima
// de la raíz en torno al CM, resuelta con el jacobiano de a × (R b).
function compensar(vecina,antes,despues){
 const q=Q()
 for(let n=0;n<5;n++){
  let xx=0,xz=0,zx=0,zz=0
  const error=V()
  for(let i=0;i<kg.length;i++){
   const k=kg[i],a=vecina.rel[i],b=despues.rel[i].clone().applyQuaternion(q)
   error.addScaledVector(V().crossVectors(a,antes.rel[i].clone().sub(b)),k)
   const d=a.dot(b)
   xx+=k*(d-b.x*a.x);xz-=k*b.x*a.z
   zx-=k*b.z*a.x;zz+=k*(d-b.z*a.z)
  }
  if(Math.hypot(error.x,error.z)<1e-10)return q
  const det=xx*zz-zx*xz
  if(Math.abs(det)<1e-10)return null
  q.premultiply(paso(V((zz*error.x-xz*error.z)/det,0,(xx*error.z-zx*error.x)/det))).normalize()
 }
 return null
}
export function estabilizarBrazos(_bytes,rig,raiz,giros,{contactos,apoyos,fps}){
 const N=raiz.values.length/3,canal=new Map(giros.map(g=>[g.node,g.values]))
 const informe={metodo:'transicion-brazos/1',ventanas:[],correccionMaxGrados:0,compensacionMaxGrados:0}
 const base=canal.get(rig.bones.Hips.node)
 const libre=f=>f>=2&&f<N-2&&![...apoyos,...contactos].some(v=>activo(f,v))
 const radio=Math.max(2,Math.round(fps*.16))
 for(let a=2;a<N-2;){
  if(!libre(a)){a++;continue}
  let b=a
  while(libre(b))b++
  const ini=a,fin=b-1;a=b
  if(fin<=ini)continue
  const limites=[ini-1,fin+1]
  const pistas=[]
  for(const [i,lado] of ['Left','Right'].entries()){
   if(rig.limbs[i].mangaFija||rig.limbs[i].munecaFija)continue
   const anclas=limites.filter(f=>contactos.some(v=>v.lado===lado&&activo(f,v)))
   if(!anclas.length)continue
   const libres=[]
   for(let f=ini;f<=fin;f++)if(anclas.some(k=>Math.abs(k-f)<=radio))libres.push(f)
   for(const nombre of ['Arm','ForeArm','Hand']){
    const v=canal.get(rig.bones[lado+nombre].node),origen=Array.from({length:N},(_,j)=>Q().fromArray(v,4*j))
    const destino=enlazarBrazo(origen,libres)
    pistas.push({v,origen,destino,libres})
   }
  }
  if(!pistas.length)continue
  const frames=[...new Set(pistas.flatMap(p=>p.libres))].sort((a,b)=>a-b)
  const medidas=Object.fromEntries([...limites,...frames].map(f=>[f,muestra(rig,canal,f)]))
  let pico=0
  for(const {v,origen,destino,libres} of pistas)for(const f of libres){
   pico=Math.max(pico,origen[f].angleTo(destino[f])*grados)
   destino[f].toArray(v,f*4)
  }
  const nuevas=Object.fromEntries(frames.map(f=>[f,muestra(rig,canal,f)]))
  const ajustes=limites.map((k,j)=>{
   const f=j?fin:ini
   return nuevas[f]?compensar(medidas[k],medidas[f],nuevas[f]):Q()
  })
  if(ajustes.some(q=>!q||q.angleTo(Q())>5/grados)){
   for(const {v,origen,libres} of pistas)for(const f of libres)origen[f].toArray(v,f*4)
   informe.ventanas.push({ini,fin,descartada:true})
   continue
  }
  const correccion=Math.max(...ajustes.map(q=>q.angleTo(Q())*grados))
  for(const f of frames){
   const t=(f-ini)/(fin-ini)
   const q=ajustes[0].clone().slerp(ajustes[1],t)
   const factor=Math.min(1,(radio+1-Math.min(f-ini,fin-f))/2)
   if(fin-ini>radio)q.slerp(Q(),1-factor)
   const d=medidas[f].c.clone().sub(nuevas[f].c.clone().applyQuaternion(q))
   Q().fromArray(base,4*f).premultiply(q).normalize().toArray(base,4*f)
   V().fromArray(raiz.values,3*f).add(d).toArray(raiz.values,3*f)
  }
  informe.ventanas.push({ini,fin,pico,correccion})
  informe.correccionMaxGrados=Math.max(informe.correccionMaxGrados,pico)
  informe.compensacionMaxGrados=Math.max(informe.compensacionMaxGrados,correccion)
 }
 return informe
}
