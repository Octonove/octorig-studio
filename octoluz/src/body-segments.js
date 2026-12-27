// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {distribuir} from './body-forces.js'

// Fracciones de masa del modelo. Cada varilla tiene un centro relativo
// y un radio de giro transversal expresado como fracción de su longitud.
// Dos puntos m/2 en t ± k reproducen los dos primeros momentos.
export const segmentos=[
  ['Hips','Spine',.19,.25,.24],
  ['Spine','Spine1',.12,.51,.28],
  ['Spine1','Neck',.18,.52,.27],
  ['Neck','Head',.08,.94,.33],
  ...['Left','Right'].flatMap(lado=>[
    ['Arm','ForeArm',.025,.46,.29],
    ['ForeArm','Hand',.014,.44,.28],
    ['Hand','HandMiddle3',.006,.49,.28],
    ['UpLeg','Leg',.105,.45,.29],
    ['Leg','Foot',.050,.44,.28],
    ['Foot','ToeBase',.015,.56,.31]
  ].map(([a,b,...resto])=>[lado+a,lado+b,...resto]))
].map(([a,b,masa,centro,radio])=>({a,b,masa,centro,radio}))

export function masaArticulada(huesos){
  return segmentos.flatMap(({a,b,centro,radio})=>[
    huesos[a].p.clone().lerp(huesos[b].p,centro-radio),
    huesos[a].p.clone().lerp(huesos[b].p,centro+radio)
  ])
}

// Equilibrio de fuerzas y momentos en el plano Y=0. Incluye la
// contribución de la aceleración angular de los segmentos. No incluye
// la torsión sobre su eje longitudinal ni contactos externos.
export function presionArticulada(antes,puntos,despues,fps){
  const c=new Vector3(),f=new Vector3(),m=new Vector3(),a=new Vector3(),par=new Vector3()
  for(let i=0;i<puntos.length;i++){
    const p=puntos[i],masa=segmentos[i>>1].masa/2
    c.addScaledVector(p,masa)
    a.copy(antes[i]).add(despues[i]).addScaledVector(p,-2).multiplyScalar(fps**2)
    a.y+=9.81
    f.addScaledVector(a,masa)
    m.addScaledVector(par.crossVectors(p,a),masa)
  }
  const presion=f.y>0?[m.z/f.y,-m.x/f.y]:null
  const inercia=m.sub(par.crossVectors(c,f)).toArray()
  return {centro:c.toArray(),reaccion:f.toArray(),presion,inercia}
}

export function medirSegmentos(filas,fps,patas){
  const muestras=[],resumen={sinCompresion:0,sinReparto:0,maxInercia:0,friccionNecesaria:0}
  for(let i=1;i<filas.length-1;i++){
    const muestra=presionArticulada(filas[i-1].masas,filas[i].masas,filas[i+1].masas,fps)
    const {presion:p,reaccion:[x,y,z]}=muestra
    const apoyo=p&&distribuir(filas[i].soporte,{x:p[0],z:p[1]},patas.length)
    if(!apoyo)resumen.sinReparto++
    if(y<=0)resumen.sinCompresion++
    else resumen.friccionNecesaria=Math.max(resumen.friccionNecesaria,Math.hypot(x,z)/y)
    resumen.maxInercia=Math.max(resumen.maxInercia,Math.hypot(...muestra.inercia))
    muestras.push({frame:i,...muestra,normalPorPata:apoyo?.map(t=>t*y)??null})
  }
  return {unidades:{reaccion:'N/kg',inercia:'N·m/kg',presion:'m'},patas,segmentos,resumen,muestras}
}
