// SPDX-License-Identifier: MIT
import {geometry} from './face-view.js'
import {abrirGLB,verificar} from './face-glb.js'
import {detectFace} from './face-detect.js'
import {detectarOrganos} from './face-organs.js'
import {variable} from './face-variable.js'
import {completarOjos} from './eye-refine.js'
import {Box3} from 'three'

// Adaptador rígido para escaneos y esculturas sin armar. Conserva todas las
// coordenadas de la entrada, sin imponer la talla de un cuerpo humano.
export function anclar(b){
  const io=abrirGLB(b),{doc,leer,atributo}=io
  const i=doc.nodes.findIndex(n=>n.mesh===0),nodo=doc.nodes[i]
  verificar(nodo&&doc.meshes.length===1&&doc.meshes[0].primitives.length===1,'Se necesita una sola superficie indexada')
  if(nodo.skin!==undefined)return b
  verificar(!doc.skins?.length&&!doc.animations?.length&&doc.scenes?.[doc.scene??0]?.nodes.includes(i)&&
    !nodo.rotation&&!nodo.scale&&!nodo.matrix&&!nodo.translation,'Para una escultura estática aplica primero la transformación del nodo')
  const a=doc.meshes[0].primitives[0].attributes
  verificar(a.NORMAL!==undefined&&a.JOINTS_0===undefined&&a.WEIGHTS_0===undefined,'Se necesitan normales y una piel coherente')
  const pos=leer(a.POSITION,'VEC3'),{min,max}=new Box3().setFromArray(pos)
  const pivot=[(max.x+min.x)/2,min.y+.37*(max.y-min.y),(max.z+min.z)/2]
  const j=doc.nodes.push({name:'Head',translation:pivot})-1
  doc.scenes[doc.scene??0].nodes.push(j)
  const w=new Float32Array(pos.length/3*4)
  for(let k=0;k<w.length;k+=4)w[k]=1
  a.JOINTS_0=atributo(new Uint16Array(w.length),'VEC4',{target:34962})
  a.WEIGHTS_0=atributo(w,'VEC4',{target:34962})
  const inv=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,...pivot.map(v=>-v),1])
  doc.skins=[{joints:[j],skeleton:j,inverseBindMatrices:atributo(inv,'MAT4')}]
  nodo.skin=0
  return io.cerrar()
}
import {testigo,distancia} from './second-sight.js'
import {filtrar} from './semantic-filter.js'
import {evaluarObjeto} from './semantic-object.js'
import {hocico} from './semantic-muzzle.js'
import {humano} from './semantic-human.js'
import {perfilAnimal} from './semantic-profile.js'
import {claseGlobal,cavidadesDistintas,recuperar} from './context-fusion.js'

// Contraste de detecciones en reposo. No se fabrican órganos a partir de
// recuentos esperados. Cada pico independiente solo puede usarse una vez.
export function contrastar(principal,red){
  const confirmados={eyes:[],mouths:[]},pares=[],descartes=[]
  for(const grupo of ['eyes','mouths']){
    const ojo=grupo==='eyes',a=principal[grupo],b=red[grupo],candidatos=[]
    for(const [i,o] of a.entries())for(const [j,t] of b.entries()){
      const radio=Math.max(.021*red.span,Math.min(ojo?.072:.088, .49*t.width/red.span+.055*o.width/red.span)*red.span)
      if(o.evidence?.lateral&&t.yaw&&Math.sign(o.evidence.yaw)!==Math.sign(t.yaw))continue
      if(o.covered&&t.source!=='pliegue'&&t.confidence<.67)continue
      const delta=distancia(o,t)/radio
      if(delta>1||t.confidence<(ojo?.29:.43)||t.votes<2&&t.confidence<.51)continue
      if(t.width/o.width>3.6||t.width/o.width<.22)continue
      const base=.58*t.confidence+.24*(1-delta)+.18*Math.min(1,t.votes/4)
      const score=t.semanticScore===undefined?base:.79*base+.21*t.semanticScore
      candidatos.push({i,j,grupo,delta,score})
    }
    const usados=new Set(),seleccion=new Set()
    for(const c of candidatos.sort((a,b)=>b.score-a.score)){
      if(usados.has(c.j)||seleccion.has(c.i))continue
      usados.add(c.j);seleccion.add(c.i);pares.push(c)
    }
    for(const [i,o] of a.entries()){
      if(seleccion.has(i))confirmados[grupo].push(o)
      else descartes.push({grupo,indice:i,center:o.center,motivo:'Sin coincidencia espacial en el segundo detector'})
    }
  }
  const ok=!!(confirmados.eyes.length&&confirmados.mouths.length)
  return {...confirmados,pares,descartes,ok,score:pares.reduce((s,p)=>s+p.score,0)/Math.max(1,pares.length)}
}

