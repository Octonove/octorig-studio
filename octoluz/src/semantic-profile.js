// SPDX-License-Identifier: MIT
// Hipótesis de hocico alargado. Sólo se evalúa cuando hay dos observaciones
// laterales independientes a ambos lados de la prominencia. Nunca se genera
// un ojo por reflexión ni se usa la especie, un nombre o una etiqueta.
import {frontal,componentes} from './organ-components.js'

const mediana=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const cortes=[25,36,48,62,83,104]
const meridianos=Array.from({length:10},(_,i)=>[Math.cos(i*Math.PI/10),Math.sin(i*Math.PI/10)])

function manchas(v){
  return cortes.flatMap(t=>componentes(v,t)).filter(p=>p.a>=10&&p.b>=9&&p.a<.15*v.cols&&
    p.b<.15*v.rows&&p.a/p.b>.56&&p.a/p.b<1.6&&p.relleno>.46&&p.sesgo<.134&&p.l<89)
}

// La convexidad de la córnea se comprueba por pares opuestos para descontar
// la pendiente de la mejilla. No basta con encontrar una mancha oscura.
function cupula(v,p){
  const {x,y,a,b}=p,tam=Math.sqrt(a*b)
  if(v.mask(x,y,.53*a,.53*b)<.994)return
  const z=v.dep(x,y,1)
  const altura=q=>meridianos.map(([i,j])=>{
    const u=q*i*a,w=q*j*b
    return (z-.5*(v.dep(x+u,y+w,1)+v.dep(x-u,y-w,1)))/tam
  })
  const arco=altura(.35),exterior=altura(.55)
  const curva=mediana(arco),borde=mediana(exterior)
  // En un globo casi hemisférico el salto hasta la piel puede acercarse
  // a medio diámetro. Sólo admitirlo si el núcleo tiene curvatura de esfera.
  const hemisferio=curva>.102&&curva<.176&&arco.every(h=>h>.063)
  if(curva<.017||curva>.19||borde<.038||borde>(hemisferio ? .58 : .36)||
    arco.filter(n=>n>.003).length<6||exterior.filter(n=>n>0).length<8)return
  const luz=meridianos.flatMap(([i,j])=>[-1,1].map(s=>v.lum(x+s*.68*i*a,y+s*.68*j*b,1)))
  const contraste=mediana(luz)-v.lum(x,y,.13*tam)
  if(contraste<13)return
  return {curva,borde,contraste}
}

// Cada perfil se genera sobre la malla, no remuestreando el frontal.
// Triangular con el frontal elimina manchas de orejas y cara posterior.
function observar(g,f,frente,yaw){
  const s=Math.sin(yaw*Math.PI/180),c=Math.cos(yaw*Math.PI/180),pos=new Float64Array(g.pos.length)
  for(let i=0;i<pos.length;i+=3){
    const x=g.pos[i],z=g.pos[i+2]
    pos[i]=c*x-s*z;pos[i+1]=g.pos[i+1];pos[i+2]=s*x+c*z
  }
  const v=frontal({...g,pos}),candidatos=[]
  if(!v)return candidatos
  for(const p of manchas(v)){
    const [u,h,w]=v.point(p.x,p.y)
    const center=[c*u+s*w,h,c*w-s*u]
    if(!center.every(Number.isFinite))continue
    const x=(center[0]-f.cx)*f.px+f.cols*.5,y=(f.top-h)*f.px,z=center[2]*f.px
    const a=p.a*f.px/v.px,b=p.b*f.px/v.px,tam=Math.sqrt(a*b)
    if((x-f.cols*.5)*Math.sign(s)<tam||Math.abs(f.dep(x,y,1)-z)>.16*tam)continue
    const apoyo=frente.filter(t=>Math.hypot(t.x-x,t.y-y)<.43*tam&&
      t.b>.45*b&&t.b<1.7*b&&t.a>.33*a&&t.a<1.7*a&&Math.abs(t.l-p.l)<23)
    if(!apoyo.length)continue
    const forma=cupula(v,p)
    if(!forma)continue
    const confianza=.51+.105*Math.min(1,forma.curva/.065)+.10*Math.min(1,forma.contraste/66)+
      .1*Math.min(1,apoyo.length/3)+.09*(1-Math.abs(1-p.a/p.b))
    const ojo={center,width:a/f.px,height:b/f.px,confidence:confianza,
      evidence:{semantic:'profileGlobe',lateral:true,yaw,convexity:forma.curva,outer:forma.borde,
        contrast:forma.contraste,frontSupport:apoyo.length}}
    candidatos.push({x,y,z,tam,ojo})
  }
  const salida=[]
  for(const p of candidatos.sort((a,b)=>b.ojo.confidence-a.ojo.confidence)){
    if(!salida.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.64*Math.max(p.tam,q.tam)))salida.push(p)
  }
  return salida
}

