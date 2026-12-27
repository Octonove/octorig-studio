// SPDX-License-Identifier: MIT
// Detector 0.14.1. La entrada es una superficie en reposo (+Z frontal, +Y arriba).
// No se leen nombres, grupos, esqueleto, etiquetas ni el orden de los modelos.
import {frontal,propuestas,distancia,saturar} from './organ-components.js'
import {bocas} from './organ-mouths.js'
import {cerrados,laterales} from './organ-views.js'
import {detectarCarcasa} from './organ-housing.js'
import {reconocerSolidos} from './organ-solids.js'
import {project} from './face-view.js'
import {reconocer} from './vision.js'

const redondear=n=>Math.round(saturar(n)*1000)/1000
const vacio=motivo=>({eyes:[],mouths:[],confidence:0,issues:[motivo]})

function seleccion(candidatas){
  // Sólo una señal débil necesita corroboración de un segundo perfil
  // a escala parecida. No se crea ninguna pareja por simetría.
  return candidatas.filter(o=>o.fuerte||candidatas.some(q=>q!==o&&q.valor>.56&&
    distancia(q,o)<8.6*Math.max(q.tam,o.tam)&&q.tam/o.tam>.53&&q.tam/o.tam<1.88&&
    (q.evidence.semantic===o.evidence.semantic||q.fuerte)))
}

// En caso de ver sólo dos núcleos oscuros y pequeños, la red previa puede
// confirmar las comisuras de los párpados. Nunca inventa otro ojo o boca.
function afinar(g,v,ojos,orales){
  if(ojos.length!==2||orales.length!==1||orales[0].kind!=='lips')return
  const [a,b]=ojos,d=Math.abs(a.x-b.x),x=(a.x+b.x)*.5,y=(a.y+b.y)*.5
  if(d<3.25*Math.max(a.tam,b.tam)||Math.abs(a.y-b.y)>.23*d||Math.abs(x-orales[0].x)>.26*d)return
  const [cx,h]=v.point(x,y),paso=d/v.px
  const fino=project(g,{cx,top:h+.72*paso,span:4*paso,rows:540,cols:800})
  const red=reconocer(fino)
  const coincide=red.ojos&&red.labios&&Math.abs(red.y-144)<37&&Math.abs(red.x-100)<28&&
    Math.abs(red.my-144-(orales[0].y-y)*200/d)<45
  if(!coincide)return
  for(const o of ojos){
    o.a=Math.min(.53*d,1.31*o.a,Math.max(o.a,red.w*d/200))
    o.b=Math.min(.24*d,1.3*o.b,Math.max(o.b,red.h*d/200))
    o.evidence.refined=true
    o.valor=Math.max(o.valor,.5+red.par*.32)
  }
  orales[0].valor=Math.max(orales[0].valor,.5+red.labio*.32)
}

export function detectarOrganos(g){
  const v=frontal(g)
  if(!v)return vacio('No hay extensión frontal medible.')
  const {ojos:candidatas,oscuros}=propuestas(v)
  const visibles=seleccion(candidatas)
  visibles.push(...laterales(g,v,visibles))
  visibles.push(...cerrados(v,oscuros,visibles))
  let orales=bocas(v,visibles,oscuros)
  const nonFaceEvidence=detectarCarcasa(g,v,visibles,orales)
  if(nonFaceEvidence){
    const nonFace='Carcasa con superficies ortogonales y rebordes mecánicos de lente.'
    return {...vacio(nonFace),nonFace,nonFaceEvidence}
  }
  if(!visibles.length||orales.every(o=>o.estimada)){
    const solidos=reconocerSolidos(g,v)
    if(!visibles.length&&solidos.ojos.length){
      visibles.push(...solidos.ojos)
      orales=bocas(v,visibles,oscuros)
    }
    // Una pieza con eje y límites propios tiene prioridad sobre una
    // inferencia a partir del borde inferior. Respetar los surcos medidos.
    if(solidos.bocas.length&&orales.every(o=>o.estimada))orales=solidos.bocas
  }
  if(!visibles.some(o=>o.covered||o.evidence.lateral))afinar(g,v,visibles,orales)
  const issues=[]
  if(!visibles.length)issues.push('Sin evidencia ocular frontal o lateral suficiente.')
  function situar(o){
    const center=o.center??v.point(o.x,o.y)
    if(Number.isFinite(o.margen))center[2]=o.margen
    if(!center.every(Number.isFinite)){
      issues.push('Hay una abertura sin superficie en el centro de un órgano.')
      return null
    }
    const confianza=o.valor
    const salida={center,evidence:o.evidence,width:o.a/v.px,height:o.b/v.px,confidence:redondear(confianza)}
    if(o.covered)salida.covered=true
    if(o.kind){
      Object.assign(salida,{kind:o.kind,curve:o.curve/v.px,gap:(o.gap??0)/v.px})
      if(o.kind==='radial')salida.radius=(o.a+o.b)*.25/v.px
      if(o.kind==='beak'&&o.evidence.estimated)issues.push('Pico estimado por su volumen. No hay un surco oral confirmado.')
      if(o.estimada)issues.push('Mandíbula estimada por el borde inferior del hocico. No se distingue el surco oral.')
    }
    return salida
  }
  const ordenar=(a,b)=>a.x-b.x||a.y-b.y
  const eyes=visibles.sort(ordenar).map(situar).filter(Boolean)
  const mouths=orales.sort(ordenar).map(situar).filter(Boolean)
  if(!mouths.length)issues.push('No se reconoce una boca separada de los ojos.')
  if(eyes.some(o=>o.confidence<.59))issues.push('Hay núcleos oculares de bajo contraste sin contorno confirmado.')
  if(mouths.some(o=>o.confidence<.64&&!o.evidence.estimated))issues.push('El surco oral es ambiguo.')
  const confianzaMinima=lista=>Math.min(...lista.map(o=>o.confidence))
  const confidence=eyes.length&&mouths.length?redondear(Math.min(confianzaMinima(eyes),confianzaMinima(mouths))):0
  return {eyes,mouths,confidence,issues}
}
