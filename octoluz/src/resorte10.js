// SPDX-License-Identifier: MIT
// Actuador reducido en paralelo con una rama elástica. Se integra en SI en
// subpasos. Las longitudes y esfuerzos proceden de una vista previa del rig.
import {resolverPoseNativa} from './motion.js'
const lim=(x,a=0,b=1)=>Math.max(a,Math.min(x,b))
const lados=['Left','Right']
export function integrar10(estado,{dt,masa,entrada,velocidad,estiramiento,carga}){
 if(![dt,masa,entrada,velocidad,estiramiento,carga].every(Number.isFinite)||dt<=0||dt>.1||masa<=0)throw Error('Muestra de fuerza incorrecta')
 const h=dt/8
 let {activacion:a,longitud:x,rapidez:v,fatiga:q}=estado
 const u=lim(entrada),g=9.81
 let fuerza=0
 for(let k=0;k<8;k++){
  a+=(u-a)*(1-Math.exp(-h/(a<u?.032:.087)))
  q=lim(q+h*(.07*a*a*(1-q)-.18*(1-a)*q))
  const longitud=Math.exp(-((estiramiento-.18)**2)/.34)
  const contraccion=lim(1+.22*Math.tanh(velocidad/2),.6,1.22)
  fuerza=masa*g*2.35*a*(1-q)*longitud*contraccion
  // Carga positiva al comprimirse. La fuerza activa frena la compresión.
  const omega=27+12*a
  const aceleracion=carga/masa-fuerza/masa-omega*omega*x-1.6*omega*v
  v+=aceleracion*h
  x+=v*h
 }
 return {activacion:a,longitud:x,rapidez:v,fatiga:q,fuerza}
}
export function actuadores10(planes,rig,apoyos,contactos,plan){
 const {fps,biomecanica:{masaKg},ajuste}=plan
 const peso=masaKg*9.81,s=rig.scale,ganancia=ajuste.resorte??.8
 // Primera pasada de cinemática para estimar la excursión y la velocidad
 // relativas. La ganancia del controlador se aplica antes de resolver cargas.
 const previo=planes.map(m=>{
  resolverPoseNativa(rig,m)
  return {y:rig.bones.Hips.p.y,piernas:rig.limbs.map(({leg:[a,b,c]})=>
   1-a.p.distanceTo(c.p)/(b.offset.length()+c.offset.length()))}
 })
 const serie=[],estado=lados.map(()=>({activacion:0,longitud:0,rapidez:0,fatiga:0}))
 let picoM=0
 for(let f=0;f<planes.length;f++){
  const m=planes[f],p=previo[f],a=previo[Math.max(0,f-1)],b=previo[Math.min(f+1,previo.length-1)]
  const fuerza=peso*lim(1+fps**2*(b.y-2*p.y+a.y)/9.81,.18,5.6)
  const activos=apoyos.filter(v=>v.inicio<=f&&f<v.fin)
  const reparto=activos.length?fuerza/activos.length:0
  let flexion=0,lateral=0
  for(const [i,lado] of lados.entries()){
   const apoyo=activos.some(v=>v.lado===lado)
   const contacto=apoyos.find(v=>v.lado===lado&&v.inicio>f&&v.inicio<=f+3)
   const previoImpacto=contacto?lim((p.y-previo[contacto.inicio].y)*fps/(contacto.inicio-f)/4.5):0
   const velocidad=(b.piernas[i]-a.piernas[i])*fps/2
   const carga=apoyo?reparto:0
   const entrada=.06+.46*carga/peso+.25*p.piernas[i]+.67*previoImpacto+.07*lim(velocidad)
   const z=estado[i]=integrar10(estado[i],{masa:masaKg*.5,dt:1/fps,entrada,velocidad,estiramiento:p.piernas[i],carga})
   const respuesta=lim(z.longitud+.019*z.activacion+.016*previoImpacto,-.008,.044)
   flexion+=respuesta;lateral+=respuesta*(i?-1:1)
  }
  const bloqueado=contactos.some(v=>v.inicio-4<=f&&f<v.fin+4)
  const final=lim((plan.recepciones[4]+13-f)/8)
  const efecto=bloqueado?0:final*ganancia
  const hundir=lim(flexion,-.009,.045)*efecto
  picoM=Math.max(picoM,Math.abs(hundir*s))
  m.root[1]-=hundir
  m.root[0]+=lateral*.24*efecto
  m.hips[2]+=lateral*48*efecto
  m.torso[2]-=lateral*64*efecto
  m.torso[0]+=hundir*88
  m.look[0]-=hundir*40
  serie.push({f,compresionM:hundir*s,izq:estado[0],der:estado[1]})
 }
 return {metodo:'activacion-resorte-amortiguador/1',ganancia,picoM,serie}
}

// Retorno elástico de la falange al soltar la carga. Los extremos de apoyo
// conservan su ancla. Se prepara el contacto con pretensión al final del vuelo.
export function pies10(planes,rig,apoyos,plan){
 const ganancia=plan.ajuste.rodadura??.86,lista=[]
 for(const [i,lado] of lados.entries()){
  const linea=apoyos.filter(p=>p.lado===lado).sort((a,b)=>a.inicio-b.inicio)
  if(linea.length<2)continue
  const l=rig.limbs[i],brazo=l.b('ToeBase').offset
  const palanca=lim(brazo.z/(.18*rig.scale),.70,1.2)
  for(let j=1;j<linea.length;j++){
   const anterior=linea[j-1],siguiente=linea[j]
   const A=anterior.fin-1,B=siguiente.inicio,n=B-A
   if(n<4||A>=plan.recepciones.at(-1))continue
   const trote=n<=14&&!anterior.altura&&!siguiente.altura
   let pico=0
   for(let f=A+1;f<B;f++){
    const pie=planes[f].feet[i],u=(f-A)/n
    const salida=Math.sin(Math.PI*Math.min(1,(f-A)/Math.min(n*.64,6)))**2
    const entrada=Math.sin(Math.PI*Math.min(1,(B-f)/Math.min(n*.42,4)))**2
    const libre=Math.sin(Math.PI*u)**2
    const carga=ganancia*palanca*(trote?1:.64)
    // Extensión respecto al metatarso. La bisagra ToeBase usa el peso propio
    // de los vértices de cada calzado y no rota la planta como bloque rígido.
    pie.dedo=-carga*(19*salida+6*entrada+3*libre)
    if(trote){
     pie.pitch+=carga*(6*salida-3*entrada)
     pie.p[1]+=carga*(.015*salida+.005*entrada)
     pie.p[2]-=carga*.035*salida
    }
    pico=Math.max(pico,-pie.dedo)
   }
   lista.push({lado,A,B,pico,trote})
  }
 }
 return {metodo:'metatarso-articulado/1',ganancia,lista}
}
// Dentro de la envolvente convexa, desplazar la presión longitudinal hacia
// vértices de la suela. Se preserva el margen lateral del polígono.
export function progresion10(perfil,ventana,f,rodadura){
 const {borde,c}=perfil
 const t=lim((f-ventana.inicio)/Math.max(1,ventana.fin-ventana.inicio-1))
 const fase=t*t*(3-2*t)
 const orden=borde.slice().sort((a,b)=>a.z-b.z)
 const n=Math.max(1,Math.ceil(orden.length*.22))
 const extremos=fase<.5?orden.slice(0,n):orden.slice(-n)
 const z=extremos.reduce((s,p)=>s+p.z,0)/n
 return (z-c.z)*Math.abs(2*fase-1)*rodadura*.61
}
