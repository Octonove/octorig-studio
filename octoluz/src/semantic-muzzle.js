// SPDX-License-Identifier: MIT
// Vía para bocas abiertas y hocicos. Sólo usa albedo, profundidad
// y escala de la malla en reposo. No recibe puntos ni ventanas de otra vía.
import {project} from './face-view.js'
import {maps} from './face-landmarks.js'

const mediana=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const distancia=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const lados=Array.from({length:10},(_,i)=>[Math.cos(i*Math.PI/10),Math.sin(i*Math.PI/10)])

function proyeccion(g){
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
  for(let i=0;i<g.pos.length;i+=3){
    x0=Math.min(x0,g.pos[i]);x1=Math.max(x1,g.pos[i])
    y0=Math.min(y0,g.pos[i+1]);y1=Math.max(y1,g.pos[i+1])
  }
  const span=1.09*Math.max(x1-x0,y1-y0)
  if(!Number.isFinite(span)||span<=0)return
  const v=project(g,{cx:(x0+x1)/2,top:(y0+y1+span)/2,span,cols:600,rows:600})
  const mucosa=new Uint8Array(v.z.length),luz=new Float32Array(v.z.length).fill(Infinity)
  for(let k=0;k<v.z.length;k++){
    if(!Number.isFinite(v.z[k]))continue
    const r=v.rgb[3*k],g=v.rgb[3*k+1],b=v.rgb[3*k+2]
    luz[k]=.29*r+.58*g+.13*b
    // Excluir en lo posible naranjas y ocres de pelo. La cromaticidad
    // cálida nunca basta para reconocer una boca.
    mucosa[k]=r>68&&r-g>Math.max(46,.31*r)&&r-b>35&&b>g-6
  }
  return {...v,...maps(v),mucosa,luz}
}

function regiones(v,mascara){
  const n=mascara.length,w=v.cols,pila=new Uint32Array(n),lista=[]
  const pasos=[-1,1,-w,w,-w-1,-w+1,w-1,w+1]
  // La proyección deja un margen libre alrededor del modelo.
  for(let i=0;i<n;i++){
    if(!mascara[i])continue
    let x0=w,x1=0,y0=w,y1=0,t=1,sx=0,sy=0
    mascara[i]=0;pila[0]=i
    for(let j=0;j<t;j++){
      const k=pila[j],x=k%w,y=Math.floor(k/w)
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
      sx+=x;sy+=y
      for(const d of pasos)if(mascara[k+d]){mascara[k+d]=0;pila[t++]=k+d}
    }
    const a=x1-x0+1,b=y1-y0+1,x=(x0+x1)/2,y=(y0+y1)/2
    if(a<9||b<4||t<45)continue
    lista.push({x,y,a,b,y0,y1,relleno:t/(a*b),desvio:Math.hypot((sx/t-x)/a,(sy/t-y)/b)})
  }
  return lista
}

// Medir la transición de labio a fondo en once secciones. En una lengua
// extendida se sigue su raíz. La punta queda fuera de la zona de apertura.
function abertura(v,c,mascara,oscura=false){
  const {a,b,x}=c
  if(a<31||a>.61*v.cols||b>a*1.65||c.relleno<.39||c.desvio>.2)return
  if(oscura&&(b>.35*a||c.relleno<.48||c.desvio>.1))return
  const perfiles=[],distanciaRetorno=.13*a
  for(let j=-5;j<=5;j++){
    const u=j/5,X=Math.round(x+.355*a*u)
    let y=c.y0
    while(y<=c.y1&&!mascara[y*v.cols+X])y++
    if(y>c.y1||v.mask(X,y,.024*a,.15*a)<.999)continue
    let fin=y
    while(fin<c.y1&&mascara[(fin+1)*v.cols+X])fin++
    const r=Math.max(1,a*.01),alto=v.dep(X,y-.06*a,r),bajo=v.dep(X,y+.04*a,r)
    const retorno=v.dep(X,y+distanciaRetorno,r)
    perfiles.push({u,y,alto,caida:(alto-bajo)/a,subida:(retorno-bajo)/a,gap:fin+1-y})
  }
  const apoyo=perfiles.filter(p=>p.caida>.063)
  if(apoyo.length<8||![-1,1].every(s=>apoyo.some(p=>s*p.u>=.6)))return
  const borde=mediana(apoyo.map(p=>p.y)),alto=mediana(apoyo.map(p=>p.alto))
  const caida=mediana(apoyo.map(p=>p.caida)),subida=mediana(apoyo.map(p=>p.subida))
  if(caida<.085||subida<-.25*caida||mediana(apoyo.map(p=>Math.abs(p.y-borde)))>.083*a)return
  // Un interior sin cromaticidad de mucosa necesita dos márgenes: el
  // labio inferior recupera relieve. Una sombra en un plano no basta.
  if(oscura&&(subida<.04||apoyo.filter(p=>p.subida>.025).length<7))return
  const lengua=b>.39*a
  if(lengua&&(caida<.25||subida<.016))return
  // La lengua puede tapar el labio inferior. En ese caso el centro no
  // debe rebasar la sección donde hemos verificado el retorno de relieve.
  const visible=mediana(apoyo.map(p=>p.gap))
  const gap=lengua?Math.min(visible,2*distanciaRetorno):visible
  const y=borde+.5*gap
  if(!Number.isFinite(v.point(x,y)[2]))return
  const centros=apoyo.filter(p=>Math.abs(p.u)<=.42)
  if(!centros.length)return
  const curva=mediana(centros.map(p=>p.y))-mediana(apoyo.filter(p=>Math.abs(p.u)>=.6).map(p=>p.y))
  const ancho=lengua?1.19*a:a
  return {x,y,a:ancho,b:Math.max(gap*1.25,ancho*.13),gap,alto,lengua,
    curve:limitar(curva*2,-.18*a,.18*a),kind:lengua?'jaw':'lips',
    confidence:.53+.2*apoyo.length/11+.13*Math.min(1,caida*3),
    evidence:{semantic:lengua?'tongueRoot':'openGroove',sections:apoyo.length,recess:caida,
      returnSlope:subida,estimatedGap:gap<visible,interior:oscura?'shadow':'mucosa'}}
}

