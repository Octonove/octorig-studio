// SPDX-License-Identifier: MIT
// Reconstrucción del último pliegue de superficie. El muestreo vertical
// elige piel bajo los elementos que tapan la órbita en el primer plano.
import {abrirGLB,verificar} from './face-glb.js'
import {auditarOjos} from './eye-audit.js'
import {superficie} from './eye-support.js'

const columnas=59,filas=11
function campo(P,T,limite,centro,w){
 const [x,y,z]=centro,caras=[]
 verificar(superficie(P,T,limite,{x,y,z,w,h:w},caras,.8),'Presupuesto de caras orbitales')
 let ocluidos=0
 function profundidad(X,Y){
  const lista=[]
  for(const f of caras){
   if(X<f.x0||X>f.x1||Y<f.y0||Y>f.y1)continue
   const {a,b,c,ax,ay,u,v,s,t,det}=f
   const j=((X-ax)*t-(Y-ay)*s)/det,k=(u*(Y-ay)-v*(X-ax))/det,i=1-j-k
   if(Math.min(i,j,k)<-1e-7)continue
   const d=(i*P[3*a+2]+j*P[3*b+2]+k*P[3*c+2]-z)/w
   if(d>-1.15&&d<1.6)lista.push(d)
  }
  verificar(lista.length,'Hueco en el soporte de piel')
  lista.sort((a,b)=>a-b)
  let d=lista.at(-1)
  for(let i=1;i<lista.length;i++)if(lista[i]-lista[i-1]>.32&&lista[i]>.25&&lista[i-1]>-.6){
   ocluidos++;d=lista[i-1];break
  }
  return d
 }
 return {profundidad,obstaculos:()=>ocluidos}
}

function pliegue(io,P,N,T,m,p,limite,orb,eye,idx){
 const {primero,centro}=orb,[cx,cy,cz]=centro,[,,,w,h]=eye
 verificar(orb.vertices===2*filas*columnas&&primero+orb.vertices<=P.length/3,'Topología de párpado incompatible')
 const {profundidad,obstaculos}=campo(P,T,limite,centro,w)
 const papeles=['Parpadeo','ArcoOcular'].map(n=>m.extras.targetNames.indexOf(n+(idx+1)))
 verificar(papeles.every(id=>id>=0),'Falta un canal palpebral')
 const cierre=new Map(),arco=new Map()
 const a=[]
 const altura=Math.min(.33,Math.max(.201,h/w*.609))
 for(let i=0;i<columnas;i++){
  const t=2*i/(columnas-1)-1,x=.554*t,r=Math.max(.08,Math.sqrt(Math.max(0,1-t*t)))
  const y=.035*t*Math.sign(cx)-.046*r
  const partes=[1,-1].map(s=>{
   const dy=s*altura*r*(s>0?1.19:.90)
   const z=Array.from({length:41},(_,j)=>profundidad(x,y+dy*j/40))
   return {dy,z,d:z.at(-1)+.018}
  })
  let base=partes[0].z[0]+.021
  for(const c of partes)for(const [i,z] of c.z.entries()){
    const s=i/40,extra=z+.016-((1-s)*base+s*c.d)
    if(extra<=0)continue
    const f=extra/(s*s+(1-s)*(1-s))
    c.d+=f*s;base+=f*(1-s)
  }
  a.push({x,y,base,partes})
 }
 for(let k=0;k<4;k++){
  const filtrar=g=>a.map((v,i)=>Math.max(g(v),.5*g(v)+.25*(g(a[Math.max(0,i-1)])+g(a[Math.min(columnas-1,i+1)]))))
  const b=filtrar(q=>q.base)
  for(const [i,v] of b.entries())a[i].base=v
  for(let j=0;j<2;j++){
   const h=filtrar(q=>q.partes[j].d)
   for(const [i,v] of h.entries())a[i].partes[j].d=v
  }
 }
 for(const s of [0,1])for(let j=0;j<filas;j++)for(let k=0;k<columnas;k++){
  const v=a[k],c=v.partes[s],h=j/(filas-1),t0=1-.085*h,t1=1-.9999*h
  const i=primero+s*filas*columnas+j*columnas+k
  const z=t=>cz+w*((1-t)*v.base+t*c.d)
  P.set([cx+w*v.x,cy+w*(v.y+c.dy*t0),z(t0)],3*i)
  // Orientar el nuevo tejido según los meridianos cerrados sin usar la
  // normal del primer impacto, que podría pertenecer a un mechón.
  const iz=a[Math.max(k-1,0)],de=a[Math.min(k+1,columnas-1)]
  const altura=q=>q.base+(q.partes[s].d-q.base)*t1
  const y=q=>q.y+q.partes[s].dy*t1
  const gy=(c.d-v.base)/c.dy,gx=(altura(de)-altura(iz)-gy*(y(de)-y(iz)))/(de.x-iz.x)
  const l=Math.hypot(gx,gy,1)
  N.set([-gx/l,-gy/l,1/l],3*i)
  cierre.set(i,[0,Math.fround(cy+w*(v.y+c.dy*t1))-P[3*i+1],Math.fround(z(t1))-P[3*i+2]])
  arco.set(i,[0,0,.008*w*h*h])
 }
 for(const [k,id]of papeles.entries()){
  io.forma(P.length/3,k?arco:cierre)
  io.doc.accessors[p.targets[id].POSITION]=io.doc.accessors.pop()
 }
 return {indice:idx+1,rayos:columnas*82,oclusiones:obstaculos()}
}
export function auditoriaFinal(bytes){
 const io=abrirGLB(bytes),m=io.doc.meshes[0],ojos=m.extras?.octoluzPiel?.ojos
 const clip=io.doc.animations.find(c=>c.name==='parkour'||c.name==='actuacion')
 if(!clip||!ojos?.length||!m.extras.parpados33?.pliegues)return null
 clip.name='dialogo'
 const audit=auditarOjos(io.cerrar(),{eyes:ojos.map(([x,y,z,width,height])=>({center:[x,y,z],width,height}))})
 return audit.eyes.map(e=>({indice:e.index,avisos:e.issues,vistas:e.views.map(v=>({yaw:v.yaw,pitch:v.pitch,muestras:v.samples,residuo:Math.max(0,...v.residual.filter((_,i)=>e.poses[i].blink>=.985))})),
  poses:e.poses.length,crucesReposo:e.rest?.crossings,crucesNuevos:Math.max(0,...e.poses.map(x=>x.newCrossings)),areaInvertida:Math.max(0,...e.poses.map(x=>x.turnedArea))}))
}
export function corregirPliegues(bytes){
 const io=abrirGLB(bytes),m=io.doc.meshes[0],p=m.primitives[0],a=p.attributes
 const N=io.leer(a.NORMAL,'VEC3').slice()
 const P=io.leer(a.POSITION,'VEC3').slice(),T=io.leer(p.indices,'SCALAR',[5125,5123])
 const pliegues=m.extras.parpados33.pliegues,limite=Math.min(...pliegues.map(x=>x.primero))
 const resumen=pliegues.map((o,i)=>pliegue(io,P,N,T,m,p,limite,o,m.extras.octoluzPiel.ojos[i],i))
 io.atributo(N,'VEC3',{target:34962,sustituir:a.NORMAL})
 io.atributo(P,'VEC3',{rango:true,target:34962,sustituir:a.POSITION})
 return {bytes:io.cerrar(),resumen}
}
