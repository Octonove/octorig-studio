// SPDX-License-Identifier: MIT
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {geometry,project,preview} from './face-view.js'
import {islas} from './body-islands.js'
import {superficie as proyectarRayos} from './eye-support.js'
import {gargantaAbierta,apoyoLabial} from './oral-natural.js'
export function girar(g,rad){
 const c=Math.cos(rad),s=Math.sin(rad),pos=g.pos.slice()
 for(let j=0;j<pos.length;j+=3){
    const x=pos[j],z=pos[j+2]
    pos[j]=x*c-z*s;pos[j+2]=x*s+z*c
 }
 return {...g,pos}
}
export function laboratorio(g,h){
 const vistas=[]
 for(let a=-105;a<=105;a+=15){
    const rad=a*Math.PI/180,u=girar(g,rad)
    let iz=Infinity,de=-Infinity
    for(let i=0;i<u.pos.length;i+=3){iz=Math.min(iz,u.pos[i]);de=Math.max(de,u.pos[i])}
    const span=1.19*Math.max(h,de-iz)
    const v=project(u,{cx:(iz+de)/2,top:(h+span)/2,span,rows:256,cols:256})
    const img=preview(v)
    for(let i=0;i<v.z.length;i++)if(!Number.isFinite(v.z[i]))img.fill(153,3*i,3*i+3)
    vistas.push({a,rad,v,img})
 }
 const red=spawnSync(process.env.OCTOLUZ_PYTHON||'python',['-B',fileURLToPath(new URL('../extras/animal.py',import.meta.url))],{
   input:Buffer.concat(vistas.map(t=>t.img)),windowsHide:true,timeout:35000,maxBuffer:160000})
 if(red.status!==0)throw Error('RTMPose no disponible. Comprueba ONNX Runtime y los pesos de animal.onnx')
 const filas=JSON.parse(red.stdout)
 return vistas.map(({a,rad,v},i)=>({a,c:Math.cos(rad),s:-Math.sin(rad),p:filas[i].map(([x,y,w])=>[...v.point(x,y),w])}))
}
// El observador lateral invierte la proyección a partir de la primera intersección.
// Cada punto vota una vez por vista. Se descartan oclusiones por falta de consenso.
export const rotar=([x,y,z],a)=>[Math.cos(a)*x-Math.sin(a)*z,y,Math.sin(a)*x+Math.cos(a)*z]
const dist=(a,b)=>Math.hypot(...a.map((x,j)=>x-b[j]))
const media=(a,w)=>a.reduce((s,t,i)=>s+t*w[i],0)/w.reduce((s,t)=>s+t,0)
const limitar=(x,a,b)=>Math.min(b,Math.max(a,x))
export function triangular(vistas,h){
 function acuerdo(k){
   const candidatos=[]
   for(const {a,c,s,p} of vistas){
     const [u,y,z,w]=p[k]
     if(!(w>.38&&Number.isFinite(z)&&y>.23*h))continue
     candidatos.push({a,p:[c*u-s*z,y,s*u+c*z],w:Math.pow(Math.min(w,2),3)})
   }
   const radio=h*(k===2?.046:.03)
   const apoyo=(p,q)=>q.w*Math.exp(-2*(dist(p,q.p)/radio)**2)
   let mejor=-1,p
   for(const x of candidatos){
     const v=candidatos.reduce((s,q)=>s+apoyo(x.p,q),0)
     if(v>mejor){mejor=v;p=x.p}
   }
   if(!p)throw Error('Sin evidencia de superficie para todos los puntos craneales')
   for(let j=0;j<3;j++){
     const w=candidatos.map(q=>apoyo(p,q))
     p=p.map((_,k)=>media(candidatos.map(q=>q.p[k]),w))
   }
   const votos=candidatos.filter(q=>dist(q.p,p)<radio).map(q=>q.a)
   if(votos.length<3||Math.max(...votos)-Math.min(...votos)<30)throw Error('No hay tres vistas concordantes del mismo rasgo')
   return {p,votos}
 }
 const puntos=[1,0,2].map(acuerdo)
 const [i,d,n]=puntos.map(o=>o.p),separacion=dist(i,d)
 const centro=i.map((x,j)=>(x+d[j])*.5),giro=Math.atan2(i[2]-d[2],d[0]-i[0])
 const [x,y,z]=rotar(n.map((a,j)=>a-centro[j]),giro)
 if(!(separacion>.026*h&&separacion<.31*h&&Math.abs(i[1]-d[1])<.34*separacion&&
      Math.abs(x)<.41*separacion&&z>.1*separacion&&z<4.2*separacion&&y<.14*separacion&&y>-3.3*separacion))
    throw Error('Las órbitas y la nariz no delimitan un cráneo coherente')
 return {puntos,giro,separacion,centro,nariz:n}
}
// En hocicos muy inclinados el borde inferior se ve de canto. Pedir
// coincidencia de caída de relieve y sombra en varios meridianos, con
// continuidad por debajo. Un salto al fondo no es una costura.
export function bordeInferior(v,l,u,t,fin,dp,d,esCranio){
 const paso=Math.max(1,Math.round(dp*.012)),radio=Math.round(dp*.12)
 const votos=[]
 for(let a=-radio;a<=radio;a+=paso){
   const x=Math.round(u+a)
   let mejor
   for(let j=Math.round(t+.6*(fin-t));j<fin+paso;j++){
     if(!esCranio(x,j+paso)||!esCranio(x,j-paso))continue
     const relieve=(v.point(x,j-paso)[2]-v.point(x,j)[2])/d
     const contraste=l(x,j-paso)-l(x,j)
     if(!(relieve>.045&&relieve<.21&&contraste>12))continue
     const score=contraste+relieve*160
     if(!mejor||score>mejor.score)mejor={x,j,score,contraste}
   }
   if(mejor)votos.push(mejor)
 }
 if(votos.length<Math.max(4,radio/paso*.62))return
 const mediana=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
 const j=mediana(votos.map(a=>a.j))
 const grupo=votos.filter(a=>Math.abs(a.j-j)<=paso)
 if(grupo.length<.7*votos.length)return
 const x=mediana(grupo.map(a=>a.x)),z=v.point(x,j)[2]
 const apoyo=s=>{
   let r=0
   while(r<dp*.41&&esCranio(x+s*r,j)&&Math.abs(v.point(x+s*r,j)[2]-z)<.12*d)r++
   return r
 }
 const a=apoyo(-1),b=apoyo(1)
 if(Math.min(a,b)<.052*dp||a+b<.18*dp)return
 const centro=v.point(x+Math.round((b-a)*.5),j)
 if(Math.abs(centro[2]-z)>.07*d)return
 return {centro,ancho:(a+b)*.56/v.px,fuerza:mediana(grupo.map(a=>a.contraste)),votos:grupo.length}
}
// Un globo lateral oscuro puede quedar oculto en la vista frontal. Exigir
// una isla redonda próxima a la hipótesis semántica y comprobar en varias
// direcciones que el primer impacto sea el globo rodeado de tejido.
export function globosVisibles(g,h,{puntos,giro,separacion}){
 const piezas=islas(g.pos,g.tri,h).filter(({ids,tam})=>
    ids.length>=60&&Math.max(...tam)<=1.12*Math.min(...tam)&&
    tam[0]*h>.07*separacion&&tam[0]*h<.40*separacion)
 const globos=[]
 for(const {ids,tam,centro} of piezas){
   const c=centro.map(x=>x*h),w=h*(tam[0]+tam[1]+tam[2])/3
   let suma=0
   for(const i of ids){
      const radio=Math.hypot(g.pos[3*i]-c[0],g.pos[3*i+1]-c[1],g.pos[3*i+2]-c[2])
      suma+=(2*radio/w-1)**2
   }
   const error=Math.sqrt(suma/ids.length)
   if(error<.046)globos.push({ids,c,w,error})
 }
 return puntos.slice(0,2).map(({p,votos},k)=>{
   const candidatos=globos.filter(({c,w})=>dist(c,p)<Math.min(1.25*w,.23*separacion))
   // Ante varias piezas posibles, conservar la detección de superficie.
   if(candidatos.length!==1)return
   const {ids,c,w,error}=candidatos[0],isla=new Set(ids),vistas=[]
   for(let i=0;i<=6;i++){
     const yaw=(k?1:-1)*15*i,a=giro+yaw*Math.PI/180
     const {pos,tri}=girar(g,a),[x,y,z]=rotar(c,a)
     const rayo=proyectarRayos(pos,tri,pos.length/3,{x,y,z,w,h:w})
     const polo=rayo?.(0,0)
     if(!polo||!isla.has(polo.a)||Math.abs((polo.d-z)/w-.5)>.055)continue
     let tejido=0
     for(let j=0;j<24;j++){
       const t=j*Math.PI/12,m=rayo(.59*Math.cos(t),.59*Math.sin(t))
       if(m&&!isla.has(m.a)&&Math.abs(m.d-z)<.64*w)tejido++
     }
     if(tejido<18)continue
     let n=0,dx=0,dy=0,total=0
     for(let u=-10;u<=10;u++)for(let v=-10;v<=10;v++){
       if(u*u+v*v>100)continue
       total++
       if(!isla.has(rayo(u/20,v/20)?.a))continue
       n++;dx+=u;dy+=v
     }
     const fraccion=n/total
     if(fraccion<.18||fraccion>.96)continue
     const sesgo=Math.hypot(dx,dy)/(20*n)
     vistas.push({yaw,fraccion,tejido,sesgo,center:rotar([x,y,polo.d],-a)})
   }
   if(vistas.length<2)return
   // Cuando el centro queda expuesto desde varios ángulos, preferir el
   // que también veían los observadores semánticos. El coseno mantiene
   // la continuidad si la dirección del cráneo cruza ±180 grados.
   const acuerdo=v=>votos.reduce((s,t)=>s+Math.cos((t-v.yaw)*Math.PI/180-giro),0)/votos.length
   const valor=v=>v.fraccion-v.sesgo+v.tejido/48+.25*acuerdo(v)
   vistas.sort((a,b)=>valor(b)-valor(a))
   const {center,yaw}=vistas[0]
   if(dist(center,p)>.24*separacion)return
   return {center,width:w,height:w,lateral:true,yaw,globo:{centro:c,diametro:w,error,vertices:ids.length,
      vistas:vistas.map(({yaw,fraccion,tejido,sesgo})=>({yaw,fraccion,tejido,sesgo}))}}
 })
}
export function superficie(g,h,base,datos){
 const {puntos,giro,separacion:d,centro,nariz}=datos
 const frente=girar(g,giro),[cx,cy,cz]=rotar(centro,giro),[nx,ny,nz]=rotar(nariz,giro)
 if(centro[2]<base.min[2]-.15*h||nariz[2]<base.min[2]-.05*h||cy<base.min[1]-.12*h)
    throw Error('Los rasgos caen fuera de la región de la cabeza')
 const span=Math.max(2.84*d,1.33*(cy-ny)+1.4*d)
 const v=project(frente,{cx,top:cy+.76*d,span,rows:512,cols:512})
 const l=(x,y)=>{
   const i=Math.round(y)*512+Math.round(x),j=i*3
   return Number.isFinite(v.z[i])?(.26*v.rgb[j]+.61*v.rgb[j+1]+.13*v.rgb[j+2])*(.55+.45*v.shade[i]):NaN
 }
 const dp=d*v.px
 const globos=globosVisibles(g,h,datos)
 const ojos=puntos.slice(0,2).map(({p,votos},k)=>{
   const confidence=Math.min(.95,votos.length/9),evidence={semantic:'órbita en varias vistas',votos}
   if(globos[k]){
     const {center,width,height,...prueba}=globos[k]
     return {center,width,height,confidence,evidence:{...evidence,...prueba}}
   }
   const origen=rotar(p,giro),[x,y]=origen,u=256+(x-cx)*v.px,t=(v.top-y)*v.px
   let mejor=-Infinity,centro=origen,w=.26*d
   for(let a=-.097*dp;a<=.097*dp;a+=1.75)for(let b=-.1*dp;b<=.1*dp;b+=1.75){
     const i=u+a,j=t+b,q=v.point(i,j)
     if(!(dist(q,origen)<.145*d))continue
     for(const r of [.082,.12,.17]){
       let dif=0,n=0
       for(let m=0;m<12;m++){
         const dx=r*dp*Math.cos(m*.524),dy=.81*r*dp*Math.sin(m*.524)
         const delta=l(i+dx,j+dy)-l(i+.39*dx,j+.39*dy)
         if(Number.isFinite(delta)){n++;dif+=delta}
       }
       if(n<7)continue
       const valor=dif/n-240*Math.hypot(a,b)/dp-170*Math.abs(q[2]-origen[2])/d
       if(valor>mejor){centro=q;mejor=valor;w=(r*1.52+.063)*d}
     }
   }
   return {center:rotar(centro,-giro),width:w,height:w*.79,confidence,evidence}
 })
 // En el eje nasal buscamos una costura oscura con labios a ambos lados.
 const abierta=gargantaAbierta(frente,v,d,[nx,ny,nz])
 if(abierta&&abierta.center[1]<cy-.09*d&&Math.abs(abierta.center[0]-cx)<.41*d){
   abierta.center=rotar(abierta.center,-giro)
   const audit={seleccion:'RTMPose AP-10K y superficie',...datos,largoInferior:(ny-abierta.center[1])/d,valor:abierta.confidence}
   return {eyes:ojos,mouths:[abierta],method:'variable',confidence:abierta.confidence,issues:[],audit}
 }
 // La profundidad máxima y la caída hacia el mentón vetan pliegues del cuello.
 const u=256+(nx-cx)*v.px,t=(v.top-ny)*v.px
 const esCranio=(x,y)=>{
    const z=v.point(x,y)[2]
    return z>nz-.65*d&&z>cz-.13*d
 }
 let fin=t
 // Mediana transversal. Un hueco aislado de la textura o una fosa nasal no son el mentón.
 while(fin<508&&fin-t<.93*dp&&[-.08,-.04,0,.04,.08].filter(a=>esCranio(u+a*dp,fin)).length>=3)fin++
 if(fin-t<.1*dp)throw Error('No hay mandíbula bajo la nariz')
 let pico=null
 const meta=limitar((fin-t)*.64,.20*dp,.46*dp)
 for(let j=t+.104*dp;j<Math.min(fin-.028*dp,t+.67*dp);j++){
   if(!esCranio(u,j))continue
   let ancho=Infinity
   const z=v.point(u,j)[2]
   for(const s of [-1,1]){
     let r=0
     while(r<.62*dp&&esCranio(u+s*r,j)&&v.point(u+s*r,j)[2]>z-.23*d)r++
     ancho=Math.min(r,ancho)
   }
   if(ancho<.093*dp)continue
   const r=.041*dp
   let n=0,fuerza=0,oscuro=0
   for(let k=-.65*ancho;k<=.65*ancho;k+=2){
     const a=l(u+k,j),b=l(u+k,j-r),c=l(u+k,j+r)
     if(!Number.isFinite(a+b+c))continue
     n++;fuerza+=(b+c)/2-a
     if(a<Math.min(b,c))oscuro++
   }
   if(n<5)continue
   const score=fuerza/n+8*oscuro/n-92*Math.abs(j-t-meta)/dp-64*Math.max(0,(nz-z)/d-.31)
   if(!pico||score>pico.score)pico={score,centro:v.point(u,j),ancho:ancho/v.px,fuerza:fuerza/n}
 }
 if(!pico||pico.score< -10||pico.fuerza< -3)throw Error('Sin línea oral compatible con el hocico')
 const borde=cy-ny>d&&bordeInferior(v,l,u,t,fin,dp,d,esCranio)
 if(borde)Object.assign(pico,borde)
 if(!borde&&cy-ny>d)Object.assign(pico,apoyoLabial(v,u,fin,dp,d,pico))
 const w=limitar(1.38*pico.ancho,.28*d,.85*d)
 const boca={center:rotar(pico.centro,-giro),width:w,height:.172*w,curve:0,kind:'lips',gap:0,
   confidence:limitar(.52+pico.score/180,.32,.88),evidence:{semantic:'borde maxilar',contraste:pico.fuerza,meridianos:pico.votos,apoyo:pico.apoyo,inclinacion:pico.votos||pico.apoyo?limitar((cy-ny)/(nz-cz),0,1.35):undefined}}
 if(dist(boca.center,nariz)>.8*d||boca.center[1]>=cy-.09*d||Math.abs(pico.centro[0]-cx)>.41*d)
   throw Error('Costura fuera del volumen maxilar')
 const audit={seleccion:'RTMPose AP-10K y superficie',...datos,largoInferior:(fin-t)/dp,valor:pico.score}
 return {eyes:ojos,mouths:[boca],method:'variable',confidence:boca.confidence,issues:[],audit}
}
export function localizarCraneo(bytes,base,h){
 const g=geometry(bytes)
 return superficie(g,h,base,triangular(laboratorio(g,h),h))
}
