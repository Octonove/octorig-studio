// SPDX-License-Identifier: MIT
// Evidencia global independiente del número y posición de los órganos.
// Solo intervienen los triángulos. La profundidad se normaliza en cada vista.
import {project} from './face-view.js'
const n=96
const media=a=>a.reduce((s,u)=>s+u,0)/Math.max(1,a.length)
function resumen(a){
  const m=media(a)
  return [m,Math.sqrt(media(a.map(v=>(v-m)**2)))]
}
function vista(g,u,w){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  const pos=new Float32Array(g.pos.length)
  for(let i=0;i<pos.length;i+=3){
    const x=g.pos[i],z=g.pos[i+2]
    pos[i]=x*u-z*w;pos[i+1]=g.pos[i+1];pos[i+2]=x*w+z*u
    for(let k=0;k<3;k++){
      min[k]=Math.min(min[k],pos[i+k]);max[k]=Math.max(max[k],pos[i+k])
    }
  }
  const [dx,dy,dz]=max.map((v,k)=>v-min[k])
  const span=Math.max(dx,dy)*1.07
  if(!(span>0))throw Error('Superficie sin extensión')
  const {z,px}=project({pos,tri:g.tri},{cx:(min[0]+max[0])/2,top:(min[1]+max[1]+span)/2,span,rows:n,cols:n})
  const anchos=[],medios=[],altura=[],filas=[],area=[],esquinas=[]
  let total=0,liso=0,ejes=0,saltos=0,paralelo=0,curvo=0,irregular=0
  for(let y=1;y<n-1;y++){
    let lo=n,hi=0,c=0,s=0
    for(let x=1;x<n-1;x++){
      const i=y*n+x
      if(!Number.isFinite(z[i]))continue
      lo=Math.min(lo,x);hi=x;c++
      const h=(z[i]-min[2])/Math.max(1e-10,dz)
      altura.push(h);s+=h
      const a=z[i-1],b=z[i+1],d=z[i-n],e=z[i+n]
      if(!Number.isFinite(a+b+d+e))continue
      const du=(a-b)*px,dv=(d-e)*px
      const r=Math.hypot(du,dv),cur=Math.hypot(a+b-2*z[i],d+e-2*z[i])*px
      total++
      if(r<.12)liso++
      if(cur<.004)paralelo++
      if(r>.1&&Math.min(Math.abs(du),Math.abs(dv))<.055*r)ejes++
      if(r>2.9)saltos++
      if(cur>.012&&cur<.31)curvo++
      if(cur>.4)irregular++
    }
    if(!c)continue
    anchos.push((hi-lo+1)/n);medios.push(Math.abs((hi+lo)/n-1))
    filas.push(s/c);area.push(c/(hi-lo+1))
    if(anchos.length>1)esquinas.push(Math.abs(anchos.at(-1)-anchos.at(-2)))
  }
  const D=Math.max(1,total)
  const p=[dx/span,dy/span,dz/span,total/n/n,liso/D,ejes/D,saltos/D,paralelo/D,curvo/D,irregular/D,
    ...[anchos,medios,altura,filas,area,esquinas].flatMap(resumen),media(esquinas.map(x=>+(x<1/n)))]
  for(let i=0;i<5;i++)for(const a of [anchos,filas]){
    const t=a.slice(Math.floor(i*a.length/5),Math.floor((i+1)*a.length/5))
    p.push(...resumen(t))
  }
  return p
}
export function describirForma(g){
  return [[1,0],[0,1],[-1,0]].flatMap(([u,w])=>vista(g,u,w)).map(Math.fround)
}
