// SPDX-License-Identifier: MIT
// Segundo detector. Encuentra pares de regiones en la vista completa sin
// presuponer una nariz saliente. Evalúa el contraste y la profundidad de
// ambas mitades de la curva. Las medidas se expresan en distancias oculares.
import {maps} from './face-landmarks.js'
import {project} from './face-view.js'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b))
const normal=x=>Math.exp(-x*x)
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length

function regiones(v,base){
  const {cols:w,rows:h,rgb,z}=v
  const stop=clamp(Math.round(base+30),85,h-2),start=12
  const flags=new Uint8Array(w*stop),stack=new Int32Array(flags.length),items=[]
  for(let y=start;y<stop;y++)for(let x=95;x<w-95;x++){
    const i=y*w+x
    if(!Number.isFinite(z[i]))continue
    const a=rgb[3*i],b=rgb[3*i+1],c=rgb[3*i+2]
    const lo=Math.min(a,b,c),hi=Math.max(a,b,c)
    flags[i]=lo>148&&hi-lo<48?1:hi<72?2:hi>140&&lo<hi*.55&&Math.min(a,b,c)+60<Math.max(b,c)&&a<Math.max(b,c)*.72?3:0
  }
  for(let i=start*w;i<flags.length;i++){
    const type=flags[i]
    if(!type)continue
    let l=w,r=0,t=h,b=0,n=0,sx=0,sy=0,k=1
    stack[0]=i;flags[i]=0
    while(k){
      const p=stack[--k],x=p%w,y=Math.floor(p/w)
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
      n++;sx+=x;sy+=y
      for(const q of [p-w,p+w,p+1,p-1])if(flags[q]===type){flags[q]=0;stack[k++]=q}
    }
    const a=r-l+1,d=b-t+1
    if(n>=36&&a>=6&&d>=5&&a/d<4.2&&a/d>.28&&n/(a*d)>.21&&a<218&&d<169)
      items.push({type,x:sx/n,y:sy/n,w:a,h:d,n})
  }
  return items.sort((a,b)=>b.n-a.n).slice(0,128)
}

function propuestas(v,base,options){
  const m=maps(v),lista=regiones(v,base),out=[]
  for(const a of lista)for(const b of lista){
    if(a.type!==b.type||a.x>=400||b.x<=400)continue
    const d=b.x-a.x,x=(a.x+b.x)/2,y=(a.y+b.y)/2
    if(d<31||d>315||Math.abs(x-400)>.18*d||Math.abs(a.y-b.y)>.15*d||
      y<d*.36||base-y<.43*d||base-y>3.1*d||Math.abs(Math.log(a.n/b.n))>1.45||
      Math.max(a.h,b.h)>.84*d||Math.min(a.h,b.h)<.065*d||m.mask(x,y,.62*d,.16*d)<.95)continue
    const contraste=mean([a,b].map(u=>{
      const c=m.lum(u.x,u.y,.15*u.w,.18*u.h)
      const borde=mean([-1,1].map(s=>m.lum(u.x,u.y+s*u.h*.7,.21*u.w,.05*d)))
      return Math.abs(c-borde)
    }))
    const sim=normal((a.y-b.y)/(.115*d))*normal(Math.log(a.n/b.n)/1.12)
    const w=mean([a.w,b.w]),h=mean([a.h,b.h])
    const score=.24*sim+.2*normal((x-400)/(.1*d))+.26*clamp(contraste/85)+
      .17*normal(((base-y)/d-1.42)/.92)+.13*normal((h/d-.34)/.3)
    if(score>.51)out.push({x,y,d,score,h,w,source:'par de regiones',type:a.type})
  }
  for(const a of options.slice(0,14)){
    const {x,y,d,score}=a.eye
    if((base-y)/d<.45||(base-y)/d>3.1||score<.45)continue
    out.push({x,y,d,score:.58*score+.42*a.score,source:'cuencas',nose:a.nose})
  }
  const mejores=[]
  for(const a of out.sort((a,b)=>b.score-a.score)){
    if(mejores.some(b=>Math.abs(a.y-b.y)<.13*a.d&&Math.abs(a.d-b.d)<.16*a.d))continue
    mejores.push(a)
    if(mejores.length>=6)break
  }
  return mejores
}

