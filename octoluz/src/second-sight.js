// SPDX-License-Identifier: MIT
// Detector testigo de color. No recibe candidaturas, nombres ni coordenadas
// del detector geométrico. Sus picos se calculan antes de cualquier fusión.
import {readFileSync} from 'node:fs'
import {convoluciones} from './convolucion.js'
import {project} from './face-view.js'
import {Box3} from 'three'
import {girar,islas,ejes} from './sight-depth.js'
import {perfil} from './sight-profile.js'
const red=JSON.parse(readFileSync(new URL('./visor-weights.json',import.meta.url)))
if(red.schema!=='octoluz.visor/1')throw Error('Red testigo incompatible')
for(const layer of red.layers){
  layer.w=new Float32Array(layer.w)
  layer.b=new Float32Array(layer.b)
}
export const inferirTestigo=rgb=>convoluciones(rgb,red,3)
const sig=x=>1/(1+Math.exp(-x))
export function lienzo(g){
  const {min,max}=new Box3().setFromArray(g.pos)
  const span=Math.max(max.x-min.x,max.y-min.y)
  return {span,cx:(min.x+max.x)/2,cy:(min.y+max.y)/2}
}
function localizar(v,x0,y0,paso){
  const input=new Float32Array(112*112*3)
  for(let y=0;y<112;y++)for(let x=0;x<112;x++){
    const u=Math.floor(x0+(x+.5)*paso),q=Math.floor(y0+(y+.5)*paso)
    const j=q*v.cols+u,i=3*(112*y+x)
    for(let k=0;k<3;k++)input[i+k]=Number.isFinite(v.z[j])?v.rgb[j*3+k]/127.5-1:-.7
  }
  const mapa=inferirTestigo(input),picos=[]
  for(let y=1;y<27;y++)for(let x=1;x<27;x++){
    const i=28*y+x,a=i*5
    for(let c=0;c<3;c++){
      const p=sig(mapa[a+c])
      if(p<.24)continue
      let maxima=true,s=0,dx=0,dy=0
      for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
        const w=sig(mapa[a+5*(j*28+k)+c])
        if(w>p)maxima=false
        const masa=w*w*w
        s+=masa;dx+=k*masa;dy+=j*masa
      }
      if(!maxima)continue
      const u=x0+((x+dx/s)*4+.5)*paso,q=y0+((y+dy/s)*4+.5)*paso
      const center=v.point(u,q)
      if(!center.every(Number.isFinite))continue
      const width=32*Math.max(.17,mapa[a+3])*paso/v.px,height=32*Math.max(.06,mapa[a+4])*paso/v.px
      picos.push({center,width,height,kind:['eye','lips','beak'][c],confidence:p,scale:paso})
    }
  }
  return picos
}
export function distancia(a,b){return Math.hypot(a.center[0]-b.center[0],a.center[1]-b.center[1])}
function agrupar(lista){
  const grupos=[]
  for(const a of lista.sort((a,b)=>b.confidence-a.confidence)){
    const g=grupos.find(g=>distancia(a,g[0])<.46*Math.max(a.width,g[0].width))
    if(g)g.push(a);else grupos.push([a])
  }
  return grupos.map(g=>{
    const a=g[0],best=g.filter(b=>b.confidence>=a.confidence*.72)
    const s=best.reduce((s,b)=>s+b.confidence,0)
    const media=f=>best.reduce((s,b)=>s+b.confidence*f(b),0)/s
    return {...a,center:a.center.map((v,k)=>media(b=>b.center[k])),width:media(b=>b.width),height:media(b=>b.height),
      scales:[...new Set(best.map(b=>b.scale))].length,votes:best.length}
  }).slice(0,32)
}
export function testigo(g){
  const {span,cx,cy}=lienzo(g)
  const v=project(g,{cx,top:cy+.5*span,span,cols:448,rows:448})
  const lista=localizar(v,0,0,4)
  for(const x of [0,112])for(const y of [0,112])lista.push(...localizar(v,x,y,3))
  for(const x of [0,112,224])for(const y of [0,112,224])lista.push(...localizar(v,x,y,2))
  const eyes=agrupar(lista.filter(a=>a.kind==='eye'))
  const mouths=agrupar(lista.filter(a=>a.kind!=='eye'))
  // Segundo indicio para un pico vertical oscuro sin línea horizontal.
  // Se busca una arista saliente únicamente entre detecciones de esta red.
  const validos=eyes.filter(o=>o.votes>=3&&o.confidence>=.41&&o.scales>1)
  for(const a of validos)for(const b of validos){
    const d=b.center[0]-a.center[0]
    if(d<1.53*Math.max(a.width,b.width)||Math.abs(a.center[1]-b.center[1])>.17*d)continue
    const x=(a.center[0]+b.center[0])/2,y=(a.center[1]+b.center[1])/2
    const c=Math.round((x-cx)*v.px+224),j=Math.round((v.top-y)*v.px)
    const radio=Math.round(d*v.px*.17)
    if(c<radio||c+radio>=448||radio<3)continue
    const arista=[]
    for(let i=j+Math.round(.12*d*v.px);i<Math.min(448,j+.94*d*v.px);i++){
      const k=i*448+c,z=v.z[k],frente=z-Math.max(a.center[2],b.center[2])
      const relieve=z-Math.max(v.z[k-radio],v.z[k+radio])
      const tono=u=>(v.rgb[u*3]+v.rgb[u*3+1]+v.rgb[u*3+2])/3
      if(Number.isFinite(relieve)&&frente>.24*d&&relieve>.054*d&&tono(k)<.77*(tono(k-radio)+tono(k+radio))/2)
        arista.push(i)
    }
    if(arista.length<.115*d*v.px)continue
    const center=v.point(c,arista[Math.floor(arista.length/2)])
    if(!mouths.some(t=>distancia(t,{center})<.12*d&&t.confidence>.53))
      mouths.push({center,width:.27*d,height:.46*d,kind:'beak',confidence:.69,votes:arista.length,scales:0,source:'relieve'})
  }
  // El testigo aplica siempre las mismas cámaras. Los picos secundarios se
  // conservan en su espacio de reposo y las coincidencias no se duplican.
  const extra=islas(v)
  for(const yaw of [-57,57]){
    const {vista,inversa}=girar(g,yaw)
    const puntos=localizar(vista,0,0,4)
    for(const x of [0,112,224])for(const y of [0,112,224])puntos.push(...localizar(vista,x,y,2))
    for(const o of [...agrupar(puntos.filter(o=>o.kind==='eye')),...agrupar(puntos.filter(o=>o.kind!=='eye')),...islas(vista)]){
      if(o.confidence<.45||o.votes<2&&o.confidence<.7)continue
      const center=inversa(o.center),i=Math.round((center[0]-cx)*v.px+224),j=Math.round((v.top-center[1])*v.px)
      if(i<0||i>=448||j<0||j>=448||!Number.isFinite(v.z[j*448+i])||v.z[j*448+i]-center[2]>Math.max(.038*span,o.width*.53))continue
      extra.push({...o,center,yaw,source:o.source||'oblicua'})
    }
  }
  const sumar=o=>{
    const grupo=o.kind==='eye'?eyes:mouths
    const previo=grupo.find(t=>distancia(o,t)<.38*Math.max(o.width,t.width))
    if(previo){
      if(o.yaw)previo.obliqueSupport=true
      if(o.confidence>previo.confidence&&previo.confidence<.48)Object.assign(previo,o)
    }else if(grupo.length<48)grupo.push(o)
  }
  for(const o of perfil(g,v,span,cx))sumar(o)
  for(const o of extra)sumar(o)
  for(const o of ejes(v,eyes,mouths))sumar(o)
  return {method:'visor/2',span,eyes,mouths}
}

