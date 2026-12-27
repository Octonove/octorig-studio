// SPDX-License-Identifier: MIT
// Perfil acústico de un WAV ya validado. Comparar energía local de banda
// baja con energía total para atenuar la mandíbula durante fricativas.
const recortar=x=>Math.max(0,Math.min(1,x))
export function pulsos(wav){
 const n=(wav.length-44)/2000,perfil=[]
 if(!Number.isInteger(n)||n<1)throw Error('Se requieren ventanas de mil muestras a 24 kHz')
 let baja=0
 for(let f=0;f<n;f++){
   let r=0,a=0
   for(let j=0;j<1000;j++){
     const x=wav.readInt16LE(44+2*(1000*f+j))
     baja+=.29*(x-baja)
     r+=x*x;a+=baja*baja
   }
   perfil.push(Math.sqrt(a/1000)*Math.min(1,a/(r*.58+1)))
 }
 const pico=Math.max(1,perfil.toSorted((a,b)=>a-b)[Math.floor(n*.94)])
 return perfil.map(x=>recortar((x/pico-.023)/.977)**.58)
}
// Seleccionar un cuadro con poca resonancia dentro de la marca. Incluso
// una bilabial entre dos cuadros debe disponer de un cierre reproducible.
export function labial(marcas,fps,pulso){
 const cierres=new Set(),datos=[]
 for(const m of marcas){
   if(m.value!=='A')continue
   const centro=(m.start+m.end)*fps*.5
   let f=Math.max(0,Math.min(pulso.length-1,Math.round(centro))),coste=Infinity
   for(let j=Math.ceil(m.start*fps);j<=Math.min(pulso.length-1,Math.floor(m.end*fps));j++){
     const valor=pulso[j]+.13*Math.abs(j-centro)
     if(valor<coste){f=j;coste=valor}
   }
   cierres.add(f)
   datos.push({inicio:m.start,fin:m.end,frame:f})
 }
 return {cierres,datos}
}
// Control en la curva final del GLB. No infiere fonemas a partir de los píxeles.
export function auditarHabla(curva,cues,fps){
 if(!cues.pulso)return
 const {datos}=labial(cues.mouthCues,fps,cues.pulso)
 const cierres=datos.map(x=>({...x,apertura:curva[x.frame]?.[0]??null}))
 const pausas=[]
 for(const m of cues.mouthCues){
   if(m.value!=='X'||m.end-m.start<.13)continue
   for(let f=Math.ceil((m.start+.055)*fps);f<=Math.floor((m.end-.055)*fps);f++)pausas.push(curva[f]?.[0]??1)
 }
 const fallos=cierres.filter(x=>x.apertura==null||x.apertura>.025).length+pausas.filter(x=>x>.04).length
 return {cierres,pausas:pausas.length,maxPausa:Math.max(0,...pausas),fallos}
}
