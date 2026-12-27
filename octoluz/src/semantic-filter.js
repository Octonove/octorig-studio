// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs'
import {observar,describir} from './semantic-features.js'
import {pigmento} from './sight-pigment.js'
const modelo=JSON.parse(readFileSync(new URL('./organ-filter.json',import.meta.url)))
if(modelo.schema!=='octoluz.organ-filter/1'||modelo.features!==70||modelo.trees.length!==96)
  throw new Error('Modelo de órganos incompatible')
export function puntuacion(p){
  if(p.length!==modelo.features||!p.every(Number.isFinite))throw Error('Descriptor de órgano no válido')
  let s=0
  for(const arbol of modelo.trees){
    let n=arbol[0]
    while(n.length>1)n=arbol[Math.fround(p[n[0]])<=n[1]?n[2]:n[3]]
    s+=n[0]
  }
  return s/modelo.trees.length
}
export function seleccionar(red,umbral=.30){
  const retenidos={method:'visor/3',span:red.span,eyes:[],mouths:[]}
  for(const grupo of ['eyes','mouths']){
    for(const o of red[grupo]){
      // Zona de incertidumbre. Exigir varios votos de la red frontal, no
      // contar como votos los rayos del perfil ni los píxeles de una isla.
      if(o.semanticScore>=umbral)retenidos[grupo].push(o)
      else if(o.semanticScore>=.2&&o.votes>=3&&!o.yaw&&!o.source&&o.scales>=1&&o.confidence>=.50)
        retenidos[grupo].push({...o,uncertain:true})
    }
    retenidos[grupo].sort((a,b)=>b.semanticScore-a.semanticScore)
  }
  return retenidos
}
// El testigo se filtra antes de mirar el detector primario. Conservar los
// máximos originales hace auditable el coste de cada descarte.
export function filtrar(g,red){
  const vista=observar(g)
  const bruto={...red}
  for(const k of ['eyes','mouths'])bruto[k]=red[k].map(o=>({...o,
    semanticScore:Number(puntuacion(describir(vista,red,o,k)).toFixed(6))}))
  const testigo=seleccionar(bruto)
  const adicionales=pigmento(vista.v)
  for(const o of adicionales){
    if(testigo.eyes.some(p=>Math.hypot(p.center[0]-o.center[0],p.center[1]-o.center[1])<.43*Math.max(p.width,o.width)))continue
    testigo.eyes.push(o)
  }
  testigo.method='visor/3.1'
  return {bruto,testigo}
}