// La boca debe formar un trazo continuo a ambos lados. El término de
// pendiente penaliza bordes de nariz, barba, casco y discontinuidades.
function buscar(view,eye,base){
  const {lum,mask,dep}=maps(view),samples=new Map()
  function signal(x,y){
    y=Math.round(y)
    const key=x+800*y
    if(samples.has(key))return samples.get(key)
    const l=lum(x,y,3,2),z=dep(x,y,3,2)
    let top=-1
    for(const dy of [7,15,24]){
      const a=lum(x,y-dy,3,3),b=lum(x,y+dy,3,3)
      const high=dep(x,y-dy,3,2),low=dep(x,y+dy,3,2)
      const c=(Math.min(a,b)*.72+(a+b)*.14-l)/(14+.13*Math.max(a,b))
      const valley=((low+high)*.5-z)/(dy*.38)
      const s=Math.max(.94*c+.06*valley,.72*valley+.28*c)
      top=Math.max(top,clamp(s,-.4,1)*normal(Math.max(0,Math.abs(high-low)-dy*.84)/(dy*1.6)))
    }
    samples.set(key,top)
    return top
  }
  let best
  const first=Math.round(eye.y+96),last=Math.min(482,Math.round(eye.y+275),Math.round(base+36))
  for(let y=first;y<=last;y+=2){
    if(mask(400,y,66,21)<.985)continue
    const z=dep(400,y,6)
    if(Math.abs(z-dep(400+eye.x,eye.y,7))>155)continue
    const anterior=dep(400,y-27,6),inferior=dep(400,y+26,6)
    const curva=normal(Math.max(0,Math.abs(anterior-inferior)-28)/33)
    const profundidad=normal(Math.max(0,z-Math.min(anterior,inferior)-13)/14)
    const margen=(.68+.32*normal((y-eye.y-174)/70))*curva*profundidad
    for(let i=-5;i<=14;i++){
      const bend=i*.1,franjas=[-1,1].map(s=>[6,14,23,32,42,52,62,72,82].map(d=>signal(400+s*d,y-bend*d*d/200)))
      const [a,b]=franjas.map(v=>mean(v.slice(0,6))*.8+mean(v.slice(6))*.2)
      const central=mean(franjas.map(v=>mean(v.slice(0,3))))
      const score=(.44*Math.min(a,b)+.16*(a+b)+.24*central)*margen/(1+.08*Math.abs(bend))
      if(!best||score>best.score)best={y,bend,score}
    }
  }
  if(!best)return
  const {y,bend,score}=best
  const ends=[-1,1].map(sign=>{
    let last=30
    for(let d=30;d<=123&&d-last<15;d+=3){
      const at=y-bend*d*d/200
      if(Math.max(...[-3,0,3].map(q=>signal(400+sign*d,at+q)))>clamp(score*.52,.14,.42))last=d
    }
    return last
  })
  const radius=clamp(Math.min(...ends)+6,43,117)
  const curve=clamp(bend*radius**2/200,-radius*.34,radius*.48)
  const bajo=mean([-48,0,48].map(x=>lum(400+x,y+32,7)))
  const encima=mean([-48,0,48].map(x=>lum(400+x,y-24,7)))
  const beard=encima<bajo*.76&&encima<124
  return {s:{y,bend:200*curve/radius**2,score,radius,curve,ends},beard}
}

export function consenso(g,v,base,options,ocular){
  const candidatos=[]
  for(const a of propuestas(v,base,options)){
    const [cx,cy]=v.point(a.x,a.y),dist=a.d/v.px
    const fine=project(g,{cx,top:cy+.72*dist,span:4*dist,rows:540,cols:800})
    const e=ocular(fine)
    if(e.eyes==='procedural'){
      e.eyes='preserve'
      if(a.w&&a.h){
        e.w=clamp(200*a.w/a.d*1.24,56,143)
        e.h=clamp(200*a.h/a.d*1.22,32,Math.min(116,e.w*1.44))
      }
    }
    if(![e.x,e.y,e.w,e.h].every(Number.isFinite)||e.x<e.w*.42||e.x>173||e.h>=e.w*1.87)continue
    const puntos=[-1,1].map(s=>fine.point(400+s*e.x,e.y)[2])
    if(!puntos.every(Number.isFinite)||Math.abs(puntos[0]-puntos[1])>dist*.38)continue
    const neck=144+200*(base-a.y)/a.d
    const res=buscar(fine,e,neck)
    if(!res)continue
    const {s,beard}=res
    if(!Number.isFinite(fine.point(400,s.y)[2])||s.y-e.y<.85*e.h)continue
    const q=.43*a.score+.4*clamp(s.score/.61)+.11*normal((neck-s.y-102)/144)+.06*clamp(Math.min(...s.ends)/65)
    const score=clamp(q,0,.96)
    if(s.score>=.17&&score>=.55&&Math.min(...s.ends)>=36){
      candidatos.push({fine,e,s,mode:beard?'beard':'closed',score,source:a.source,strength:a.score})
    }else if(a.score>.71&&neck>241){
      // Si no hay una ranura bilateral verificable, no se hace una incisión.
      const y=Math.min(365,neck-17,e.y+173),z=fine.point(400,y)[2]
      if(Number.isFinite(z)&&Math.abs(z-puntos[0])<dist*.66)
        candidatos.push({fine,e,s:{y,radius:81,curve:0,bend:0,height:70,score:s.score},mode:'mask',
          score:.58*a.score,source:'presión sin corte',strength:a.score})
    }
  }
  return candidatos.sort((a,b)=>b.score-a.score)[0]
}

