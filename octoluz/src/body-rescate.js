// SPDX-License-Identifier: MIT
import {superficie} from './body-dedos.js'
import {colocarDedos} from './dedos.js'
import {Vector3} from 'three'
const pinza=t=>Math.max(0,Math.min(1,t))
const suave=x=>{const t=pinza(x);return t*t*(3-2*t)}
const v=()=>new Vector3()
const media=a=>a.reduce((r,n)=>r.add(n.p),v()).divideScalar(a.length)
function tramo(puntos,p){
 let min=Infinity,t
 for(let k=0;k<3;k++){
   const a=puntos[k],dir=puntos[k+1].clone().sub(a)
   const f=pinza(p.clone().sub(a).dot(dir)/Math.max(1e-8,dir.lengthSq()))
   const d=a.clone().addScaledVector(dir,f).distanceToSquared(p)
   if(d<min){min=d;t=k+f}
 }
 return {min,t}
}
function resolver(p,h,modelo,fit,lado,s,datos){
 const id=n=>fit.joints.findIndex(a=>a.name===lado+n)
 const indice=id('Hand'),base=v().fromArray(fit.joints[indice].position).divideScalar(h)
 if(base.x*s<.19||base.y<.4||base.y>.65||modelo.tri.count>1800000)return
 const nodos=superficie(p,h,modelo,base,v().set(0,-1,0),.158)
 if(nodos.length>15000)return
 const mano=nodos.filter(n=>n.u>-.01&&Math.abs(n.p.x-base.x)<.115)
 if(mano.length<250)return
 const largo=Math.max(...mano.map(n=>n.u))
 if(largo<.07||largo>.138)return
 // El pulgar se separa lateralmente aunque no exista una segunda isla en el corte Y.
 const fin=mano.filter(n=>n.u>.57*largo),mitad=mano.filter(n=>n.u<.52*largo&&n.u>.06*largo)
 if(fin.length<150||mitad.length<18)return
 const maximo=Math.max(...fin.map(n=>n.p.z)),z=Math.max(...mitad.map(n=>n.p.z))
 if(z-maximo<.018||z-maximo>.068)return
 const punta=media(mitad.filter(n=>n.p.z>z-.005))
 const pulgar=[]
 for(const t of [-.38,.14,.56,.91]){
   const w=maximo+t*(z-maximo)
   const a=mitad.filter(n=>Math.abs(n.p.z-w)<.006)
   if(!a.length)return
   const c=media(a)
   if(t<0)c.lerp(base,.16)
   pulgar.push(c)
 }
 const dedos=[pulgar],ejes=[]
 // Ajustar el eje de los cuatro dedos largos por secciones de la nube.
 for(const t of [.5,.694,.836,.929]){
   const plano=fin.filter(n=>Math.abs(n.u/largo-t)<(t===.5?.15:.084))
   if(plano.length<16)return
   const c=media(plano)
   let xx=0,xz=0,zz=0
   for(const n of plano){const x=n.p.x-c.x,w=n.p.z-c.z;xx+=x*x;xz+=x*w;zz+=w*w}
   const a=.5*Math.atan2(2*xz,zz-xx)
   const eje=v().set(Math.sin(a),0,Math.cos(a))
   if(eje.dot(punta.clone().sub(c))<0)eje.negate()
   const q=n=>n.p.clone().sub(c).dot(eje),vals=plano.map(q)
   const hi=Math.max(...vals),lo=Math.min(...vals)
   if(hi-lo<.013)return
   ejes.push({c,plano,q,hi,lo,eje})
 }
 for(let i=0;i<4;i++){
   const ruta=ejes.map(({plano,c,q,hi,lo,eje},k)=>{
     const u=hi-(i+.5)*(hi-lo)/4
     const fila=plano.filter(n=>Math.abs(q(n)-u)<.17*(hi-lo))
     const centro=fila.length?media(fila):c.clone().addScaledVector(eje,u)
     if(!k)centro.y=base.y-largo*.534
     return centro
   })
   dedos.push(ruta)
 }
 const huesos=['Thumb','Index','Middle','Ring','Pinky'].map(x=>id('Hand'+x+'1'))
 if(dedos.some(a=>a.slice(1).some((z,k)=>z.distanceTo(a[k])<.001)))return
 const local=c=>[-c.y,s*c.x,c.z]
 const m={lado,s,horizontal:false,muneca:local(base),dedos:dedos.map(a=>a.map(local)),cuenta:0,pulgar:1,orientada:true,radial:{metodo:'pulgar lateral',superficie:mano.length}}
 colocarDedos(fit,h,m)
 ;(fit.manos??=[]).push(m)
 const {indices,weights}=datos
 for(const n of mano){
   const perfil=dedos.map(a=>tramo(a,n.p))
   const eje=n.p.z
   const pul=suave((eje-maximo+.009)/.02)
   const fuerza=suave((n.u/largo-.39)/.24)*(1-pul)
   const filas=[[indice,1-fuerza-pul]]
   const minimo=Math.min(...perfil.slice(1).map(r=>r.min))
   const z=perfil.slice(1).map(r=>Math.exp((minimo-r.min)/.000053)),total=z.reduce((s,x)=>s+x)
   for(let i=0;i<5;i++){
     const w=i?fuerza*z[i-1]/total:pul
     const {t}=perfil[i],b=huesos[i]
     const q=suave((t-.52)/.96),r=suave((t-1.52)/.96)
     filas.push([b,w*(1-q)],[b+1,w*q*(1-r)],[b+2,w*r])
   }
   for(const i of n.indices){
     const u=i*4,t=suave((n.u+.009)/.033)
     const mapa=new Map()
     for(const [b,w]of filas)mapa.set(b,w*t)
     for(let k=u;k<u+4;k++)mapa.set(indices[k],(mapa.get(indices[k])??0)+(1-t)*weights[k])
     const lista=[...mapa].sort((a,b)=>b[1]-a[1]).slice(0,4)
     const suma=lista.reduce((s,[,f])=>s+f,0)
     for(let k=0;k<4;k++){
       indices[u+k]=lista[k]?.[0]??0
       weights[u+k]=(lista[k]?.[1]??0)/suma
     }
   }
 }
 return m.radial
}
export function rescatarPalmas(p,h,modelo,fit,datos){
 const manos=[]
 for(const [lado,s] of [['Left',1],['Right',-1]]){
   if(fit.manos?.some(m=>m.lado===lado))continue
   const region=resolver(p,h,modelo,fit,lado,s,datos)
   if(region)manos.push({lado,...region})
 }
 return manos
}