// Separar surco y silueta. Se exige una caída de luminancia recuperada
// dentro del mismo tejido en ambos lados del centro. Una discontinuidad de
// profundidad, por sí sola, sólo permite delimitar el extremo del hocico.
function linea(v,x,y,d){
  const radio=Math.max(1,.004*d),salto=.032*d,lista=[]
  for(let i=-6;i<=6;i++){
    const X=x+d*i*.029
    let mejor
    for(let j=Math.round(y-.18*d);j<y-.016*d;j++){
      if(v.mask(X,j,radio,salto+radio)<.998)continue
      const A=v.dep(X,j-salto,radio),B=v.dep(X,j+salto,radio),Z=v.dep(X,j,radio)
      if(Math.max(Math.abs(A-Z),Math.abs(B-Z))>.109*d)continue
      const a=v.lum(X,j-salto,radio),b=v.lum(X,j+salto,radio),l=v.lum(X,j,radio)
      const contraste=(Math.min(a,b)-l)/(24+l)
      if(contraste>.098&&(!mejor||contraste>mejor.contraste))mejor={i,y:j,contraste}
    }
    if(mejor)lista.push(mejor)
  }
  if(lista.length<7)return
  const Y=mediana(lista.map(p=>p.y)),banda=lista.filter(p=>Math.abs(p.y-Y)<.026*d)
  if(banda.length<7||![-1,1].every(s=>banda.some(p=>s*p.i>=3)))return
  const centro=banda.filter(p=>Math.abs(p.i)<=2),extremos=banda.filter(p=>Math.abs(p.i)>2)
  if(centro.length<3)return
  const medio=mediana(centro.map(p=>p.y))
  return {y:medio,curve:medio-mediana(extremos.map(p=>p.y)),
    contraste:mediana(banda.map(p=>p.contraste)),apoyo:banda.length,
    ancho:d*.029*(banda.at(-1).i-banda[0].i+1)}
}

function mandibula(v,a,b){
  const d=b.x-a.x,x=(a.x+b.x)*.5,y=(a.y+b.y)*.5,z=(a.z+b.z)*.5
  if(d<.14*v.cols||Math.abs(a.y-b.y)>.15*d||Math.abs(a.z-b.z)>.22*d||
     Math.abs(x-v.cols/2)>.28*d||Math.min(a.tam,b.tam)<.044*d||
     Math.max(a.tam,b.tam)>.31*d||Math.max(a.tam,b.tam)>1.9*Math.min(a.tam,b.tam))return
  const r=Math.max(1,.008*d)
  let punta=-Infinity,altura
  for(let j=Math.ceil(y+.08*d);j<Math.min(y+1.24*d,v.rows-r);j++){
    if(v.mask(x,j,.21*d,r)<.998)continue
    const Z=v.dep(x,j,r)
    if(Z>punta){punta=Z;altura=j}
  }
  const avance=(punta-z)/d
  if(!(avance>.43&&avance<1.67))return
  const flancos=[-1,1].map(s=>v.dep(x+s*.2*d,altura,r))
  if(Math.min(...flancos)<punta-.168*d||Math.max(...flancos)>punta+.058*d)return
  // Un pico fino o la arista de una visera también pueden sobresalir.
  // Exigir volumen por encima y por debajo del punto más avanzado.
  const sagital=[-1,1].map(s=>v.dep(x,altura+s*.1*d,r))
  if(Math.min(...sagital)<punta-.115*d)return
  const limites=[]
  for(let i=-4;i<=4;i++){
    const X=x+d*i*.032
    for(let j=altura+1;j<Math.min(v.rows-r,altura+.91*d);j++){
      const arriba=v.dep(X,j-r,r),abajo=v.dep(X,j+r,r)
      if(v.mask(X,j,r,r)<.99||arriba-abajo>.11*d||abajo<z+.086*d){
        if(j-altura>.12*d)limites.push(j)
        break
      }
    }
  }
  if(limites.length<7)return
  const base=mediana(limites)
  if(base-y<.32*d||mediana(limites.map(h=>Math.abs(h-base)))>.062*d)return
  const surco=linea(v,x,base,d),Y=surco?.y??(base-.027*d)
  const center=v.point(x,Y)
  if(!center.every(Number.isFinite)||center[2]*v.px<z+.08*d)return
  let ancho=0
  for(let i=1;i<=26;i++){
    const u=i*.016*d
    if([-1,1].some(s=>v.mask(x+s*u,Y,r)<.99||Math.abs(v.dep(x+s*u,Y,r)-center[2]*v.px)>.146*d))break
    ancho=2*u
  }
  if(ancho<.16*d)return
  const width=(surco?Math.min(ancho,1.08*surco.ancho):.76*ancho)/v.px
  return {center,width,height:.19*width,curve:(surco?.curve??0)/v.px,gap:0,kind:'jaw',
    confidence:surco ? .72 : .5,
    evidence:{semantic:surco?'profileGroove':'profileMuzzle',estimated:!surco,projection:avance,
      contrast:surco?.contraste??0,sections:surco?.apoyo??0,boundary:limites.length}}
}

export function perfilAnimal(g){
  const v=frontal(g)
  if(!v)return null
  const frente=manchas(v)
  if(!frente.some(p=>p.x<v.cols/2)||!frente.some(p=>p.x>v.cols/2))return null
  const izq=observar(g,v,frente,-54),der=observar(g,v,frente,54)
  const propuestas=[]
  for(const a of izq)for(const b of der){
    const boca=mandibula(v,a,b)
    if(!boca)continue
    const eyes=[a.ojo,b.ojo],confidence=Math.min(boca.confidence,...eyes.map(o=>o.confidence))
    const issues=boca.evidence.estimated?['Posición oral estimada en el límite del hocico. No se distingue un surco.']:[]
    propuestas.push({eyes,mouths:[boca],confidence,issues})
  }
  propuestas.sort((a,b)=>b.confidence-a.confidence)
  if(propuestas.length>1&&propuestas[0].confidence-propuestas[1].confidence<.09)return null
  return propuestas[0]??null
}
