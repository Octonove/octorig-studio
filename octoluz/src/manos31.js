// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {superficie} from './body-dedos.js'
import {medirVolumen} from './volumen-corporal.js'

const s=x=>Math.max(0,Math.min(1,x))
const suave=x=>s(x)**2*(3-2*s(x))
const V=()=>new Vector3()

// Regularizar sobre el grafo soldado, incluidas las transiciones pulgar-palma
// y muñeca-manga. Mantener el límite de cuatro componentes en cada iteración.
export function regularTransicion(p,h,modelo,fit,{indices,weights,metrics}){
 const {joints}=fit
 if(!modelo.tri.count||modelo.tri.count>1800000||!joints?.length)return []
 const anclajes=metrics.mangas?.unidas||[]
 const simple=fit.pose==='A'&&fit.manos?.length===1
 const fusion=fit.pose==='vertical'&&anclajes.length===1&&!fit.manos?.length
 if(!simple&&!fusion)return []
 const resultados=[]
 for(const lado of ['Left','Right']){
  if(fusion&&!anclajes.includes(lado))continue
  const id=n=>joints.findIndex(j=>j.name===lado+n)
  const muneca=id('Hand'),codo=id('ForeArm')
  if(muneca<0||codo<0)continue
  const origen=V().fromArray(joints[muneca].position).divideScalar(h)
  const antebrazo=V().fromArray(joints[codo].position).divideScalar(h)
  const eje=antebrazo.clone().sub(origen),largo=eje.length()
  if(largo<.085||largo>.235||Math.abs(origen.x)<.11||origen.y<.37||origen.y>.65)continue
  const centro=origen.clone().lerp(antebrazo,.45)
  const nodos=superficie(p,h,modelo,centro,eje.normalize(),largo*.55+.156)
  if(nodos.length>22000||nodos.length<120)continue
  const delBrazo=joints.map(a=>a.name.startsWith(lado)&&/(Arm|Hand|Shoulder)/.test(a.name))
  const deLosDedos=joints.map(a=>a.name.startsWith(lado+'Hand')&&!a.name.endsWith('Hand'))
  const coordenada=a=>V().subVectors(a.p,origen).dot(eje)
  const iniciales=new Float64Array(joints.length),finales=new Float64Array(joints.length)
  for(const a of nodos){
   a.ids=indices.slice(4*a.i,4*a.i+4)
   a.pesos=weights.slice(4*a.i,4*a.i+4)
   a.hacia=coordenada(a)
   a.radial=a.p.distanceTo(origen.clone().addScaledVector(eje,Math.max(0,Math.min(largo,a.hacia))))
   a.palma=a.hacia<.03&&a.radial<.133
   a.total=0
   for(let j=0;j<4;j++){
    iniciales[a.ids[j]]+=a.pesos[j]
    if(delBrazo[a.ids[j]])a.total+=a.pesos[j]
   }
  }
  const filas=[]
  // Con la palma opuesta oculta no hay referencia bilateral de flexión.
  // Preservar el apoyo principal de pulgar e índice y amortiguar el
  // cambio hacia la mitad cubital de la palma.
  const anclar=simple&&fit.manos[0].lado===lado&&metrics.passive.length===15
  const zona=joints.map(j=>j.name.startsWith(lado+'HandThumb')||j.name.startsWith(lado+'HandIndex'))
  for(const a of nodos){
   if(!a.vecinos.size)continue
   let grado=suave((.153-a.radial)/.055)*suave((a.p.y-.315)/.06)*suave((.805-a.p.y)/.074)*
    suave((Math.abs(a.p.x)-.052)/.047)
   if(anclar&&a.hacia<.03){
     const apoyo=a.pesos.reduce((sum,w,i)=>sum+(zona[a.ids[i]]?w:0),0)
     grado*=1-suave(apoyo/.39)
   }
   if(!grado||!fusion&&!a.total&&![...a.vecinos].some(b=>b.total>.00001))continue
   const arcos=[...a.vecinos].map(b=>[b,1/Math.max(.00021,a.p.distanceTo(b.p))])
   const suma=arcos.reduce((m,b)=>m+b[1],0)
   for(const arco of arcos)arco[1]*=.72*grado/suma
   arcos.push([a,1-.72*grado])
   filas.push({a,arcos})
  }
  if(!filas.length)continue
  const pasos=fusion?165:24
  const d=new Float64Array(joints.length)
  for(let it=0;it<pasos;it++){
   for(const {a,arcos} of filas){
    if(simple&&a.palma&&it>=12)continue
    const ks=[]
    for(const [b,r]of arcos)for(let k=0;k<4;k++)if(b.pesos[k]){
     const j=b.ids[k]
     if(!d[j])ks.push(j)
     d[j]+=r*b.pesos[k]
    }
    ks.sort((a,b)=>d[b]-d[a])
    let m=0
    for(let i=0;i<4;i++)m+=d[ks[i]]||0
    for(let i=0;i<4;i++){
     indices[4*a.i+i]=ks[i]??0
     weights[4*a.i+i]=(d[ks[i]]||0)/m
    }
    for(const k of ks)d[k]=0
   }
   if(it+1<pasos)for(const {a} of filas){
    const k=4*a.i
    a.ids.set(indices.subarray(k,k+4))
    a.pesos.set(weights.subarray(k,k+4))
   }
  }
  for(const a of nodos)for(let j=4*a.i;j<4*a.i+4;j++)finales[indices[j]]+=weights[j]
  for(const {a} of filas)for(const i of a.indices){
   indices.copyWithin(4*i,4*a.i,4*a.i+4)
   weights.copyWithin(4*i,4*a.i,4*a.i+4)
  }
  resultados.push({lado,vertices:filas.length,pasos,anclar,fusion,retencion:Math.min(1,...Array.from(iniciales,(v,i)=>deLosDedos[i]&&v>.01?finales[i]/v:1))})
 }
 return resultados
}

