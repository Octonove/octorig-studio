// SPDX-License-Identifier: MIT
// Descriptores de aspecto, relieve local y contexto para una propuesta del testigo.
// Ningún dato del rig, propuesta primaria, nombre de archivo o especie.
import {project} from './face-view.js'
import {lienzo} from './second-sight.js'

export function observar(g){
  const {cx,cy,span}=lienzo(g)
  const v=project(g,{cx,top:cy+.5*span,span,cols:448,rows:448})
  let frente=-Infinity
  for(const z of v.z)frente=Math.max(frente,z)
  return {v,span,frente}
}
const media=a=>a.reduce((s,n)=>s+n,0)/Math.max(1,a.length)
const desv=a=>{const m=media(a);return Math.sqrt(media(a.map(t=>(t-m)**2)))}
const rango=a=>a.length?Math.max(...a)-Math.min(...a):0
const acotar=(x,max=1)=>Math.max(-max,Math.min(max,x))

export function describir({v,span,frente},red,o,grupo){
  const ojo=grupo==='eyes', [x,y,z]=o.center, w=o.width/span
  const u=(x-v.cx)*v.px+v.cols/2,t=(v.top-y)*v.px
  const p=[+ojo,o.confidence,Math.log2(1+Math.min(64,o.votes||1)),o.scales||0,
    +(!!o.obliqueSupport),+(!!o.yaw),+(o.kind==='beak'),w,o.height/o.width,
    Math.abs(u/v.cols-.5),t/v.rows,acotar((frente-z)/span)]
  // Contexto relativo. Se admite cualquier número de órganos, incluso uno solo.
  for(const k of ['eyes','mouths']){
    let debajo=0,encima=0,alineado=0,junto=0,cerca=1
    for(const a of red[k]){
      if(a===o)continue
      const dx=Math.abs(a.center[0]-x)/span,dy=(a.center[1]-y)/span
      const r=Math.hypot(dx,dy),c=a.confidence
      cerca=Math.min(cerca,r)
      if(r<.055)junto=Math.max(junto,c)
      if(k===grupo&&dx>.05&&dx<.66&&Math.abs(dy)<.12*dx+.01){
        const razon=a.width/o.width
        alineado=Math.max(alineado,c*Math.min(razon,1/razon))
      }
      if(dx<.32&&Math.abs(dy)>.045&&Math.abs(dy)<.48){
        if(dy>0)encima=Math.max(encima,c)
        else debajo=Math.max(debajo,c)
      }
    }
    p.push(encima,debajo,alineado,junto,cerca)
  }
  // Cuatro anillos. Medir color o profundidad absolutos no es suficiente
  // para separar un iris de una mancha, ni una ranura de una boca.
  const largo=Math.max(9,Math.min(128,o.width*v.px))
  const alto=largo*Math.max(.29,Math.min(1,o.height/o.width))
  let inicial
  for(const radio of [.12,.36,.59,.9]){
    const gris=[],rojo=[],saturacion=[],relieve=[],horizontal=[],vertical=[],naturales=[]
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,cs=Math.cos(a),sn=Math.sin(a)
      const X=Math.round(u+cs*radio*largo),Y=Math.round(t+sn*radio*alto)
      if(X<1||X>=v.cols-1||Y<1||Y>=v.rows-1)continue
      const j=Y*v.cols+X
      if(!Number.isFinite(v.z[j]))continue
      const r=v.rgb[j*3],g=v.rgb[j*3+1],b=v.rgb[j*3+2],c=(r+g+b)/765
      gris.push(c);rojo.push((r-g)/255);saturacion.push((Math.max(r,g,b)-Math.min(r,g,b))/255)
      relieve.push(acotar((v.z[j]-z)*v.px/largo))
      naturales.push(v.shade[j])
      if(Math.abs(cs)>.8)horizontal.push(c)
      if(Math.abs(sn)>.8)vertical.push(c)
    }
    const l=media(gris),h=media(relieve)
    inicial??={l,h}
    p.push(gris.length/32,l,desv(gris),rango(gris),media(rojo),media(saturacion),
      h,desv(relieve),desv(naturales),media(horizontal)-media(vertical),l-inicial.l,h-inicial.h)
  }
  return p.map(f=>Number.isFinite(f)?Math.fround(f):0)
}
