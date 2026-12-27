// SPDX-License-Identifier: MIT
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {geometry,project} from './face-view.js'
const sat=(x,a,b)=>Math.max(a,Math.min(x,b))
function ventana(v){
 const pixel=(x,y)=>sat(Math.round(y),0,v.rows-1)*v.cols+sat(Math.round(x),0,v.cols-1)
 const luz=(x,y)=>{
   const i=pixel(x,y),j=3*i
   return Number.isFinite(v.z[i])?(.26*v.rgb[j]+.61*v.rgb[j+1]+.13*v.rgb[j+2]):NaN
 }
 const punto=(x,y)=>v.point(x,y)
 function rasgo(x,y,w,h,tipo,score){
    const center=punto(x,y)
    if(!center.every(Number.isFinite))return null
    const base={center,width:w/v.px,height:h/v.px,confidence:score,evidence:{semantic:tipo}}
    return tipo==='surco'?{...base,curve:0,kind:'lips',gap:0}:base
 }
 return {luz,punto,rasgo}
}
export function humano(bytes,h){
 const g=geometry(bytes)
 if(!g.map)return null
 const v=project(g,{cx:0,top:h*1.04,span:h*.344,rows:512,cols:512})
 const red=spawnSync(process.env.OCTOLUZ_PYTHON||'python',['-B',fileURLToPath(new URL('../extras/puntos.py',import.meta.url))],{
   input:v.rgb,windowsHide:true,timeout:10000,maxBuffer:16384})
 if(red.status!==0)return {error:'YuNet no disponible, comprueba Python y OpenCV'}
 const {luz,rasgo}=ventana(v)
 const fila=JSON.parse(red.stdout).filter(a=>a[14]>.746&&Math.abs((a[4]+a[6])*.5-256)<122&&a[3]>80&&a[5]<366)[0]
 if(!fila)return null
 const [x1,y1,x2,y2,,,u1,v1,u2,v2,conf]=fila.slice(4)
 const ancho=Math.abs(x1-x2)
 if(ancho<26||ancho>180||Math.abs(y1-y2)>.35*ancho||v1<y1||v2<y2)return null
 const ojos=[[x1,y1],[x2,y2]].map(([x,y])=>{
    let suma=0,dx=0,dy=0
    const r=Math.ceil(ancho*.128)
    for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
      const l=luz(x+i,y+j)
      if(!Number.isFinite(l))continue
      const w=Math.exp(-.044*l-(i*i+j*j)/(r*r))
      suma+=w;dx+=i*w;dy+=j*w
    }
    const ojo=rasgo(x+dx/(suma||1),y+dy/(suma||1),.47*ancho,.185*ancho,'iris',conf)
    // La medida abarca el ojo visible, de comisura a comisura.
    if(ojo)ojo.evidence.completo=true
    return ojo
 })
 const x=(u1+u2)*.5,y=(v1+v2)*.5,w=sat(u2-u1,.53*ancho,1.08*ancho)
 let mejor=-Infinity,Y=y
 const rojo=(x,y)=>{
    const i=3*(Math.round(x)+512*Math.round(y))
    return v.rgb[i]-v.rgb[i+1]
 }
 for(let j=-.14*ancho;j<.21*ancho;j++){
    let valor=0
    for(let i=-.31*w;i<=.31*w;i+=2){
      const l=luz(x+i,y+j),s=luz(x+i,y+j+.056*ancho),t=luz(x+i,y+j-.049*ancho)
      if(Number.isFinite(l+s+t))valor+=((s+t)/2-l-.52*Math.abs(j)+
         .68*rojo(x+i,y+j)+.52*Math.min(rojo(x+i,y+j+.052*ancho),rojo(x+i,y+j-.049*ancho)))
    }
    if(valor>mejor){mejor=valor;Y=y+j}
 }
 const boca=rasgo(x,Y,w,.22*w,'surco',conf)
 if(!boca||ojos.some(o=>!o))return null
 return {eyes:ojos,mouths:[boca],method:'variable',confidence:conf,issues:[],audit:{seleccion:'YuNet y profundidad',conf}}
}
// En una cabeza de cuadrúpedo se examinan por separado la región de cada órbita
// y el arco inferior del volumen frontal. Las dos son hipótesis con contraste medido.
export function morro(bytes,b,h){
 const {min,max,centro}=b,span=Math.max(2.2*max[0],h-min[1]+.08*h)
 const v=project(geometry(bytes),{cx:centro[0],top:h*1.025,span,rows:448,cols:448})
 const {luz,rasgo}=ventana(v)
 const profundidad=(x,y)=>v.z[Math.round(x)+448*Math.round(y)]
 const py=y=>(v.top-y)*v.px
 const abajo=Math.min(436,py(min[1])),arriba=Math.max(6,py(max[1]))
 const ancho=Math.min(210,max[0]*v.px)
 const frente=max[2]-min[2]
 const ojos=[]
 for(const s of [-1,1]){
   let score=-Infinity,X,Y,R
   for(let y=arriba+.153*(abajo-arriba);y<abajo-.29*(abajo-arriba);y+=2){
     let borde=0
     for(let q=1;q<=ancho*1.18&&q<221;q++)if(profundidad(224+q*s,y)>=min[2]-.07*h)borde=q
     if(borde<12)continue
     for(let q=.236*borde;q<.965*borde;q+=1.5){
        const x=224+q*s,z=profundidad(x,y)
        if(z<min[2]-.045*h||z>max[2]-.052*frente)continue
        for(const k of [.088,.156,.246]){
          const r=k*borde,centro=luz(x,y)
          let suma=0,n=0,negro=0,m=0
          for(let j=0;j<12;j++){
            const t=j*Math.PI/6,dx=r*Math.cos(t),dy=r*Math.sin(t)
            const a=luz(x+dx,y+dy),u=luz(x+.34*dx,y+.34*dy)
            if(Number.isFinite(a)){suma+=a;n++}
            if(Number.isFinite(u)){negro+=u;m++}
          }
          if(n<7||m<10)continue
          const contraste=suma/n-negro/m
          const valor=contraste-.28*centro-45*Math.abs((y-arriba)/(abajo-arriba)-.51)-12*Math.abs(q/borde-.59)
          if(valor>score){score=valor;X=x;Y=y;R=r}
        }
     }
   }
   if(score>3){
     const ojo=rasgo(X,Y,1.93*R,1.55*R,'contraste lateral',sat(score/100,.35,.87))
     if(ojo)ojos.push(ojo)
   }
 }
 const ceja=ojos.length?Math.max(...ojos.map(o=>py(o.center[1]))):arriba+.45*(abajo-arriba)
 let mejor=-Infinity,Y,W
 for(let y=ceja+.16*(abajo-arriba);y<=abajo;y+=1){
    const z=profundidad(224,y)
    if(z<min[2]+.32*frente)continue
    let iz=0,de=0
    for(let s of [-1,1])for(let q=1;q<ancho*.8;q++){
       if(profundidad(224+s*q,y)<z-.25*frente)break
       if(s<0)iz=q;else de=q
    }
    const w=2*Math.min(iz,de)
    if(w<10)continue
    const r=Math.max(2,w*.056)
    let suma=0,n=0
    for(let x=-.38*w;x<.38*w;x+=2){
       const a=luz(224+x,y-r),b=luz(224+x,y+r),m=luz(224+x,y)
       if(!Number.isFinite(a+b+m))continue
       suma+=(a+b)*.5-m;n++
    }
    if(n<4)continue
    const valor=suma/n-48*Math.abs((y-arriba)/(abajo-arriba)-.83)
    if(valor>mejor){mejor=valor;Y=y;W=w}
 }
 const boca=Number.isFinite(Y)&&rasgo(224,Y,W*.85,W*.15,'surco',sat(mejor/100,.22,.85))
 if(!boca||!ojos.length)return null
 return {eyes:ojos,mouths:[boca],confidence:boca.confidence,method:'variable',
   issues:['Estimación de hocico por contraste y profundidad. Revisar sobre la malla.'],audit:{seleccion:'volumen frontal',contraste:mejor}}
}
