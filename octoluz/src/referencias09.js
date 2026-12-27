// SPDX-License-Identifier: MIT
// Las mediciones se distribuyen separadas del código.
import {readFileSync} from 'node:fs'

const comprobar=(x,m)=>{if(!x)throw Error(m)}
const redondear=n=>Number(n.toFixed(6))
const media=a=>a.reduce((s,n)=>s+n,0)/a.length
const finito=x=>Number.isFinite(x)
const pedirFase=(u)=>{
 comprobar(finito(u),'Fase no finita')
 return Math.min(1,Math.max(0,u))
}

// Hermite por tramos. La media armónica mantiene la forma y evita rebotes
// cerca del máximo. En contacto el pie libre mantiene una tangente nula.
function interpolar(v,u,pie){
 const f=pedirFase(u)*(v.length-1)
 const i=Math.floor(f),t=f-i
 if(!t)return v[i]
 const tangente=j=>{
  if(j===0)return pie?0:v[1]-v[0]
  if(j===v.length-1)return 0
  const p=v[j]-v[j-1],q=v[j+1]-v[j]
  return p*q<=0?0:2*p*q/(p+q)
 }
 const t2=t*t,t3=t2*t
 return (1-3*t2+2*t3)*v[i]+(3*t2-2*t3)*v[i+1]+(t3-2*t2+t)*tangente(i)+(t3-t2)*tangente(i+1)
}

export function combinarReferencias(muestras,tipo){
 comprobar(['carrera','descenso','vertical','frontal'].includes(tipo)&&Array.isArray(muestras),'Tipo o colección no válidos')
 const grupo=muestras.filter(x=>x.tipo===tipo)
 comprobar(grupo.length>0,'Falta referencia de '+tipo)
 comprobar(new Set(grupo.map(g=>g.sha256)).size===grupo.length,'Captura duplicada')
 const pie=tipo==='carrera'
 const campos=pie?['cicloSegundos','libreSegundos','alturaMetros']:['vueloSegundos','amortiguacionSegundos','amortiguacionMetros','desnivelMetros','elevacionMetros']
 for(const g of grupo){
  comprobar(typeof g.fuente==='string'&&g.fuente.length>0&&/^[a-f0-9]{64}$/.test(g.sha256),'Falta procedencia de captura')
  comprobar(campos.every(k=>finito(g[k])&&(k==='desnivelMetros'||g[k]>0)),'Mediciones inválidas')
  comprobar(!pie||g.cicloSegundos>g.libreSegundos,'Duración libre fuera del ciclo')
  comprobar(Array.isArray(g.curva)&&g.curva.length===33&&g.curva.every(n=>finito(n)&&n>=0&&n<=1)&&
   g.curva[0]===0&&g.curva.at(-1)===(pie?0:1)&&Math.max(...g.curva)===1,'Curva de referencia inválida')
 }
 const valores=Object.fromEntries(campos.map(k=>[k,redondear(media(grupo.map(g=>g[k])))]))
 const promedio=grupo[0].curva.map((_,i)=>media(grupo.map(g=>g.curva[i])))
 const pico=Math.max(...promedio)
 const curva=Object.freeze(promedio.map(x=>redondear(x/pico)))
 return Object.freeze({tipo,fuente:grupo.map(g=>g.fuente).join(' + '),...valores,
  picoFase:curva.indexOf(1)/(curva.length-1),curva})
}

const archivo=JSON.parse(readFileSync(new URL('../data/referencias09/capturas.json',import.meta.url),'utf8'))
comprobar(archivo.esquema==='octorig.referencias/1','Biblioteca de capturas incompatible')
export const biblioteca09=Object.freeze(Object.fromEntries(['carrera','descenso','vertical','frontal'].map(tipo=>[tipo,combinarReferencias(archivo.muestras,tipo)])))
export const referenciaCarrera=biblioteca09.carrera
export const referenciaSalto=biblioteca09.descenso
export function elevacionLibre(u,referencia=referenciaCarrera){
 comprobar(referencia.tipo==='carrera','Se requiere referencia de carrera')
 return interpolar(referencia.curva,u,true)
}
export function compresionAterrizaje(u,referencia=referenciaSalto){
 comprobar(['descenso','vertical','frontal'].includes(referencia.tipo),'Se requiere referencia de salto')
 return interpolar(referencia.curva,u,false)
}
