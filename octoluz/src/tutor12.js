// SPDX-License-Identifier: MIT
import {coste11} from './tutor11.js'
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
export function coste12(r){
 const base=coste11(r)
 if(base===null||!Number.isFinite(r.paso12))return null
 return base-1.6*r.contraste.coste+4.4*r.paso12+.022*r.carrera
}
export function ordenar12(lista){
 return lista.filter(r=>Number.isFinite(coste12(r))).sort((a,b)=>coste12(a)-coste12(b))
}
export function proponer12(h,base){
 const j=h.length,semilla11=12321+35731*j
 const a={...base,apoyo12:.108,inclinar12:3.4,red12:true,liberar:true,conservador:false,semilla11,alto12:.90,variacion12:.56,aporte11:.72,filtro11:1.26,suela11:.037,borde12:.011}
 if(!j)return a
 const v=h.at(-1),mejor=ordenar12(h)[0]
 if(!mejor){
  return {...a,apoyo12:[0,.067,.039,.0][j],alto12:[0,.75,.86,.54][j],variacion12:[0,.21,.38,.16][j],aporte11:[0,.58,.81,.39][j],
   suela11:v.suelo>.01?.048:.036,borde12:v.suelo>.01?.013:.003,filtro11:[1,1.04,1.61,.72][j]}
 }
 const m=mejor.ajuste
 if(j===1)return {...a,apoyo12:.14,inclinar12:1,alto12:mejor.contraste.errorRMS.brazo>20?.98:.84,aporte11:.91,filtro11:1.65,
  variacion12:.28,talon:lim(a.talon*.91,.75,1.3)}
 if(j===2)return {...m,semilla11,apoyo12:m.apoyo12*.76,inclinar12:4.5,alto12:.92,variacion12:.32,aporte11:.54,borde12:.006,filtro11:1.55}
 return {...m,semilla11,apoyo12:lim(m.apoyo12*(mejor.multiple.errores.rodilla>18?1.12:.9),0,.16),inclinar12:2.5,alto12:lim(m.alto12*1.07,0,1),variacion12:m.variacion12*.78,
  filtro11:lim(m.filtro11*(mejor.carrera>5.5?1.18:.93),.2,2),talon:lim(m.talon*.94,.75,1.3)}
}

