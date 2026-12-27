// SPDX-License-Identifier: MIT
// Tiempo balístico a partir del ascenso deseado del centro y del desnivel.
// El retardo de las extremidades se calcula después de retemporizar.
import {tiempo} from './ruta08.js'
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
const r=(t,a,b)=>{const u=lim((t-a)/(b-a),0,1);return u*u*(3-2*u)}
const ventana=(f,a,b,c,d)=>r(f,a,b)*(1-r(f,c,d))
const mezclar=(a,b,u)=>a+(b-a)*u
const g=9.81
export function ajustarReloj(plan,d,ajuste={}){
 const c=d.controles,s=plan.escala
 const [v,,plataforma]=plan.ruta,tipo=plan.receta.descenso.id
 const t=Math.sqrt(2/g),fps=plan.fps
 const altura=(k,obstaculo)=>Math.max(.09,k*(.69+.45*c.altura+.18*c.potencia)+obstaculo)
 const valla=altura(.48*s,.16*v.h)
 const ascenso=altura(({fondo:.15,pirueta:.275,mortal:.43})[tipo],.03*s)
 const vuelo=(h,desnivel)=>Math.round(t*(Math.sqrt(h)+Math.sqrt(h+desnivel))*fps)
 const primero=lim(vuelo(valla,0)+(ajuste.valla??0),15,19)
 const cuarto=lim(vuelo(ascenso,plataforma.h)+(ajuste.bajada??0),tipo==='mortal'?19:16,23)
 const viejo=tiempo(plan.receta)
 const intervalos=[[29,39,primero-20],[168,184,cuarto-25]]
 const marcas=[...new Set([...plan.receta.control.map(k=>k[0]),29,39,168,184])].sort((a,b)=>a-b)
 const control=marcas.map(f=>[f,viejo(f)+(f>=282?0:intervalos.reduce((sum,[a,b,d])=>sum+d*lim((f-a)/(b-a),0,1),0))])
 const receta={...plan.receta,control,vuelo:{primero,cuarto,valla,ascenso,desnivel:plataforma.h}}
 const F=tiempo(receta)
 return {...plan,biomecanica:d,ajuste,receta,eventos:[33,88,140,176,247,258,292].map(f=>Math.round(F(f))),
  recepciones:[44,99,150,189,258].map(F)}
}
export function anchoCarrera(plan,inicio){
 if(!plan.biomecanica)return .17
 // Reducir la distancia entre las dos líneas de los pies en tramos de carrera.
 const peso=(1-r(inicio,14,24))+ventana(inicio,44,51,70,76)+ventana(inicio,99,106,122,131)
 return .17-peso*(.061+.041*plan.biomecanica.controles.zancada)
}
export function animar09(planes,apoyos,plan,ref){
 const {controles:c,perfil}=plan.biomecanica,{ajuste:a}=plan
 const F=tiempo(plan.receta),s=plan.escala,ritmo=ref?.referenciaCarrera
 const cambios=[],impactos=[]
 for(const [f,m] of planes.entries()){
  // La extensión inicial necesita espacio para retirar el pie posterior del borde.
  const altura=ventana(f,F(164),F(166),F(168),F(172))*(.063+(a.margen??0))+
   ventana(f,F(24),F(27),F(33),F(39))*(.038+(a.margen??0))
  for(const p of m.feet)p.p[1]+=altura
 }
 for(const [i,lado] of ['Left','Right'].entries()){
  const lista=apoyos.filter(p=>p.lado===lado).sort((a,b)=>a.inicio-b.inicio)
  for(let j=1;j<lista.length;j++){
   const A=lista[j-1].fin-1,B=lista[j].inicio,n=B-A
   if(n<7||n>14||lista[j].altura||lista[j-1].altura||A>=F(237))continue
   const altura=lim(ritmo.alturaMetros*(.59+.47*c.talon)*(a.talon??1),.18,.40)
   const z=lim(.055+.11*c.zancada,.04,.16)
   const origen=planes[A].feet[i].p,fin=planes[B].feet[i].p
   for(let f=A+1;f<B;f++){
    const u=(f-A)/n,m=planes[f],p=m.feet[i],onda=Math.sin(Math.PI*u)**2
    const curva=ref.elevacionLibre(u)
    const peso=.80
    p.p[1]=mezclar(p.p[1],mezclar(origen[1],fin[1],u)+altura*curva,peso)
    p.p[2]+=z*onda*Math.tanh((u-.56)*6)
    // Plantarflexión en el recobro, pie casi nivelado antes de la carga.
    p.pitch=mezclar(p.pitch,Math.min(1,curva*1.6)*((40+23*c.talon)*(1-r(u,.24,.67))-6*r(u,.6,.81)),.69)
    p.p[0]*=1-.16*onda
   }
   cambios.push({lado,A,B,alturaRelativa:altura})
  }
 }
 for(const [f,m] of planes.entries()){
  const t=tiempo(plan.receta,true)(f)
  const carrera=1-Math.max(ventana(t,13,22,44,52),ventana(t,69,76,99,107),ventana(t,122,130,210,217),r(t,226,233))
  if(carrera<=0)continue
  const fase=(t-(t>=210?210:0)-.5)*Math.PI/8
  const impulso=carrera*Math.sin(fase-.28)
  m.hips[2]+=3.4*impulso;m.hips[1]+=2.8*impulso
  m.torso[0]+=carrera*(1+11*(c.inclinacion-.48)+2.5*Math.cos(2*fase-.4))
  m.torso[2]-=2.2*impulso
  m.root[1]-=.017*carrera*(.5+.5*Math.cos(2*fase))
  m.aperturaRodilla-=.14*carrera
  for(const [i,h] of m.hands.entries()){
   h.target[0]*=1-.14*carrera
   h.target[1]+=.083*carrera*(1+(i?-1:1)*Math.sin(fase-.42))
  }
 }
 for(const [j,recepcion] of plan.recepciones.entries()){
  if(j===2)continue
  const vuelo=plan.receta.vuelo
  const segundos=(j===0?vuelo.primero:j===3?vuelo.cuarto:9)/plan.fps
  const v=segundos*g/2+(j===3?vuelo.desnivel/segundos:0)
  const suavidad=lim(c.amortiguacion+(a.absorcion??0),.1,1)
  const toma=j===0?ref.biblioteca09.frontal:ref.referenciaSalto
  const amortiguacionS=toma.amortiguacionSegundos
  const largo=lim(Math.round(amortiguacionS*plan.fps*(.6+.32*suavidad+.055*v)),3,6)
  const intensidad=lim(v/5.5,.25,1)*(.5+suavidad)
  impactos.push({recepcion,largo,velocidadObjetivo:v,amortiguacion:suavidad})
  for(let k=-4;k<=largo+6;k++){
   const f=recepcion+k,m=planes[f]
   const u=lim(k/largo,0,1)
   const absorbe=ref.compresionAterrizaje(u,toma)*(1-r(k,largo,largo+6))
   const peso=absorbe*intensidad
   m.root[1]-=.034*peso
   m.hips[0]+=3*peso
   m.torso[0]+=10*peso
   m.look[0]-=5*peso
   if(j===3||j===0)for(const h of m.hands){
    h.target[1]+=.145*peso
    h.target[2]+=.135*peso
   }
  }
 }
 return {cambios,impactos,procedencia:ritmo?.fuente,piernaM:perfil.piernaM}
}
