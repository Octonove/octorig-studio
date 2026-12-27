// SPDX-License-Identifier: MIT
import {coste12} from './tutor12.js'
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
// Partimos de la dirección y proporciones del bípedo, nunca del nombre o índice.
export function inicio13(d,g={}){
 const c=d.controles,z=c.zancada
 const potencia=lim((d.perfil.escala-.86)/.16,0,1)
 return {talon:lim(.91+.25*potencia-.08*z,.75,1.3),valla:Math.round(2*Math.abs(z-.49)*2.6),bajada:Math.round(3*potencia),
   margen:.038,absorcion:.12+.18*potencia,velocidad:19-2*potencia,mezcla:.74,resorte:.58,rodadura:.81,
   liberar:true,conservador:false,semilla11:g.semilla??13007,aporte11:g.aporte??.69,filtro11:1.55,
   suela11:.037,red12:true,apoyo12:.074+potencia*.019,alto12:g.trenSuperior??.94,
   inclinar12:g.inclinacion??3.5,variacion12:g.variacion??.28,borde12:.006,
   match13:true,captura13:g.captura??.68,altura13:.5,ancla13:62}
}
export function coste13(r){
 const base=coste12(r)
 if(base===null||![r.peorPaso,r.llegada,r.multiple.errores.tobillo].every(Number.isFinite))return null
 return base+.082*r.peorPaso+.14*r.llegada+6*r.multiple.errores.tobillo
}
export function ordenar13(h){
 return h.filter(x=>coste13(x)!==null).sort((a,b)=>coste13(a)-coste13(b))
}
export function proponer13(h,base){
 if(h.length===0)return {...base}
 const mejor=ordenar13(h)[0], v=mejor??h.at(-1),a={...v.ajuste}
 const j=h.length
 a.semilla11=(base.semilla11+j*17923)%2147483648
 if(!mejor){
  a.margen=Math.min(.1,a.margen+.025)
  a.captura13=Math.max(.24,a.captura13*.7)
  a.ancla13=18;a.aporte11=.53
  if(v.suelo>.01)a.suela11=Math.min(.076,a.suela11+.012)
  if(v.choques.includes(0))a.valla=Math.min(3,a.valla+1)
  if(v.choques.includes(2))a.bajada=Math.min(4,a.bajada+1)
  if(!v.viable||v.pico>5.5)a.absorcion=Math.min(.3,a.absorcion+.075)
  return a
 }
 const brusco=v.peorPaso>18||v.vision.recomendaciones.includes('suavizar_piernas')
 if(j===1){
  a.ancla13=v.multiple.errores.tobillo>.14?92:58
  a.altura13=.56;a.aporte11=.87;a.captura13=.82
  a.filtro11=brusco?1.88:1.38
  a.velocidad=brusco?Math.max(16,a.velocidad-1):a.velocidad
 }else if(j===2){
  a.ancla13=25;a.altura13=.45;a.captura13=.41;a.aporte11=.55
  a.filtro11=1.72;a.inclinar12=2.5
  a.variacion12=.12
 }else{
  a.captura13=lim(a.captura13*(brusco?.86:1.12),.24,.92)
  a.filtro11=lim(a.filtro11*(brusco?1.14:.89),.65,2)
  a.talon=lim(a.talon*(v.multiple.errores.tobillo>.15?1.1:.91),.75,1.3)
  a.apoyo12=lim(a.apoyo12*(v.multiple.errores.rodilla>18?1.14:.86),.03,.15)
  a.variacion12*=.65
 }
 if(v.vision.recomendaciones.includes('amortiguar'))a.absorcion=Math.min(.3,a.absorcion+.055)
 return a
}
