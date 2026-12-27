// SPDX-License-Identifier: MIT
import {Vector3} from 'three'

// Ejes separadores de dos triángulos, incluidas las normales de arista
// en su propio plano para dos caras coplanarias. Una tangencia cuenta.
const p=new Vector3(),n=new Vector3(),m=new Vector3()
const u=[new Vector3(),new Vector3(),new Vector3()]
const v=[new Vector3(),new Vector3(),new Vector3()]
export function contactoCaras(a,b){
  function separa(e){
    const l=e.lengthSq()
    if(l<1e-30)return false
    const x=e.dot(a[0]),y=e.dot(a[1]),z=e.dot(a[2])
    const i=e.dot(b[0]),j=e.dot(b[1]),k=e.dot(b[2]),eps=1e-10*Math.sqrt(l)
    return Math.max(x,y,z)+eps<Math.min(i,j,k)||Math.max(i,j,k)+eps<Math.min(x,y,z)
  }
  for(let i=0;i<3;i++){
    u[i].subVectors(a[(i+1)%3],a[i])
    v[i].subVectors(b[(i+1)%3],b[i])
  }
  n.crossVectors(u[0],u[1]);m.crossVectors(v[0],v[1])
  if(n.lengthSq()<1e-30||m.lengthSq()<1e-30)return null
  if(separa(n)||separa(m))return false
  for(let i=0;i<3;i++){
    if(separa(p.crossVectors(n,u[i]))||separa(p.crossVectors(m,v[i])))return false
    for(const e of v)if(separa(p.crossVectors(u[i],e)))return false
  }
  return true
}

// Todas las caras con los tres vértices adscritos al mismo muslo.
// El descarte por cajas se hace después de aplicar la piel en cada clave.
export function vigilarMuslos({doc,leer,vertice}){
  const prim=doc.meshes[0].primitives[0],a=prim.attributes
  const indices=leer(prim.indices,'SCALAR',[5121,5123,5125])
  const id=leer(a.JOINTS_0,'VEC4',[5121,5123]),w=leer(a.WEIGHTS_0,'VEC4')
  const lado=doc.skins[0].joints.map(i=>['LeftUpLeg','RightUpLeg'].indexOf(doc.nodes[i].name))
  const etiquetas=new Int8Array(id.length/4),puntos=new Map(),caras=[[],[]]
  for(let j=0;j<id.length;j+=4){
    let k=j
    for(let i=j+1;i<j+4;i++)if(w[i]>w[k])k=i
    etiquetas[j/4]=lado[id[k]]
  }
  function punto(i){
    if(!puntos.has(i))puntos.set(i,new Vector3())
    return puntos.get(i)
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2],s=etiquetas[a]
    if(s>=0&&etiquetas[b]===s&&etiquetas[c]===s)caras[s].push({id:i/3,tri:[punto(a),punto(b),punto(c)]})
  }
  const informe={caras:caras.map(a=>a.length),muestras:0,pruebas:0,degeneradas:0,contactos:0,frames:0,primero:null}
  function paso(f){
    if(!caras[0].length||!caras[1].length)return
    informe.muestras++
    for(const [i,p] of puntos)vertice(i,p)
    let izq=Infinity,der=-Infinity
    for(const [j,lado] of caras.entries())for(const t of lado){
      const [a,b,c]=t.tri
      t.min=Math.min(a.x,b.x,c.x)
      t.max=Math.max(a.x,b.x,c.x)
      if(!j)izq=Math.min(izq,t.min)
      else der=Math.max(der,t.max)
    }
    if(izq>der)return
    const preparar=t=>{
      const [a,b,c]=t.tri
      t.y0=Math.min(a.y,b.y,c.y);t.y1=Math.max(a.y,b.y,c.y)
      t.z0=Math.min(a.z,b.z,c.z);t.z1=Math.max(a.z,b.z,c.z)
    }
    const candidatos=caras[1].filter(t=>t.max>=izq)
    candidatos.forEach(preparar)
    let contacto=false
    for(const a of caras[0]){
      if(a.min>der)continue
      preparar(a)
      for(const b of candidatos){
        if(a.min>b.max||b.min>a.max||a.y0>b.y1||a.y1<b.y0||a.z0>b.z1||a.z1<b.z0)continue
        informe.pruebas++
        const cruce=contactoCaras(a.tri,b.tri)
        if(cruce===null)informe.degeneradas++
        if(!cruce)continue
        contacto=true
        informe.contactos++
        informe.primero??={frame:f,caras:[a.id,b.id]}
      }
    }
    if(contacto)informe.frames++
  }
  return {paso,informe}
}