// Para una base de dedo estimada fuera del borde de la mano se admite
// una contracción lateral corta si no invierte el orden de las ramas.
export function interiorMetacarpo(p,h,modelo,fit,volumen){
 if(fit.pose!=='A'||fit.manos?.length!==1)return []
 const mano=fit.manos[0],lado=mano.lado
 const propuestas=[]
 const hueso=n=>fit.joints.find(j=>j.name===lado+'Hand'+n)
 for(const [dedo,vecino,k] of [['Pinky','Ring',4],['Index','Middle',1]]){
   if(!volumen.fuera.includes(lado+'Hand'+dedo+'1'))continue
   const j=hueso(dedo+'1'),otro=hueso(vecino+'1'),fin=hueso(dedo+'2')
   const inicial=V().fromArray(j.position),ancla=V().fromArray(otro.position)
   const largo=V().fromArray(fin.position),dist=inicial.distanceTo(largo)
   // En una mano oblicua el dedo puede quedar fuera de la misma sección
   // que el anular. El centro de la superficie local da una segunda dirección.
   const vecindad=superficie(p,h,modelo,inicial.clone().divideScalar(h),V().set(0,-1,0),.011)
   const destinos=[ancla]
   if(vecindad.length>=12)destinos.push(vecindad.reduce((c,v)=>c.add(v.p),V()).multiplyScalar(h/vecindad.length))
   const candidatos=destinos.flatMap((destino,i)=>(i?[.65,.85,1]:[.125,.25,.375,.5]).map(factor=>({
     v:inicial.clone().lerp(destino,factor),metodo:i?'centro local':'interdigital',factor
   }))).sort((a,b)=>a.v.distanceTo(inicial)-b.v.distanceTo(inicial))
   for(const {v,metodo,factor} of candidatos){
     if(v.distanceTo(inicial)>.008*h||v.distanceTo(ancla)<.003*h||
        v.distanceTo(largo)<.74*dist||v.distanceTo(largo)>1.24*dist)continue
     if(v.clone().sub(ancla).dot(inicial.clone().sub(ancla))<=0)continue
     const [x,y,z]=v.toArray().map(q=>q/h)
     const local=mano.horizontal?[mano.s*x,y,z]:[-y,mano.s*x,z]
     if(local[0]<=mano.muneca[0]+.001||local[0]>=mano.dedos[k][1][0]-.001)continue
     const prueba=medirVolumen(p,h,modelo,{joints:[{name:j.name,position:v.toArray()}]})
     if(prueba.dentro!==1)continue
     mano.dedos[k][0]=local
     j.position=v.toArray()
     propuestas.push({hueso:j.name,delta:v.distanceTo(inicial),factor,metodo})
     break
   }
 }
 return propuestas
}
