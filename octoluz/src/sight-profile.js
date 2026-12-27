// SPDX-License-Identifier: MIT
// Prueba de relieve desde los perfiles completos. No usa componentes,
// materiales, semántica ni el centro estimado por el detector principal.
import {girar} from './sight-depth.js'
const mediana=a=>a.sort((a,b)=>a-b)[a.length>>1]
export function casquetes(v,span){
  const n=v.cols,w=v.rows
  const picos=[]
  for(let y=4;y<w-4;y++)for(let x=4;x<n-4;x++){
    const i=y*n+x,z=v.z[i]
    if(!Number.isFinite(z)||v.rgb[3*i]+v.rgb[3*i+1]+v.rgb[3*i+2]>435)continue
    if([1,-1,n,-n].some(d=>v.z[i+d]>z+1e-6)||v.z[i-1]===z&&v.z[i-n]===z)continue
    let best
    for(let radio=Math.max(4,Math.round(.019*span*v.px));radio<=Math.min(.135*span*v.px,65,x-1,y-1,n-1-x,w-1-y);radio+=2){
      const muestra=[],curvas=[]
      for(let j=0;j<20;j++){
        const a=j*Math.PI/10,dx=Math.cos(a)*radio,dy=Math.sin(a)*radio
        const tomar=k=>(z-v.z[i+n*Math.round(k*dy)+Math.round(k*dx)])*v.px/radio
        const d=tomar(1),medio=tomar(.5)
        if(!Number.isFinite(d+medio))continue
        muestra.push(d);curvas.push(medio)
      }
      if(muestra.length<18)continue
      const prof=mediana(muestra),q=mediana(curvas)
      if(prof<.23||prof>.91||q<.045||q>.31||muestra[3]<.12||muestra[16]>1.45)continue
      const error=(muestra[16]-muestra[3])/(prof+.01)
      const nota=1-.33*Math.min(2,error)-Math.abs(.46-prof)-Math.abs(q-.13)
      if(nota>.47&&(!best||best.nota<nota))best={x,y,nota,radio,prof}
    }
    if(best)picos.push(best)
    if(picos.length>500)break
  }
  const lista=[]
  for(const p of picos.sort((a,b)=>b.nota-a.nota)){
    if(lista.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<Math.max(q.radio,p.radio)))continue
    lista.push(p)
    if(lista.length===12)break
  }
  return lista
}
export function perfil(g,frontal,span,cx){
  const ojos=[],bocas=[]
  for(const yaw of [-87,87]){
    const {vista:v,inversa}=girar(g,yaw)
    for(const p of casquetes(v,span)){
      const center=inversa(v.point(p.x,p.y)),width=2*p.radio/v.px
      if((center[0]-cx)*Math.sign(yaw)<.13*span)continue
      const u=Math.round((center[0]-cx)*frontal.px+frontal.cols/2),j=Math.round((frontal.top-center[1])*frontal.px)
      const z=frontal.z[j*frontal.cols+u]
      if(!Number.isFinite(z)||z-center[2]>1.55*width)continue
      // Radio de la esfera que subtiende la cuerda y la sagita medidas.
      // Para el contraste se usa su centro, no el polo del casquete.
      const radio=width*(1+p.prof*p.prof)/(4*p.prof)
      const eje=yaw*Math.PI/180
      const centro=[center[0]-Math.sin(eje)*radio,center[1],center[2]-Math.cos(eje)*radio]
      ojos.push({center:centro,pole:center,width:2*radio,height:2*radio,yaw,kind:'eye',confidence:.48+.3*p.nota,source:'perfil',votes:20,scales:0})
    }
  }
  // Vista frontal, aislar superficies adelantadas respecto al plano de los
  // casquetes. Un pico sólido sin sutura es siempre una inferencia parcial.
  for(const a of ojos)for(const b of ojos){
    const d=b.center[0]-a.center[0]
    if(a.yaw>=0||b.yaw<=0||Math.abs(a.center[1]-b.center[1])>.13*d||Math.abs(a.center[2]-b.center[2])>.18*d||
      a.width/b.width<.56||a.width/b.width>1.8)continue
    const plano=Math.max(a.center[2],b.center[2]),w=frontal.cols
    let x0=w,x1=0,y0=frontal.rows,y1=0,m=0,max=-Infinity
    for(let k=0;k<frontal.z.length;k++){
      const z=frontal.z[k]
      if(z<plano+.39*d)continue
      const x=k%w,y=Math.floor(k/w)
      x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
      max=Math.max(z,max);m++
    }
    if(m<60||max-plano<.6*d||m<.49*(x1-x0)*(y1-y0))continue
    const center=frontal.point((x0+x1)/2,(y0+y1)/2)
    if(!center.every(Number.isFinite)||Math.abs(center[0]-(a.center[0]+b.center[0])/2)>.15*d)continue
    bocas.push({center,width:(x1-x0)/frontal.px,height:(y1-y0)/frontal.px,kind:'beak',source:'proyeccion',confidence:.67,votes:m,scales:0})
  }
  return [...ojos,...bocas]
}

