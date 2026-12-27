// SPDX-License-Identifier: MIT
// Red convolucional de calor facial. Pesos HWIO, BN fusionada en la convolución.
import {readFileSync} from 'node:fs'
const red=JSON.parse(readFileSync(new URL('./vision-weights.json',import.meta.url)))
if(red.schema!=='octoluz.vision/1')throw Error('Versión de visión incompatible')
for(const layer of red.layers){
  layer.w=new Float32Array(layer.w)
  layer.b=new Float32Array(layer.b)
}

import {convoluciones} from './convolucion.js'
export function inferir(datos){return convoluciones(datos,red,4)}

const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
function escala({rgb,shade,cols,rows},paso,cy,signo){
  const recorte=new Float32Array(112*112*4).fill(-1)
  for(let y=0;y<112;y++)for(let x=0;x<112;x++){
    const u=Math.round(400+(x-56)*paso*signo),v=Math.round(cy+(y-56)*paso)
    if(u<0||u>=cols||v<0||v>=rows)continue
    const j=v*cols+u,i=4*(112*y+x)
    for(let a=0;a<3;a++)recorte[i+a]=rgb[3*j+a]/127.5-1
    recorte[i+3]=2*shade[j]-1
  }
  const plano=inferir(recorte),puntos=[]
  for(let i=0;i<28*28;i++){
    const x=(i%28-14)*4*paso*signo,y=cy+((i/28|0)-14)*4*paso
    if(y<16||y>510||Math.abs(x)>200)continue
    const [eye,mouth,zona,w,h,ancho,tela]=plano.subarray(i*7,i*7+7)
    puntos.push({x,y,eye,mouth,zona,w,h,ancho,tela})
  }
  function pico(tipo,filtrar){
    const campos=puntos.filter(filtrar)
    const p=campos.reduce((a,b)=>a[tipo]>b[tipo]?a:b)
    const m={x:0,y:0,w:0,h:0,ancho:0,tela:0}
    let sum=0
    for(const q of campos){
      if(Math.hypot(q.x-p.x,q.y-p.y)>paso*11||q[tipo]<.06)continue
      const f=q[tipo]**2
      for(const k in m)m[k]+=q[k]*f
      sum+=f
    }
    for(const k in m)m[k]/=sum||1
    return {...m,score:limitar(p[tipo],0,1)}
  }
  const a=pico('eye',p=>p.x< -32&&p.y<275),b=pico('eye',p=>p.x>32&&p.y<275)
  const boca=pico('mouth',p=>Math.abs(p.x)<64&&p.y>174)
  const x=(b.x-a.x)/2,y=(a.y+b.y)/2
  const w=(a.w+b.w)*x,h=(a.h+b.h)*x
  const par=Math.min(a.score,b.score)*Math.exp(-(Math.abs(a.x+b.x)+Math.abs(a.y-b.y))/(x||1))
  const labio=boca.score*limitar(1-Math.abs(boca.x)/90,0,1)
  return {x,y,w,h,par,labio,my:boca.y,mw:boca.ancho*2*x,mask:limitar(boca.tela,0,1)}
}

// Combinar tres resoluciones con una vista reflejada y comprobar la simetría
// antes de convertir la predicción a posiciones de superficie en el GLB.
export function reconocer(v){
  const pases=[escala(v,5,217,1),escala(v,6.6,227,-1),escala(v,4.2,199,1)]
  const media=(k,peso)=>pases.reduce((s,p)=>s+p[k]*p[peso]**2,0)/Math.max(1e-8,pases.reduce((s,p)=>s+p[peso]**2,0))
  const [x,y,w,h,par]=['x','y','w','h','par'].map(k=>media(k,'par'))
  const [my,mw,mask,labio]=['my','mw','mask','labio'].map(k=>media(k,'labio'))
  const estable=pases.filter(p=>p.par>.21&&Math.hypot(p.x-x,p.y-y)<.26*x).length>=2
  const ojos=estable&&par>.32&&x>51&&x<167&&y>35&&y<248&&w>.44*x&&h>.18*x&&w<1.88*x&&h<1.85*x
  const labios=ojos&&labio>.34&&my-y>.64*x&&my-y<2.88*x&&mw>.64*x&&mw<3.35*x&&
    pases.filter(p=>p.labio>.23&&Math.abs(p.my-my)<.26*x).length>=2
  return {model:red.schema,views:pases.length,ojos,labios,x,y,w,h,par,my,mw,labio,mask}
}