// Pares opuestos cancelan el plano tangente local. Un disco pintado no
// aporta la curvatura de una córnea. Bajo pelo oscuro se exige el cambio
// de signo desde la cúpula interior hasta la cuenca que la rodea.
function orbita(v,c,boca){
  const {x,y,a,b}=c,tam=Math.sqrt(a*b),d=boca.a
  const dx=Math.abs(x-boca.x),dy=boca.y-y
  if(dy<.22*d||dy>2.65*d||dx>1.55*d||tam<.083*d||tam>1.15*d||
    a/b<.63||a/b>1.61||c.relleno<.31||c.desvio>.14||v.mask(x,y,.67*a,.67*b)<.995)return
  const r=Math.max(1,tam*.03),z=v.dep(x,y,r),prof=(boca.alto-z)/d
  if(prof<-.25||prof>2.52||!Number.isFinite(v.point(x,y)[2]))return
  const central=v.lum(x,y,.115*tam)
  const medir=q=>{
    const curvaturas=[],luces=[]
    for(const [u,w] of lados){
      const U=u*q*a,W=w*q*b
      const medio=.5*(v.dep(x+U,y+W,r)+v.dep(x-U,y-W,r))
      curvaturas.push((z-medio)/tam)
      luces.push(v.lum(x+U,y+W,r),v.lum(x-U,y-W,r))
    }
    return {h:mediana(curvaturas),l:mediana(luces),
      positivos:curvaturas.filter(f=>f>.012).length,negativos:curvaturas.filter(f=>f<-.009).length}
  }
  const exterior=medir(.67),aro=medir(.33)
  const globo=c.relleno>.56&&c.desvio<.094&&central<93&&exterior.l-central>47&&
    aro.positivos>=8&&aro.h>.037&&aro.h<.24
  let cuenca=false,nucleo
  if(!globo&&boca.lengua&&prof>.36&&tam>.24*d&&dx>.24*d&&central<95&&exterior.l-central>18){
    nucleo=medir(.14)
    cuenca=nucleo.positivos>=4&&nucleo.h>.005&&aro.negativos>=6&&
      aro.h<-.012&&aro.h>-.18&&central>medir(.21).l+3
  }
  if(!globo&&!cuenca)return
  // El diámetro de una mancha de pelo sobreestima la abertura palpebral.
  const ancho=globo?a:a*.44,alto=globo?b:b*.31
  return {x,y,a:ancho,b:alto,tam,confidence:globo ? .69+.14*aro.positivos/10 : .58+.13*aro.negativos/10,
    evidence:{semantic:globo?'darkGlobe':'furSocket',convexity:globo?aro.h:nucleo.h,
      socket:aro.h,contrast:exterior.l-central,projection:prof}}
}

export function hocico(g){
  const v=proyeccion(g)
  if(!v)return null
  let bocas=regiones(v,v.mucosa.slice()).map(c=>abertura(v,c,v.mucosa)).filter(Boolean)
  if(!bocas.length){
    const sombras=Uint8Array.from(v.luz,t=>t<54)
    bocas=regiones(v,sombras.slice()).map(c=>abertura(v,c,sombras,true)).filter(Boolean)
  }
  if(!bocas.length)return null
  const manchas=[42,55,67,86].flatMap(k=>regiones(v,Uint8Array.from(v.luz,t=>t<k)))
  const ojos=[],orales=[]
  for(const boca of bocas){
    const candidatas=manchas.map(c=>orbita(v,c,boca)).filter(Boolean)
    if(!candidatas.length)continue
    orales.push(boca)
    for(const o of candidatas.sort((a,b)=>b.confidence-a.confidence||b.tam-a.tam)){
      if(!ojos.some(p=>distancia(p,o)<.56*Math.max(p.tam,o.tam)))ojos.push(o)
    }
  }
  if(!ojos.length)return null
  function situar(o){
    const salida={center:v.point(o.x,o.y),width:o.a/v.px,height:o.b/v.px,
      confidence:o.confidence,evidence:o.evidence}
    if(o.kind)Object.assign(salida,{kind:o.kind,curve:o.curve/v.px,gap:o.gap/v.px})
    return salida
  }
  const ordenar=(a,b)=>a.x-b.x||a.y-b.y
  const eyes=ojos.sort(ordenar).map(situar),mouths=orales.sort(ordenar).map(situar)
  return {eyes,mouths,confidence:Math.min(...[...eyes,...mouths].map(o=>o.confidence)),issues:[]}
}
