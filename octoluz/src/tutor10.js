// SPDX-License-Identifier: MIT
// La propuesta inicial acepta la mejor configuración histórica del mismo
// cuerpo. Las siguientes leen el diagnóstico del render y la malla anterior.
const acotar=(x,a,b)=>Math.max(a,Math.min(x,b))
export function proponer10(historial,base){
 if(!historial.length)return {...base,mezcla:.74,resorte:.68,rodadura:.81}
 const v=historial.at(-1),a={...v.ajuste}
 const pide=k=>v.vision.recomendaciones.includes(k)
 const colision=v.choques.length||v.suelo>.01
 if(colision){
  a.margen=acotar(a.margen+.031,0,.1)
  if(v.choques.includes(0))a.valla=Math.min(3,a.valla+1)
  if(v.choques.includes(2))a.bajada=Math.min(4,a.bajada+1)
 }
 if(pide('amortiguar')||v.pico>5)a.absorcion=acotar(a.absorcion+.075,-.3,.3)
 if(pide('suavizar_piernas')||pide('revisar_salto')||v.aceleracion>34)a.velocidad=acotar(a.velocidad-1,16,24)
 if(pide('suavizar_brazos'))a.resorte*=.88
 if(historial.length===1){
  a.mezcla=.98;a.talon=acotar(a.talon*.91,.75,1.3)
  a.rodadura=v.viable?.97:.47;a.resorte=v.viable?.92:.43
 }else if(historial.length===2){
  a.mezcla=.46;a.resorte=.38;a.rodadura=.58
  a.talon=acotar(a.talon*.94,.75,1.3)
  if(!colision&&v.angulo<44&&pide('revisar_salto')&&a.bajada>0)a.bajada--
 }else{
  const mejores=historial.filter(q=>Number.isFinite(q.coste)).sort((u,v)=>u.coste-v.coste)
  if(mejores.length){
   const b=mejores[0].ajuste,c=mejores[1]?.ajuste??a
   return {...b,mezcla:(b.mezcla+c.mezcla)/2,rodadura:(b.rodadura+c.rodadura)/2,resorte:b.resorte*.86,
    talon:acotar(b.talon*(pide('suavizar_piernas')?.94:1.04),.75,1.3)}
  }
  return {...a,mezcla:.26,resorte:.2,rodadura:.31,velocidad:base.velocidad}
 }
 return a
}
export function evaluar10(r){
 if(!r.vision?.valido||r.avisos.length||r.choques.length||r.suelo>.01||r.cantidad!==5||!r.viable||
 ![r.vision.coste,r.angulo,r.pico,r.aceleracion,r.picoBrazo,r.rms,r.carga].every(Number.isFinite))return null
 return r.vision.coste+.007*r.angulo+.07*r.pico+.008*r.aceleracion+.018*r.picoBrazo+.19*r.rms-.36*r.carga
}
export function elegir10(lista){
 const candidatos=lista.filter(r=>Number.isFinite(evaluar10(r)))
 if(!candidatos.length)throw Error('Ninguna versión superó los controles de malla, equilibrio y vídeo')
 return candidatos.sort((a,b)=>evaluar10(a)-evaluar10(b))[0]
}
export function avance10(fisica){
 const v=fisica.cargas.filter(x=>x.efector==='pie'&&x.fin-x.inicio>=4&&x.fin<260).flatMap(x=>{
  const q=fisica.serie.filter(z=>z.ventanas.includes(x.id)&&z.planta)
  return q.length<3?[]:[q.at(-1).planta.avance-q[0].planta.avance]
 })
 if(!v.length)throw Error('Faltan apoyos medibles')
 return v.reduce((s,n)=>s+n,0)/v.length
}
