// SPDX-License-Identifier: MIT
// Firma local de una pupila. Las muestras se toman en el albedo sin iluminación.
// La geometría se mide por pares opuestos para cancelar inclinaciones de primer orden.
const sat=x=>Math.min(1,Math.max(x,0))
const mediana=a=>a.sort((x,y)=>x-y)[a.length>>1]??0
const red=x=>Math.round(x*1000)/1000
const muestras=40
const direcciones=Array.from({length:muestras},(_,i)=>[Math.cos(2*Math.PI*i/muestras),Math.sin(2*Math.PI*i/muestras)])
const indice=(v,x,y)=>Math.round(y)*v.cols+Math.round(x)
const croma=(v,k)=>Math.max(v.rgb[3*k],v.rgb[3*k+1],v.rgb[3*k+2])-Math.min(v.rgb[3*k],v.rgb[3*k+1],v.rgb[3*k+2])

function curvatura(v,{x,y,a,b}){
  const escala=Math.sqrt(a*b),r=Math.max(.6,.045*escala),z=v.dep(x,y,r)
  const caidas=[]
  for(let i=0;i<muestras/2;i++){
    const [u,t]=direcciones[i],h=.39*a*u,k=.39*b*t
    caidas.push((z-.5*(v.dep(x+h,y+k,r)+v.dep(x-h,y-k,r)))/escala)
  }
  const dx=caidas[0],dy=caidas[muestras/4],media=mediana(caidas)
  return {dx,dy,media}
}

// Un brillo aislado está contenido en pigmento oscuro. La zona clara de
// una pluma o una raya acostumbra a prolongarse hasta salir del núcleo.
function reflejo(v,{x,y,a,b},base){
  let total=0,claros=0,contenidos=0
  const paso=Math.max(1,Math.floor(Math.min(a,b)/36))
  for(let j=Math.round(y-.4*b);j<=y+.4*b;j+=paso)for(let i=Math.round(x-.4*a);i<=x+.4*a;i+=paso){
    if(((i-x)/a)**2+((j-y)/b)**2>.16)continue
    total++
    const k=j*v.cols+i,l=v.l[k]
    if(l<Math.max(165,base+94)||croma(v,k)>68)continue
    claros++
    let margen=0
    for(let d=0;d<muestras;d+=5){
      const [u,t]=direcciones[d]
      if(v.l[indice(v,i+u*a*.175,j+t*b*.175)]<l-85)margen++
    }
    if(margen>=5)contenidos++
  }
  return claros>.24*total?0:contenidos/Math.max(1,total)
}

// Buscamos el paso oscuro → color → borde en cada meridiano. Se vota
// por dirección de color en un plano oponente, no por una lista de iris.
function corona(v,{x,y,a,b},base){
  let contraste=0,cerrado=0,blanco=0,oscuro=0,doble=0
  const colores=[],limites=[]
  for(const [u,t] of direcciones){
    const k=q=>indice(v,x+u*a*q,y+t*b*q)
    if(v.l[k(.34)]<Math.max(base+40,95))oscuro++
    const alrededor=v.l[k(.58)]
    if(alrededor>base+46)contraste++
    if(alrededor>165&&croma(v,k(.58))<65)blanco++
    let alto=base,fuerte=0,tono,fin
    for(let j=8;j<=29;j++){
      const h=k(j/16)
      if(!Number.isFinite(v.z[h]))break
      const l=v.l[h],c=croma(v,h)
      if(j<=17&&l>base+33&&c>55&&c>fuerte){
        fuerte=c
        const [r,g,b]=[v.rgb[3*h],v.rgb[3*h+1],v.rgb[3*h+2]]
        tono=Math.atan2(1.732*(g-b),2*r-g-b)
      }
      if(j<=16)alto=Math.max(alto,l)
      if(j>=10&&alto>base+55&&l<alto-52&&l<base+75){
        fin=j/16
        break
      }
    }
    if(alto>base+55)cerrado++
    if(fin){
      doble++
      if(tono!==undefined){colores.push(tono);limites.push(fin)}
    }
  }
  const coherentes=colores.reduce((m,p)=>Math.max(m,colores.filter(q=>Math.cos(q-p)>.82).length),0)
  return {contraste:contraste/muestras,cerrado:cerrado/muestras,blanco:blanco/muestras,
    oscuro:oscuro/muestras,doble:doble/muestras,iris:coherentes/muestras,radio:mediana(limites)}
}

// Esclerótica expuesta a los lados. La diferencia con la piel circundante
// importa más que el valor absoluto en escaneos con sombra en la órbita.
function laterales(v,{x,y,a,b},base){
  const lados=[-1,1].map(s=>{
    let mejor=0
    for(let q=9;q<=18;q++){
      let total=0
      for(let j=-2;j<=2;j++){
        const k=indice(v,x+s*a*q/16,y+j*b*.075)
        const fondo=indice(v,x+s*a*q/16,y+b*.9)
        const L=v.l[k],C=croma(v,k)
        total+=sat((L-base-45)/51)*sat((87-C)/45)*sat((L-v.l[fondo]+croma(v,fondo)-C+5)/63)
      }
      mejor=Math.max(mejor,total/5)
    }
    return mejor
  })
  return .72*Math.min(...lados)+.28*Math.max(...lados)
}

export function perfilIris(v,c,claros){
  const {x,y,a,b,relleno,sesgo}=c,tam=Math.sqrt(a*b)
  if(a<8||b<7||a/b<.42||a/b>2.05||relleno<.345||sesgo>.145||tam>.43*v.cols||
     c.l>113||v.mask(x,y,.49*a,.49*b)<.955||!Number.isFinite(v.z[indice(v,x,y)]))return
  const base=c.l
  const {contraste,cerrado,blanco,oscuro,doble,iris,radio}=corona(v,c,base)
  if(oscuro<.54||cerrado<.39)return
  const especular=reflejo(v,c,base)
  const {dx,dy,media}=curvatura(v,c)
  const lateral=laterales(v,c,base)
  const esclera=claros.filter(h=>Math.abs(h.x-x)<h.a*.32&&Math.abs(h.y-y)<h.b*.32&&h.a>1.1*a&&h.b>1.04*b&&
    h.a<4*a&&h.b<3.65*b&&h.a/h.b<2.8&&h.relleno>.18&&h.sesgo<.135)
    .sort((a,b)=>b.a*b.b-a.a*a.b)[0]
  const forma=sat(1-Math.abs(relleno-.755)*1.61-Math.abs(Math.log(a/b))*.54-sesgo*1.7)
  const evidencia={iris,highlight:red(especular),annulus:doble,convexity:red(media),sideWhite:red(lateral),
    sclera:!!esclera,coverage:cerrado,shape:red(forma)}
  return {forma,evidencia,esclera,iris,radio,especular,dx,dy,media,lateral,contraste,cerrado,blanco,oscuro,doble}
}