// Un arco aislado por encima de los ojos suele ser una ceja. Para
// desactivar la rama de ojos abiertos se exigen dos indicios independientes.
export function requiereVariable(propuesta,cmp,fiable){
  if(propuesta.eyes.some(o=>o.evidence?.lateral||o.evidence?.semantic==='drawn'))return true
  if(cmp.eyes.some(o=>o.covered))return true
  return fiable&&(cmp.eyes.length!==2||cmp.mouths.length!==1||cmp.mouths.some(m=>m.kind!=='lips'))
}
// Las incisiones de un surco débil pueden cortar la piel alrededor de un
// ojo confirmado aunque los dos centros pertenezcan a píxeles distintos.
// Comparar en la vista local tanto la extensión oral como la profundidad.
export function depurarCosturas(anatomy){
  const vetos=[]
  const mouths=anatomy.mouths.filter((m,j)=>{
    if(!anatomy.eyes.length||m.kind==='radial'||m.kind==='beak')return true
    for(const [k,o] of anatomy.eyes.entries()){
      if(o.covered)continue
      const ang=(o.evidence?.yaw||0)*Math.PI/180
      const [x,y,z]=m.center.map((v,i)=>v-o.center[i])
      const u=Math.abs(x*Math.cos(ang)-z*Math.sin(ang))
      const d=Math.abs(z*Math.cos(ang)+x*Math.sin(ang))
      const v=Math.max(0,Math.abs(y)-Math.abs(m.curve||0))
      if(d>Math.max(.5*o.width,.25*m.width))continue
      const directo=Math.hypot(Math.max(0,u-.41*m.width)/o.width,v/o.height)<.48
      const debil=m.evidence?.semantic==='groove'&&m.evidence?.contrast<.76&&
        !m.evidence?.bothBanks&&!(m.evidence?.recess>.08)
      const solape=Math.hypot(Math.max(0,u-.4*m.width)/o.width,
        Math.max(0,v-.22*m.width)/o.height)<.57
      if(directo||debil&&solape){
        vetos.push({mouth:j+1,eye:k+1,center:m.center,reason:directo?'órbita':'surco palpebral'})
        return false
      }
    }
    return true
  })
  if(vetos.length){
    anatomy.mouths=mouths
    anatomy.audit??={}
    anatomy.audit.orbitalVeto=vetos
    anatomy.issues??=[]
    anatomy.issues.push('Se descartó una costura oral por proximidad a la órbita')
  }
  return vetos
}
// El centro de una cuenca bilateral puede quedar en la ceja. Se exige que
// una segunda detección ya contrastada localice ambas comisuras, cuente
// con evidencia de esclerótica y esté dentro de la propia cuenca. Conservar
// el eje de cada ojo por separado, sin fabricar el del lado opuesto.
export function centrarCuencas(a){
  const usados=new Set(),cambios=[]
  if(a.method!=='bilateral'||!a.audit?.contraste?.eyes)return cambios
  for(const [j,o] of a.eyes.entries()){
    if(o.covered)continue
    const distancia=p=>Math.hypot(...p.center.map((v,k)=>(v-o.center[k])/(k===1?o.height:o.width)))
    const p=a.audit.contraste.eyes.filter(p=>!usados.has(p)&&!p.covered&&p.evidence?.semantic==='canthi'&&
      p.confidence>.78&&p.evidence?.sideWhite>.64&&p.width>.22*o.width&&p.width<1.24*o.width&&
      distancia(p)<.44).sort((a,b)=>distancia(a)-distancia(b))[0]
    if(!p||distancia(p)<.105)continue
    usados.add(p)
    cambios.push({index:j+1,source:o.center,center:p.center})
    a.eyes[j]={...p,evidence:{...p.evidence,recentered:true}}
  }
  if(cambios.length)a.audit.recentered=cambios
  return cambios
}
export function evaluarAnatomia(b){
  const salida=estimarAnatomia(b)
  if(salida.ok)centrarCuencas(salida.anatomy)
  if(salida.ok&&depurarCosturas(salida.anatomy).length&&!salida.anatomy.mouths.length)salida.ok=false
  return salida
}
function estimarAnatomia(b){
  const input=anclar(b),g=geometry(input)
  // Los dos pases ven la misma malla en reposo. La red testigo no consume
  // predicciones, máscaras, recortes ni resultados de la vía primaria.
  const previo=evaluarObjeto(g),contexto=claseGlobal(g)
  const objeto=contexto.veto&&!previo.veto?{...previo,veto:true,score:1-contexto.personaje,reason:'Forma global incompatible con el personaje'}:previo
  const {bruto,testigo:independiente}=filtrar(g,testigo(g)),primario=detectarOrganos(g)
  const admitir=o=>o.confidence>=.45&&o.width>0&&o.height>0&&o.center.every(Number.isFinite)
  const propuesta={...primario,eyes:primario.eyes.filter(admitir),mouths:cavidadesDistintas(primario.mouths.filter(admitir))}
  const cmp=contrastar(propuesta,independiente)
  const fiable=cmp.ok&&cmp.score>=.39
  const diagnostico={testigo:independiente,bruto,primario,contraste:cmp,objeto,contexto,duplicadas:primario.mouths.filter(admitir).length-propuesta.mouths.length}
  if(primario.nonFace||objeto.veto){
    const nonFace=primario.nonFace||'Geometría de objeto. '+objeto.reason
    return {input,ok:false,anatomy:{...primario,nonFace,issues:[nonFace],method:'variable',eyes:[],mouths:[],
      audit:{...diagnostico,seleccion:'rechazo'}}}
  }
  // El color y la depresión de la mucosa se evalúan sin usar los máximos
  // RGB del testigo. Una propuesta fallida por sí sola no activa el rig.
  if(!fiable){
    const gesto=hocico(g)
    if(gesto){
      const cruce=contrastar(gesto,independiente)
      diagnostico.hocico={propuesta:gesto,contraste:cruce}
      if(cruce.ok&&cruce.score>=.46&&!cruce.descartes.length){
        if(gesto.mouths.some(o=>o.evidence?.estimatedGap))gesto.issues.push('Distancia entre labios estimada por oclusión')
        const anatomy={...gesto,method:'variable',audit:{...diagnostico,seleccion:'hocico'}}
        return {input,anatomy,ok:true}
      }
    }
  }
  const alternativa=requiereVariable(propuesta,cmp,fiable)
  if(!alternativa){
    const detected=detectFace(input,{mesh:true}),r=detected.result,p=r.profile
    if(r.ok&&p?.regions&&p.mode!=='mask'&&(!r.review||!fiable)){
      const anatomy={method:'bilateral',confidence:r.confidence,eyes:p.regions.eyes.map(o=>({
        center:o.center,width:o.width,height:o.height,covered:o.covered,confidence:r.confidence})),
        mouths:[{center:p.mouth,width:p.mouthWidth,height:p.mouthHeight||.2*p.mouthWidth,kind:'lips',confidence:r.confidence}],
        issues:r.review?['Coincidencia bilateral pendiente de verificación visual']:[]}
      const bilateral=contrastar(anatomy,independiente)
      diagnostico.bilateral=bilateral
      if(bilateral.ok&&!bilateral.descartes.length&&bilateral.score>=.43){
        anatomy.audit={...diagnostico,seleccion:'bilateral'}
        return {input,detected,anatomy,ok:true}
      }
    }
  }
  // Si fallan las vías existentes, contrastar a escala de cabeza completa.
  // Solo autorizar una hipótesis completa con apoyo de la segunda vista.
  if(!fiable){
    const h=humano(g,input)
    if(h){
      const cruce=contrastar(h.anatomy,independiente)
      diagnostico.cabeza={propuesta:h.anatomy,contraste:cruce}
      if(cruce.ok&&!cruce.descartes.length&&cruce.score>=.46){
        const anatomy={...h.anatomy,audit:{...diagnostico,seleccion:'cabeza'}}
        return {input,detected:h.detected,anatomy,ok:true}
      }
    }
    const perfil=perfilAnimal(g)
    if(perfil){
      const cruce=contrastar(perfil,independiente)
      diagnostico.perfil={propuesta:perfil,contraste:cruce}
      if(cruce.ok&&!cruce.descartes.length&&cruce.score>=.46){
        const anatomy={...perfil,method:'variable',audit:{...diagnostico,seleccion:'perfil'}}
        return {input,anatomy,ok:true}
      }
    }
  }
  const issues=[...primario.issues]
  if(cmp.descartes.length)issues.push('La red independiente vetó una o más localizaciones')
  const oralOnly=!cmp.eyes.length&&cmp.mouths.length>0&&cmp.mouths.every(m=>m.confidence>=.7)&&
    cmp.pares.every(p=>p.grupo==='mouths'&&p.score>=.57&&p.delta<.78)&&
    cmp.mouths.every(m=>m.kind==='radial'||m.kind==='beak'||m.evidence?.relief>.3||propuesta.eyes.some(o=>o.covered))
  if(!fiable&&!oralOnly&&cmp.eyes.length<=2&&cmp.mouths.length<=1){
    const rescate=recuperar(g,bruto,contexto)
    diagnostico.recuperacion=rescate
    if(rescate.propuesta){
      const consistente=(k)=>cmp[k].every(o=>rescate.propuesta[k].some(p=>distancia(o,p)<.65*Math.max(o.width,p.width)))
      if(consistente('eyes')&&consistente('mouths')){
        const anatomy={...rescate.propuesta,eyes:[...rescate.propuesta.eyes],audit:{...diagnostico,seleccion:'contexto'}}
        anatomy.audit.volumenOcular=completarOjos(g,anatomy)
        return {input,anatomy,ok:true}
      }
      rescate.motivo='Contradicción con los órganos ya confirmados'
    }
  }
  if(oralOnly)issues.push('Solo movimiento oral. Faltan ojos verificados.')
  if(cmp.eyes.some(o=>o.covered))issues.push('El ojo ya está cerrado en la malla de entrada')
  if(!fiable&&!oralOnly)issues.push('No se confirmó simultáneamente al menos un ojo y una boca')
  const anatomy={...propuesta,method:'variable',eyes:[...cmp.eyes],mouths:cmp.mouths,oralOnly,issues,
    audit:{...diagnostico,seleccion:fiable?'variable':oralOnly?'oral':'rechazo'}}
  if(fiable)anatomy.audit.volumenOcular=completarOjos(g,anatomy)
  return {input,anatomy,ok:fiable||oralOnly}
}
export async function adaptativo(b,opciones,clasico){
  const {input,detected,anatomy,ok}=evaluarAnatomia(b)
  if(!ok){
    const error=new Error('Rostro · '+(anatomy.nonFace||'Evidencia insuficiente de ojos y boca. '+anatomy.issues.join(' ')))
    error.anatomy=anatomy
    throw error
  }
  const res=detected?await clasico(input,{...opciones,profile:'auto'},detected):variable(input,anatomy,opciones)
  if(res.report.lids?.integrated&&res.report.lids.eyes?.length===anatomy.eyes.length){
    anatomy.eyes=res.report.lids.eyes.map(o=>({center:[o.x,o.y,o.z],width:o.width,height:o.height,confidence:anatomy.confidence}))
  }
  res.report.anatomy=anatomy
  const io=abrirGLB(res.bytes)
  const n=io.doc.nodes[res.report.nodo]
  n.extras={...n.extras,octoluzAnatomy:anatomy}
  res.bytes=io.cerrar()
  res.report.bytes=res.bytes.length
  const {auditarOjos}=await import('./eye-audit.js')
  res.report.orbitalAudit=await auditarOjos(res.bytes,anatomy)
  return res
}

