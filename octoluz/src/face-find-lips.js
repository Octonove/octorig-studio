// SPDX-License-Identifier: MIT
// En las caras con vello el contorno más oscuro suele ser el bigote. Busca
// primero el extremo inferior de ambas mitades. Después exige una línea
// central con piel alrededor, aunque los extremos estén en la sombra.
import {maps} from './face-landmarks.js'
const serie=(a,b,s=1)=>Array.from({length:Math.max(0,Math.floor((b-a)/s)+1)},(_,i)=>a+s*i)
const limitar=(v,a,b)=>Math.max(a,Math.min(v,b))
const media=a=>a.reduce((s,v)=>s+v,0)/a.length
const pico=a=>Math.max(...a)

function ojoDibujado(view,eye){
  const rgb=view.rgb
  const oscuro=(d,y)=>{
    const i=3*(Math.round(y)*view.cols+400+Math.round(d))
    return (rgb[i]+2*rgb[i+1]+rgb[i+2])*.25<73
  }
  // Caída común al pie de las dos pupilas. Permite conservar miradas
  // pintadas con pestañas contiguas al iris y sin esclerótica blanca.
  let mejor
  for(let y=163;y<=226;y+=2){
    let fila=[]
    for(let d=39;d<=280;d+=2){
      const presente=oscuro(d,y-8)&&oscuro(-d,y-8)&&!oscuro(d,y+8)&&!oscuro(-d,y+8)
      if(presente)fila.push(d)
      if(fila.length&&(d-fila.at(-1)>6||d>=278)){
        const w=fila.at(-1)-fila[0],x=media(fila),score=w/(1+.002*Math.abs(y-190))
        if(x>65&&w>29&&w<1.6*x&&(!mejor||score>mejor.score))mejor={x,y,w,score}
        fila=[]
      }
    }
  }
  if(!mejor){
    // Una esclerótica cálida puede quedar por encima del umbral de
    // saturación inicial. Exigir tanto el arco claro como la pupila.
    const blancos=[]
    for(let d=38;d<182;d+=2)for(let y=113;y<202;y+=2){
      const claro=x=>{
        const i=3*(y*view.cols+400+x)
        return rgb[i]>186&&rgb[i+1]>174&&rgb[i+2]>146
      }
      if(claro(d)&&claro(-d))blancos.push(d)
    }
    const pupila=serie(85,170).filter(y=>oscuro(eye.x,y)&&oscuro(-eye.x,y))
    if(blancos.length>89&&pupila.length>9){
      const w=Math.max(eye.w,Math.min(eye.w*1.08,Math.max(...blancos)-Math.min(...blancos)))
      return {...eye,x:.8*eye.x+.2*media(blancos),y:media(pupila)+23,w:w*1.1,h:w*.62,eyes:'preserve'}
    }
    return eye
  }
  const {x,y,w}=mejor
  const h=limitar(w*.64,52,94)
  return {x,y:y-h*.5,w:limitar(w*1.14,98,165),h,eyes:'preserve'}
}

function valle(lum,x,y,d){
  const color=lum(x,y,3,1)
  const superior=pico(serie(4,d,2).map(i=>lum(x,y-i,3,2)))
  const inferior=pico(serie(4,d,2).map(i=>lum(x,y+i,3,2)))
  return {fuerza:Math.min(superior,inferior)-color,superior,inferior,color}
}
function localizar(lum,min,max){
  let mejor
  for(let y=min;y<=max;y++){
    const c=valle(lum,400,y,15)
    if(c.fuerza<7||c.color<56||Math.min(c.superior,c.inferior)<115)continue
    for(let k=-.65;k<=.55;k+=.2){
      const t=serie(-32,32,8).map(dx=>valle(lum,400+dx,y-k*dx**2/200,15).fuerza)
      // No exigir continuidad hasta la comisura. Al bajar el bigote el
      // surco puede reducirse a unos pocos centímetros en la zona central.
      const score=.57*c.fuerza+.43*media(t)
      if(!mejor||score>mejor.score)mejor={score,y,k}
    }
  }
  if(!mejor)return
  const {y,k,score}=mejor
  function borde(lado){
    let last=0,alt=0
    for(let d=5;d<=138&&d-last<19;d+=4){
      const x=400+lado*d
      let f=0,h=0
      for(let j=-5;j<=5;j++){
        const dy=Math.round(alt+j)
        if(Math.abs(dy)>4+.004*d*d)continue
        const local=valle(lum,x,y+dy,13)
        const contraste=local.fuerza*.65+(local.inferior-local.color)*.35
        const val=contraste-.15*Math.abs(j)-Math.max(0,80-local.color)
        if(val>f){f=val;h=dy}
      }
      if(f>Math.max(8,score*.35)){
        last=d;alt=h
      }
    }
    return {last,alt}
  }
  const izq=borde(-1),der=borde(1)
  const radius=limitar((izq.last+der.last)/2+4,55,126)
  const curve=limitar(-(izq.alt+der.alt)*.5,-radius*.21,radius*.21)
  return {y,radius,curve,bend:curve*200/radius**2,score:score/65,ends:[izq.last,der.last]}
}
export function labiosCubiertos(view,eye,seam,nose,gap,base){
  if(gap<=76)return
  const {lum,mask}=maps(view)
  const banda=serie(Math.round(nose+6),Math.min(nose+102,base-10)).filter(y=>
    [-74,-62,-50,-38,38,50,62,74].filter(x=>lum(400+x,y,2)<112).length>=7)
  const bigote=banda.length>14
  const bajo=seam.y>base-5
  const pielClara=lum(400,142,15)>190&&eye.h>136
  if(!bigote&&!bajo&&!pielClara)return
  let e=eye.eyes==='procedural'||pielClara?ojoDibujado(view,eye):eye
  if(pielClara&&seam.score>.45&&seam.y<base-12&&seam.radius>49){
    // La sombra del maquillaje oculta parte del blanco. Incluir el
    // ángulo lateral superior, desde la pupila hasta la pestaña.
    if(e.eyes==='preserve'&&e.w<eye.w*.72){
      e={...e,x:e.x+e.w*.12,y:e.y-e.h*.27,w:e.w*1.6,h:e.h*1.62}
    }
    return {e,s:seam,mode:'closed',evidence:'labio pigmentado'}
  }
  if(!bigote&&!bajo)return
  const min=bigote?banda.at(-1)-4:Math.round(e.y+e.h*.75)
  const max=bigote?Math.min(min+75,base-12):Math.round(base-22)
  const s=localizar(lum,min,max)
  if(!s||s.score<.14||s.y-e.y<e.h*.86||mask(400,s.y,s.radius,6)<.99)return
  return {e,s,mode:bigote?'beard':'closed',evidence:bigote?'surco bajo el bigote':'surco sobre la barbilla'}
}
