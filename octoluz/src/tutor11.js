// SPDX-License-Identifier: MIT
import {evaluar10} from './tutor10.js'
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
export function coste11(r){
 const fisico=evaluar10(r)
 if(fisico===null||![r.contraste.coste,r.carrera].every(Number.isFinite))return null
 return fisico+2*r.contraste.coste+.48*r.carrera
}
export function ordenar11(lista){
 return lista.filter(r=>Number.isFinite(coste11(r))).sort((a,b)=>coste11(a)-coste11(b))
}
export function proponer11(h,base){
 const j=h.length,semilla11=11019+66889*j
 const a={...base,liberar:true,conservador:false,semilla11,aporte11:.72,filtro11:1.26}
 if(!j)return a
 const v=h.at(-1),mejor=ordenar11(h)[0]
 if(j>=2&&!mejor){
  return {...a,aporte11:j===2?.76:.5,filtro11:j===2?1.18:.45,liberar:j===2,conservador:j===3,
    suela11:j===2?.037:.055,talon:lim(a.talon*.92,.75,1.3)}
 }
 if(!mejor||v.choques.length||v.suelo>.01){
  // Conservar un margen cerca del suelo si la proyección suavizada deja de ser viable.
  return {...a,aporte11:[0,.8,.58,.38][j],filtro11:[1,1.52,.88,.38][j],liberar:j<3,conservador:j>=2,
   reserva11:lim(.006+v.suelo/640,.009,.038),talon:lim(a.talon*.94,.75,1.3)}
 }
 const m=mejor.ajuste
 if(j===1)return {...a,aporte11:v.contraste.errorRMS.brazo>20?.96:.61,
  filtro11:v.carrera>5?1.84:1.1,talon:lim(a.talon*.91,.75,1.3)}
 if(j===2)return {...m,semilla11,aporte11:.94,filtro11:1.5,resorte:lim(m.resorte*.88,0,1)}
 const otros=ordenar11(h)[1]?.ajuste??a
 const tiron=mejor.vision.recomendaciones.includes('suavizar_piernas')||mejor.carrera>5.5
 return {...m,semilla11,aporte11:mejor.contraste.errorRMS.brazo>20?.96:.68*m.aporte11+.32*otros.aporte11,
  resorte:lim(m.resorte*(mejor.vision.recomendaciones.includes('amortiguar')?.82:1),0,1),
  filtro11:lim(m.filtro11*(tiron?1.18:.93),.2,2),talon:lim(m.talon*(tiron?.90:1.05),.75,1.3)}
}
