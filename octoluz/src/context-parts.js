// SPDX-License-Identifier: MIT
// Hipótesis locales de dos cuencas y una cavidad. La vía de anatomía
// variable se mantiene independiente. No se inventan máximos ausentes.
import {observar} from './semantic-features.js'
const maximo=lista=>lista.filter(o=>o.width>0&&o.height>0&&o.center.every(Number.isFinite)&&!o.yaw)
  .sort((a,b)=>b.confidence-a.confidence).slice(0,20)
const relativo=(x,y)=>Math.min(x/y,y/x)
export function hipotesis(g,red){
  const {v,span}=observar(g),ojos=maximo(red.eyes),bocas=maximo(red.mouths),salida=[]
  const medir=(x,y)=>{
    const i=Math.round((x-v.cx)*v.px+v.cols/2),j=Math.round((v.top-y)*v.px)
    const k=j*v.cols+i
    return i>0&&i<v.cols-1&&j>0&&j<v.rows-1?[v.z[k],(v.rgb[3*k]+v.rgb[3*k+1]+v.rgb[3*k+2])/765]:[-Infinity,0]
  }
  for(const a of ojos)for(const b of ojos){
    const d=b.center[0]-a.center[0]
    if(d<span*.055||d>.74*span||Math.abs(b.center[1]-a.center[1])>.235*d||Math.abs(b.center[2]-a.center[2])>.44*d)continue
    const [x,y,z]=a.center.map((t,i)=>(t+b.center[i])/2)
    for(const m of bocas){
      const dx=Math.abs(m.center[0]-x)/d,dy=(y-m.center[1])/d,dz=(m.center[2]-z)/d
      if(dx>.6||dy<.11||dy>1.91||dz<-.62||dz>1.75)continue
      const p=[d/span,Math.abs((x-v.cx)/span),(v.top-y)/span,dx,dy,dz,
        Math.abs(b.center[1]-a.center[1])/d,Math.abs(b.center[2]-a.center[2])/d,
        relativo(a.width,b.width),relativo(a.height,b.height),
        Math.min(a.confidence,b.confidence),Math.max(a.confidence,b.confidence),m.confidence,
        Math.min(a.votes,b.votes),Math.min(a.scales,b.scales),m.votes,m.scales,
        Math.min(a.width,b.width)/d,Math.max(a.width,b.width)/d,m.width/d,m.height/d,
        (a.height/a.width+b.height/b.width)/2,m.height/m.width,
        +(!!a.source&&!!b.source),+(!!m.source),+(m.kind==='beak')]
      for(const f of [-.3,0,.25,.5,.75,1,1.25]){
        const Y=y-f*dy*d
        const l=medir(x-.48*d,Y),r=medir(x+.48*d,Y),c=medir(x,Y)
        p.push((c[0]-z)/d,(c[0]-(r[0]+l[0])/2)/d,Math.abs(l[0]-r[0])/d,
          c[1]-(l[1]+r[1])/2,Math.abs(l[1]-r[1]),+Number.isFinite(l[0]+r[0]+c[0]))
      }
      salida.push({p:p.map(t=>Number.isFinite(t)?Math.fround(t):0),a,b,m})
    }
  }
  return {salida,v,span}
}
