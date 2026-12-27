// SPDX-License-Identifier: MIT
// Contraste bilateral del iris en el albedo frontal. La superficie del escaneo
// puede tener más relieve en la bolsa inferior que en la córnea fotografiada.
import {project} from './face-view.js'

const iris=[],flancos=[[],[]]
for(let y=-12;y<=12;y+=2)for(let x=-24;x<=24;x+=2){
  if(x*x+y*y<=169)iris.push([x,y])
  else if(Math.abs(x)>=14&&Math.abs(y)<=6)flancos[Number(x>0)].push([x,y])
}
// Vista local de dos anchos de ojo. El centro propuesto está en (80,80).
// Buscar un disco oscuro entre dos zonas más claras que él y menos
// saturadas que la piel: la esclerótica. Las cejas y las pestañas no la tienen.
export function centroPigmentado({rgb,z,point},o){
  const completo=o.evidence?.completo,alcance=completo?26:52
  const media=(x,y,zona)=>{
    let luz=0,color=0
    for(const [i,j] of zona){
      const k=(y+j)*160+x+i,r=rgb[3*k],g=rgb[3*k+1],b=rgb[3*k+2]
      if(!Number.isFinite(z[k]))return [NaN,NaN]
      luz+=.26*r+.61*g+.13*b;color+=Math.max(r,g,b)-Math.min(r,g,b)
    }
    return [luz/zona.length,color/zona.length]
  }
  let mejor=null
  for(let y=80-alcance;y<=80+alcance;y++)for(let x=55;x<=105;x++){
    const [centro]=media(x,y,iris)
    const [izq,der]=flancos.map(q=>{const [l,c]=media(x,y,q);return l-centro-.9*Math.max(0,c-34)})
    const valor=.7*Math.min(izq,der)+.15*(izq+der)-.22*Math.hypot(.9*(x-80),y-80)
    if(valor>(mejor?.valor??(completo?14:25)))mejor={valor,x,y}
  }
  if(!mejor)return null
  const {x,y,valor}=mejor,center=point(x,y)
  if(!center.every(Number.isFinite)||Math.abs(center[2]-o.center[2])>.44*o.width)return null
  return {center,valor,dy:(80-y)/80,dx:(x-80)/80}
}

export function centrarIris(datos,indices,mapa,eyes){
  if(!mapa||!datos.TEXCOORD_0||eyes.length!==2||
    eyes.some(o=>o.covered||o.evidence?.semantic!=='iris'||o.evidence?.centrado))return false
  const geo={pos:datos.POSITION.a,uv:datos.TEXCOORD_0.a,map:mapa,tri:indices}
  const vistas=eyes.map(({center:[cx,y],width:w})=>project(geo,{cx,top:y+w,span:2*w,cols:160,rows:160}))
  const par=vistas.map((v,i)=>centroPigmentado(v,eyes[i]))
  if(eyes.every(o=>o.evidence.completo)){
    // La detección de una cara humana desvía los dos ojos en la misma
    // dirección. Si uno no se distingue o discrepa, sigue la altura del otro.
    const mejor=par.filter(Boolean).sort((a,b)=>b.valor-a.valor)[0]
    if(!mejor)return false
    for(const [i,p] of par.entries())if(!p||Math.abs(p.dy-mejor.dy)>.18){
      const center=vistas[i].point(80,80-80*mejor.dy)
      if(!center.every(Number.isFinite))return false
      par[i]={center,valor:0,dy:mejor.dy,dx:0}
    }
  // Corregir sólo errores verticales claros y coherentes. Evitar que una
  // mancha unilateral o un párpado semicerrado desplacen el resto de la cara.
  }else if(par.includes(null)||Math.abs(par[0].dy-par[1].dy)>.18||
     Math.min(...par.map(p=>Math.abs(p.dy)))<.17||par[0].dy*par[1].dy<=0)return false
  for(const [i,p] of par.entries()){
    const o=eyes[i],previo=o.center
    for(const k of ['upper','lower'])if(Array.isArray(o[k]))o[k]=o[k].map(y=>y+p.center[1]-previo[1])
    o.center=p.center
    o.evidence={...o.evidence,centrado:{metodo:'contraste bilateral',previo,valor:p.valor,dx:p.dx,dy:p.dy}}
  }
  return true
}
