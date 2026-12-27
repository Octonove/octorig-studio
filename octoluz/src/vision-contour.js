// SPDX-License-Identifier: MIT
// Seguimiento en la normal del contorno con plantillas RGB firmadas.
// A diferencia del cambio medio de la zona, conserva el sentido de apertura.
const mediana=a=>a.length?a.slice().sort((x,y)=>x-y)[a.length>>1]:0
const red=x=>Math.round(x*1000)/1000
const media=a=>a.reduce((s,n)=>s+n,0)/Math.max(1,a.length)
function muestra(im,w,h,x,y){
  if(x<0||y<0||x>w-2||y>h-2)return null
  const i=x|0,j=y|0,k=3*(j*w+i),u=x-i,v=y-j
  const f=k=>(1-v)*((1-u)*im[k]+u*im[k+3])+v*((1-u)*im[k+3*w]+u*im[k+3*w+3])
  return [f(k),f(k+1),f(k+2)]
}
function gradiente(im,w,h,r,t){
  const punto=q=>muestra(im,w,h,r.x+r.u*q,r.y+r.v*q)
  const a=punto(t-1.3),b=punto(t+1.3)
  if(!a||!b)return null
  const g=b.map((c,i)=>c-a[i]),f=Math.hypot(...g)
  if(f<16)return null
  return {t,g,f}
}
export function rayos(base,w,h,z,clase){
  const radios=[],radial=clase==='radial'
  const a=z.w/2,b=Math.max(z.h/2,a*(radial?.67:clase==='eye'?.26:.17))
  if(![a,b,z.x,z.y].every(Number.isFinite)||a<3||b<2||Math.max(a,b)>Math.max(w,h))return []
  for(let i=0;i<32;i++){
    const angulo=2*Math.PI*i/32,dx=Math.cos(angulo),dy=Math.sin(angulo)
    if(!radial&&Math.abs(dy)<.56)continue
    const l=Math.hypot(dx*a,dy*b)
    const r={x:z.x,y:z.y,u:dx*a/l,v:dy*b/l,l,i}
    let mejor=null,nota=0
    for(let t=Math.max(1,l*(radial?.5:.2));t<=1.46*l;t+=.65){
      const p=gradiente(base,w,h,r,t)
      if(!p)continue
      const calidad=p.f/(1+2*(t/l-.92)**2)
      if(calidad>nota){nota=calidad;mejor=p}
    }
    if(mejor&&mejor.f>=27)radios.push({...r,...mejor})
  }
  return radios
}
export function seguir(im,w,h,radios){
  const trazas=[]
  for(const r of radios){
    let mejor=null,nota=-Infinity
    for(let d=-Math.min(42,Math.ceil(r.t*.95));d<=Math.min(42,Math.ceil(r.l*.85));d++){
      const p=gradiente(im,w,h,r,r.t+d)
      if(!p)continue
      const coseno=p.g.reduce((s,v,i)=>s+r.g[i]*v,0)/(p.f*r.f)
      if(coseno<.72)continue
      const q=coseno*Math.min(p.f/r.f,r.f/p.f)**.45-.17*Math.abs(d)/Math.max(2,r.l)
      if(q>nota){nota=q;mejor=d}
    }
    if(nota>.47)trazas.push({id:r.i,d:mejor,n:mejor/r.l,conf:nota})
  }
  const desplazamiento=mediana(trazas.map(q=>q.n))
  return {puntos:trazas.length,desplazamiento:red(desplazamiento),px:red(mediana(trazas.map(q=>q.d))),
    expansion:red(trazas.filter(q=>q.d>=1&&q.n>.036).length/Math.max(1,radios.length)),
    contraccion:red(trazas.filter(q=>q.d<=-1&&q.n<-.036).length/Math.max(1,radios.length)),confianza:red(media(trazas.map(q=>q.conf)))}
}

export function seguimiento(base,cuadros,w,h,z,clase,pico){
  const radios=rayos(base,w,h,z,clase)
  const serie=cuadros.map(({f,img})=>({f,...seguir(img,w,h,radios)}))
  const maximo=serie.find(q=>q.f===pico)
  const correctos=serie.filter(t=>t.puntos>=6&&t.puntos>=radios.length*.42)
  const sentido=clase==='eye'?'contraccion':'expansion'
  const apoyo=correctos.filter(q=>q[sentido]>=.3)
  const cercano=apoyo.some(q=>Math.abs(q.f-pico)<=2)
  const medible=radios.length>=8&&correctos.length>=Math.min(3,cuadros.length)
  return {clase,rayos:radios.length,medible,pico,maximo,serie,
    movimiento:medible&&cercano&&apoyo.length>=2,
    deriva:Math.max(0,...correctos.map(t=>Math.abs(t.px)))}
}

