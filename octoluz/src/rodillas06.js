// SPDX-License-Identifier: MIT
// Optimización de tobillos libres mediante las rotaciones resueltas
// en la cadena completa. Las posiciones de los apoyos son fijas.
import {resolverPoseNativa} from './motion.js'
const lados=['Left','Right']
const rad=Math.PI/180
const cuadrado=v=>v*v
const sobra=(v,c)=>cuadrado(Math.max(0,v-c))
const media=(a,b)=>a.map((v,k)=>(v+b[k])*.5)
const distancia2=(a,b)=>a.reduce((s,v,k)=>s+cuadrado(v-b[k]),0)

export function ventanasLibres(n,apoyos,lado){
 const libre=Array(n).fill(true)
 for(const p of apoyos)if(p.lado===lado)libre.fill(false,Math.max(0,p.inicio),Math.min(n,p.fin))
 return libre
}

export function estabilizarRodillas(rig,planes,apoyos,contactos,plan){
 const {fps,ruta}=plan,s=rig.scale,n=planes.length
 const cadera=rig.bones.Hips,desbloqueos=[]
 // En el lateral las piernas pasan a ambos lados de la mano de apoyo.
 // Preservar la agrupación prevista para evitar barrer la cornisa con la tibia.
 const regular=f=>plan.biomecanica&&f<plan.recepciones[4]-29
 const libres=lados.map(lado=>ventanasLibres(n,apoyos,lado))
 const stats=[]
 // Si se recortó la altura prescrita por falta de alcance, congelar la
 // altura realmente resuelta antes de liberar la rodilla. Evita un tirón.
 for(const [f,m]of planes.entries()){
  resolverPoseNativa(rig,m)
  const altura=(cadera.p.y-cadera.rest.y)/s
  if(m.root[1]-altura>1e-8){
   desbloqueos.push(f)
   m.root[1]=altura
  }
 }
 for(const [i,l]of rig.limbs.entries()){
  const [base,rodilla,pie]=l.leg,longitud=rodilla.offset.length()+pie.offset.length()
  const suela=apoyos.find(v=>v.lado===lados[i]&&v.altura===0)?.ancla?.[1]??pie.rest.y
  const resolver=(f,p)=>{
   const m=planes[f],previo=m.feet[i].p
   m.feet[i].p=p
   resolverPoseNativa(rig,m)
   m.feet[i].p=previo
   const vector=pie.p.clone().sub(base.p)
   return {p,q:l.leg.map(j=>j.q.clone()),dist:vector.length()/longitud,
    exceso:Math.max(0,(cadera.rest.y-cadera.p.y)/s+m.root[1]),
    doblado:rodilla.p.clone().sub(base.p).angleTo(pie.p.clone().sub(rodilla.p)),
    posicion:pie.p.clone()}
  }
  const claves=planes.map((m,f)=>resolver(f,m.feet[i].p)),origen=claves.slice()
  const peligro=Array(n).fill(false)
  const velocidades=()=>claves.map((a,f)=>f?Math.max(...a.q.map((q,j)=>q.angleTo(claves[f-1].q[j]))):0)
  const antes=velocidades()
  for(let f=1;f<n;f++){
   if(antes[f]<(regular(f)?24:31)*rad&&claves[f].dist<.985&&claves[f].doblado<144*rad)continue
   peligro.fill(true,Math.max(0,f-4),Math.min(n,f+4))
  }
  const variables=claves.map((_,k)=>k).filter(f=>f>0&&f<n-1&&peligro[f]&&libres[i][f])

  const evaluar=(f,r)=>{
   if(r.exceso>.000001)return Infinity
   const meta=(regular(f)?plan.ajuste?.velocidad??21:24)*rad*24/fps
   const inicial=origen[f],a=claves[f-1],b=claves[f+1]
   const peso=plan.ajuste?.match13&&regular(f)&&apoyos.some(p=>p.lado===lados[i]&&p.fin<=f&&p.fin>=f-13&&!p.altura)&&apoyos.some(p=>p.lado===lados[i]&&p.inicio>f&&p.inicio<=f+13&&!p.altura)?plan.ajuste.ancla13??46:13
   let coste=peso*distancia2(r.p,inicial.p)+14*distancia2(r.p,media(a.p,b.p))
   coste+=40*sobra(27*rad-r.doblado,0)+8*sobra(r.doblado,146*rad)
   for(const [j,q]of r.q.entries()){
    const u=q.angleTo(a.q[j]),v=q.angleTo(b.q[j])
    const centro=a.q[j].clone().slerp(b.q[j],.5)
    coste+=.36*(u*u+v*v)+(regular(f)?6:2.5)*cuadrado(q.angleTo(centro))+17*(sobra(u,meta)+sobra(v,meta))
   }
   // Cota conservadora de punta y talón según el cabeceo. En bajada,
   // extender el perfil horizontal hasta que pase el talón completo.
   const inclinacion=Math.sin(planes[f].feet[i].pitch*rad)
   const soporte=suela+s*(.014+(regular(f)&&f<plan.recepciones[3]-26?(plan.ajuste.reserva11??0):0)+Math.max(.26*inclinacion,-.10*inclinacion))
   let suelo=soporte
   for(const o of ruta){
    if(r.posicion.z<o.min[2]-.33*s||r.posicion.z>o.max[2]+.45*s)continue
    const salida=Math.max(0,(r.posicion.z-o.max[2])/s-.178)
    // Compensar la corrección que absorbe el cuerpo al soltar ambas manos.
    const extra=o.accion==='doble'?.042:0
    suelo=Math.max(suelo,o.h+soporte+s*(.022+extra-salida*1.10))
   }
   coste+=3500*sobra(suelo-r.posicion.y,0)
   return coste
  }
  // Descenso por coordenadas con paso decreciente. Conservar el candidato
  // anterior cuando ninguna alternativa mejora el coste.
  for(const paso of [.045,.04,.031,.023,.016,.010,.006,.003])for(const direccion of [1,-1]){
   for(let j=0;j<variables.length;j++){
    const f=variables[direccion>0?j:variables.length-1-j],r=claves[f]
    let valor=evaluar(f,r)
    const probar=p=>{
     const h=resolver(f,p),v=evaluar(f,h)
     if(v<valor){claves[f]=h;valor=v}
    }
    probar(media(claves[f-1].p,claves[f+1].p))
    for(const k of [1,2,0])for(const sentido of [-1,1]){
     const p=claves[f].p.slice()
     p[k]+=sentido*paso
     probar(p)
    }
   }
  }
  const despues=velocidades()
  let maximo=0
  for(const f of variables){
   planes[f].feet[i].p=claves[f].p
   maximo=Math.max(maximo,Math.sqrt(distancia2(claves[f].p,origen[f].p))*s)
  }
  stats.push({lado:lados[i],variables:variables.length,maximoM:maximo,antesGrados:Math.max(...antes)/rad,despuesGrados:Math.max(...despues)/rad})
 }
 return {metodo:'regularizar-piernas/1',desbloqueos,stats}
}
