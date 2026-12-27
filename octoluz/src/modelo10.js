// SPDX-License-Identifier: MIT
// Síntesis de perfiles a partir de dos modos aprendidos de BVH locales.
import {readFileSync} from 'node:fs'

const datos=JSON.parse(readFileSync(new URL('../data/generador10/modelo.json',import.meta.url),'utf8'))
if(datos.esquema!=='octorig.generador/1')throw Error('Generador incompatible')
const acotar=(x,a,b)=>{
 if(!Number.isFinite(x))throw Error('Control de movimiento no finito')
 return Math.max(a,Math.min(x,b))
}

// Aceptar el condicionamiento sólo si reduce el error medio entre capturas.
export function generarPerfil10(familia,segundos,metros){
 if(!['marcha','paso','recepcion'].includes(familia))throw Error('Familia de movimiento desconocida')
 const m=datos[familia]
 const condicionada=m.validacion.reduce((s,v)=>s+v.rmse-v.rmseMedia,0)<0
 const medidas=[segundos,metros].map((x,i)=>acotar(x,m.minimo[i],m.maximo[i]))
 const z=medidas.map((x,i)=>(x-m.centro[i])/m.escala[i])
 const pesos=m.bases.map((_,k)=>condicionada?z.reduce((v,t,i)=>v+t*m.pendientes[i][k],0):0)
 const curva=m.media.map((v,i)=>Math.max(0,v+pesos.reduce((s,p,k)=>s+p*m.bases[k][i],0)))
 const pie=familia!=='recepcion',pico=Math.max(...curva),k=pie?curva.indexOf(pico):curva.length-1
 if(!(pico>0))throw Error('Curva degenerada')
 for(let i=1;i<=k;i++)curva[i]=Math.max(curva[i],curva[i-1])
 for(let i=curva.length-2;i>k;i--)curva[i]=Math.max(curva[i],curva[i+1])
 return {curva:curva.map(x=>x/pico),pesos,medidas,condicionada,ejemplos:m.ejemplos}
}

export function referencia10(ref,plan){
 const {controles:c,perfil:p}=plan.biomecanica
 const mezcla=acotar(plan.ajuste?.mezcla??.75,0,1)
 const d=ref.referenciaCarrera,aterrizaje=ref.referenciaSalto
 const tiempo=d.libreSegundos*(.93+.14*c.zancada)*Math.sqrt(acotar(p.piernaM/.9,.8,1.2))
 const altura=d.alturaMetros*(.78+.36*c.talon)*(plan.ajuste?.talon??1)
 const paso=generarPerfil10('paso',tiempo,altura)
 const recepcion=generarPerfil10('recepcion',aterrizaje.amortiguacionSegundos,aterrizaje.amortiguacionMetros)
 const nueva={...d,curva:paso.curva},suave={...aterrizaje,curva:recepcion.curva}
 const fusion=(a,b)=>acotar(a+mezcla*(b-a),0,1)
 const resumen=({curva,...x})=>x
 return {...ref,
  aprendizaje:{esquema:datos.esquema,capturas:Object.keys(datos.huellas).length,mezcla,
    paso:resumen(paso),recepcion:resumen(recepcion)},
  elevacionLibre:u=>fusion(ref.elevacionLibre(u),ref.elevacionLibre(u,nueva)),
  compresionAterrizaje:(u,toma)=>fusion(ref.compresionAterrizaje(u,toma),ref.compresionAterrizaje(u,suave))
 }
}
