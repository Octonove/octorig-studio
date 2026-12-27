// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs'
import {describirForma} from './context-shape.js'
import {hipotesis} from './context-parts.js'
const pesos=JSON.parse(readFileSync(new URL('./context-weights.json',import.meta.url)))
if(pesos.schema!=='octoluz.contexto/1'||pesos.forma.columnas!==129||pesos.partes.columnas!==68||
  [pesos.forma,pesos.partes].some(m=>m.arboles.length!==128))throw Error('Pesos de contexto incompatibles')
export function inferirContexto(tipo,p){
  const m=pesos[tipo]
  if(!['forma','partes'].includes(tipo)||!Array.isArray(p)||p.length!==m.columnas||!p.every(Number.isFinite))
    throw Error('Variables de contexto no válidas')
  let s=0
  for(const a of m.arboles){
    let n=a[0]
    while(n.length>1)n=a[Math.fround(p[n[0]])<=n[1]?n[2]:n[3]]
    s+=n[0]
  }
  return s/m.arboles.length
}
export function claseGlobal(g){
  const personaje=inferirContexto('forma',describirForma(g))
  return {personaje,veto:personaje<.52,metodo:'forma/1'}
}
// La sombra del labio inferior no debe crear otro canal si coincide en
// anchura, profundidad y posición con el borde de una cavidad medida.
export function cavidadesDistintas(lista){
  return lista.filter(m=>m.evidence?.semantic!=='groove'||!lista.some(r=>{
    if(!['cavity','radial'].includes(r.evidence?.semantic)||r.width<=m.width||r.height<m.height)return false
    const [x,y,z]=m.center.map((t,i)=>Math.abs(t-r.center[i]))
    return x<.3*r.width&&y<.94*r.height&&z<.58*r.width
  }))
}
function refinar(o,v,d,ocular){
  const px=v.px,x=(o.center[0]-v.cx)*px+v.cols/2,y=(v.top-o.center[1])*px
  const ancho=Math.max(4,Math.min(o.width,ocular?.49*d:1.04*d)*px)
  const alto=Math.max(3,Math.min(o.height,ocular?.41*d:.36*d)*px)
  const n=v.cols
  const gris=i=>(v.rgb[3*i]+v.rgb[3*i+1]+v.rgb[3*i+2])/765
  const r=Math.max(2,Math.round(alto*(ocular?.46:.54)))
  let masa=0,xm=0,ym=0,soporte=0,muestras=0
  for(let j=Math.max(r,Math.round(y-.7*alto));j<Math.min(n-r,Math.ceil(y+.7*alto));j++)
    for(let i=Math.max(1,Math.round(x-.46*ancho));i<Math.min(n-1,Math.ceil(x+.46*ancho));i++){
      const k=n*j+i,a=k-r*n,b=k+r*n
      muestras++
      if(!Number.isFinite(v.z[k])||Math.abs(v.z[k]-o.center[2])*px>ancho*.48)continue
      soporte++
      if(!Number.isFinite(v.z[a]+v.z[b]))continue
      const contraste=.5*(gris(a)+gris(b))-gris(k)
      const valle=(.5*(v.z[a]+v.z[b])-v.z[k])*px/r
      const w=Math.max(0,contraste+.19*Math.min(.5,Math.max(0,valle))-.052)*
        Math.exp(-7*((i-x)/ancho)**2-3*((j-y)/alto)**2)
      masa+=w;xm+=w*i;ym+=w*j
    }
  if(soporte<.51*muestras||soporte<6)return null
  const X=masa>.16?x+.45*(xm/masa-x):x,Y=masa>.16?y+.54*(ym/masa-y):y
  const center=v.point(X,Y)
  if(!center.every(Number.isFinite)||Math.abs(center[2]-o.center[2])*px>ancho*.48)return null
  const evidence={semantic:ocular?'orbitaContextual':'aberturaContextual',support:soporte/muestras,
    contrast:masa/soporte,source:o.source||'red',estimated:true}
  const out={center,width:ancho/px,height:alto/px,confidence:o.confidence,evidence}
  if(!ocular)Object.assign(out,{kind:o.kind==='beak'?'beak':'lips',curve:0,gap:0})
  return out
}
export function recuperar(g,red,contexto){
  if(contexto.personaje<.63)return {motivo:'Forma global incierta'}
  const {v,salida}=hipotesis(g,red)
  const candidatos=salida.map(({p,a,b,m})=>{
    const forma=inferirContexto('partes',p)
    const aspecto=(a.semanticScore+b.semanticScore+m.semanticScore)/3
    return {a,b,m,forma,aspecto,puntuacion:.73*forma+.27*aspecto}
  }).sort((a,b)=>b.puntuacion-a.puntuacion)
  const mejor=candidatos[0]
  if(!mejor)return {motivo:'Sin agrupación compatible',cantidad:0}
  const {a,b,m,forma,aspecto,puntuacion}=mejor
  const datos={cantidad:candidatos.length,forma,aspecto,puntuacion}
  const d=b.center[0]-a.center[0]
  // La vía de rescate exige convergencia de indicios locales y forma
  // global. Dos grupos plausibles y distantes no se reducen a un solo rostro.
  if(puntuacion<.475||forma<.42||aspecto<.24||
     Math.abs(m.center[0]-(a.center[0]+b.center[0])/2)>.35*d||
     Math.min(a.width,b.width)<.09*d||Math.max(a.width,b.width)>.9*d||
     Math.min(a.confidence,b.confidence,m.confidence)<.21)
    return {...datos,motivo:'Agrupación insuficiente'}
  const distinto=candidatos.slice(1).some(t=>t.puntuacion>puntuacion-.052&&
    [[t.a,a],[t.b,b],[t.m,m]].some(([u,w])=>Math.hypot(u.center[0]-w.center[0],u.center[1]-w.center[1])>.35*d))
  if(distinto)return {...datos,motivo:'Dos interpretaciones incompatibles'}
  const eyes=[a,b].map(o=>refinar(o,v,d,true)),boca=refinar(m,v,d,false)
  if(!boca||eyes.some(o=>!o))return {...datos,motivo:'Profundidad o superficie insuficiente'}
  const mouths=[boca]
  return {...datos,propuesta:{eyes,mouths,confidence:puntuacion,method:'variable',
    issues:['Anatomía estimada por contexto. Verificar los límites de los órganos.']}}
}
