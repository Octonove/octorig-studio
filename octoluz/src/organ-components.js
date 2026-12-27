// SPDX-License-Identifier: MIT
// Propuestas de órganos en la proyección frontal. Usamos varios cortes de
// luminancia para conservar la pupila incluso si el iris se une al delineado.
import {perfilIris} from './organ-iris.js'
import {project} from './face-view.js'
import {maps} from './face-landmarks.js'
export const saturar=x=>Math.min(1,Math.max(0,x))
export const distancia=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export function frontal(g){
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity
  for(let i=0;i<g.pos.length;i+=3){
    xmin=Math.min(xmin,g.pos[i]);xmax=Math.max(xmax,g.pos[i])
    ymin=Math.min(ymin,g.pos[i+1]);ymax=Math.max(ymax,g.pos[i+1])
  }
  const lado=Math.max(xmax-xmin,ymax-ymin),span=1.09*lado
  if(!(span>0&&Number.isFinite(span)))return null
  const v=project(g,{cx:(xmax+xmin)/2,top:(ymax+ymin+span)/2,span,cols:720,rows:720})
  const m=maps(v)
  const l=new Float32Array(v.z.length)
  for(let i=0;i<l.length;i++)l[i]=.29*v.rgb[i*3]+.58*v.rgb[i*3+1]+.13*v.rgb[i*3+2]
  return {...v,...m,l,lado}
}
// Las máscaras se procesan una por una. El límite es de memoria, no de ojos.
export function componentes(v,corte,modo='oscuro'){
  const {cols:w,z,l,rgb}=v,n=l.length
  const marca=new Uint8Array(n),cola=new Int32Array(n),salida=[]
  for(let j=0;j<n;j++){
    if(!Number.isFinite(z[j]))continue
    if(modo==='neutro')marca[j]=l[j]<95&&Math.max(rgb[3*j],rgb[3*j+1],rgb[3*j+2])-Math.min(rgb[3*j],rgb[3*j+1],rgb[3*j+2])<corte
    else if(modo==='claro')marca[j]=l[j]>corte&&Math.max(rgb[3*j],rgb[3*j+1],rgb[3*j+2])-Math.min(rgb[3*j],rgb[3*j+1],rgb[3*j+2])<68
    else if(modo==='calido')marca[j]=rgb[3*j]-rgb[3*j+1]>corte&&rgb[3*j]>rgb[3*j+2]+14
    else marca[j]=l[j]<corte
  }
  const pasos=[-1,1,-w,w,-w-1,-w+1,w-1,w+1]
  for(let j=0;j<n;j++){
    if(!marca[j])continue
    let x0=w,x1=0,y0=w,y1=0,s=0,sx=0,sy=0,t=0
    cola[t++]=j;marca[j]=0
    for(let i=0;i<t;i++){
      const k=cola[i],x=k%w,y=Math.floor(k/w)
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
      s+=l[k];sx+=x;sy+=y
      for(const d of pasos)if(marca[k+d]){cola[t++]=k+d;marca[k+d]=0}
    }
    const a=x1-x0+1,b=y1-y0+1
    if(t<28||a<6||b<2||a>w*.6||b>w*.56)continue
    const x=(x1+x0)/2,y=(y1+y0)/2,relleno=t/(a*b)
    if(relleno<.095)continue
    const sesgo=Math.hypot((sx/t-x)/a,(sy/t-y)/b)
    salida.push({x,y,a,b,x0,x1,y0,y1,relleno,sesgo,l:s/t,corte})
  }
  return salida
}
// Cada puerta necesita más que un punto oscuro. La puntuación ordena las
// hipótesis que cruzan una puerta; no se interpreta como una probabilidad.
function evaluar(v,c,claros){
  const perfil=perfilIris(v,c,claros)
  if(!perfil)return
  const {forma,evidencia,esclera,iris,radio,especular,dx,dy,media,lateral,contraste,cerrado,blanco,oscuro,doble}=perfil
  const {x,y,a,b}=c
  const globo=media>.048&&Math.min(dx,dy)>.024&&Math.max(dx,dy)<.26&&Math.abs(dx-dy)<.09
  const regular=forma>.5&&oscuro>=.73
  const redondo=a/b>.63&&a/b<1.53
  // La mancha convexa de una nariz carece de iris, esclerótica y reflejo
  // interior. La cavidad oral y las narinas presentan curvatura opuesta.
  if(media<-.055||media>.27||cerrado<.68||Math.max(dx,dy)>.32)return
  const anillo=iris>=.6&&redondo&&radio>=.59&&Math.min(dx,dy)>.003&&Math.abs(dx-dy)<.054&&
    c.l<67&&oscuro>=.7&&cerrado>.91&&forma>.24&&contraste>.52
  const capa=esclera&&oscuro>=.73&&forma>.285&&
    (especular>.004||globo||blanco>.64&&doble>.28&&media>.012)
  const brillo=especular>.002&&contraste>.61&&c.l<69&&
    (globo&&forma>.52||regular&&doble>.56&&oscuro>.88)
  const orbita=dx>.021&&dy<.009&&dx-dy>.03&&oscuro>=.91&&lateral>.275&&forma>.49&&c.l<93
  const cantos=lateral>.79&&c.l<94&&oscuro>=.9&&cerrado>.83&&forma>.2&&Math.abs(dx)<.16&&
    (especular>.001||forma>.46&&doble>.25&&media>.012)
  const reflejosLaterales=especular>.035&&c.l<60&&forma>.54&&media>.02&&oscuro>=.62&&cerrado>.96&&doble>.42
  // En un ojo gráfico el degradado y los brillos ocupan parte del núcleo.
  // Debe haber un contorno ovalado entero y pigmento oscuro entre los brillos.
  const dibujo=!capa&&!anillo&&!cantos&&!orbita&&forma>.58&&oscuro>=.54&&especular>.018&&
    contraste>.82&&cerrado>.92&&c.l<85&&media>-.009&&media<.055&&c.relleno>.59&&
    doble<.38&&iris<.25&&
    v.mask(x,y,.59*a,.59*b)>.97
  if(!capa&&!anillo&&!brillo&&!orbita&&!cantos&&!reflejosLaterales&&!dibujo)return
  const semantic=capa?'sclera':anillo?'iris':dibujo?'drawn':cantos||orbita?'canthi':globo?'globe':'specular'
  const fuerte=!!capa||anillo&&iris>.78||brillo||cantos||reflejosLaterales||dibujo
  const valor=saturar(.25+.16*forma+.1*oscuro+.09*cerrado+.08*contraste+
    .19*Math.max(iris,lateral,blanco)+.07*Number(globo)+.1*saturar(especular*70)+
    .09*Number(!!capa)+.05*Number(orbita)+.06*Number(anillo))
  // La mancha de la pupila puede ser mucho menor que la abertura. Tomar
  // la esclerótica cerrada, el límite del iris o el ancho entre los cantos.
  let ojo={x,y,a,b}
  if(capa)ojo=esclera
  else if(anillo){
    const ancho=Math.max(1.18,Math.min(3,radio*2))
    ojo={x,y,a:a*ancho,b:b*ancho}
  }else if(cantos||orbita)ojo={x,y,a:a*1.95,b:b*1.12}
  const tam=Math.sqrt(ojo.a*ojo.b)
  // Una corona de color puede estar pintada al final de una pluma o en
  // una tela. A escala ocular debe haber volumen local o cuenca alrededor.
  if(semantic==='iris'||semantic==='drawn'){
    const z=v.dep(x,y,1)
    let apoyo=0,relieve=0,curvatura=0
    for(let i=0;i<16;i++){
      const u=.72*ojo.a*Math.cos(i*Math.PI/16),w=.72*ojo.b*Math.sin(i*Math.PI/16)
      if(v.mask(x+u,y+w,1)<.999||v.mask(x-u,y-w,1)<.999)continue
      apoyo++
      const h=(v.dep(x+u,y+w,1)+v.dep(x-u,y-w,1))*.5
      if(Math.abs(h-z)>.115*tam)relieve++
      const nucleo=(v.dep(x+u*.48,y+w*.48,1)+v.dep(x-u*.48,y-w*.48,1))*.5
      if(z-nucleo>.061*tam)curvatura++
    }
    if(apoyo<13&&relieve<9||semantic==='iris'&&relieve<6&&especular<.01&&curvatura<10)return
    evidencia.support=apoyo/16
    evidencia.socket=relieve/16
  }
  return {x:ojo.x,y:ojo.y,a:ojo.a,b:ojo.b,valor,fuerte,tam,pupila:c,
    evidence:{semantic,...evidencia}}
}

export function propuestas(v){
  const oscuros=[28,34,47,58,68,80,93,105,117,130,142,156].flatMap(k=>componentes(v,k))
  const claros=[171,206].flatMap(k=>componentes(v,k,'claro'))
  const candidatas=oscuros.map(c=>evaluar(v,c,claros)).filter(Boolean)
  candidatas.sort((a,b)=>b.valor-a.valor)
  const ojos=[]
  for(const a of candidatas){
    const previo=ojos.find(b=>distancia(a,b)<.51*Math.max(a.tam,b.tam))
    if(previo){
      // Si una zona brillante partió el globo, usar también el contorno
      // más externo que conserva convexidad y centro casi coincidente.
      if(previo.evidence.semantic==='globe'&&a.evidence.semantic==='globe'&&
        distancia(a,previo)<.16*a.tam&&a.tam>previo.tam&&a.tam<1.38*previo.tam&&
        a.evidence.shape>.7)Object.assign(previo,a)
      continue
    }
    ojos.push(a)
  }
  return {oscuros,ojos}
}
