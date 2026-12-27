// SPDX-License-Identifier: MIT
// Refinamiento reversible de una mano pendiente. Las bifurcaciones
// revelan el pulgar y las yemas. Las comisuras soldadas reciben después
// la prueba de movimiento diferencial de controlDedos.
import {islas} from './body-islands.js'
import {colocarDedos} from './dedos.js'
// Solo actuar cuando un componente que alcanza la rodilla invade el
// semiespacio de la otra suela. Mantener el calzado rígido y desvanecer
// la traslación lateral antes del muslo, también en las normales.
export function separarSuelas(p,h,n,{raw,tri}){
 if(tri.count>1800000||p.length>900000)return
 const caras=[]
 const indice=k=>raw.readUIntLE(tri.start+k*tri.stride,tri.size??4)
 for(let k=0;k<tri.count;k+=3){
   const a=indice(k),b=indice(k+1),c=indice(k+2)
   if(Math.max(p[3*a+1],p[3*b+1],p[3*c+1])<.31*h)caras.push(a,b,c)
 }
 const pies=islas(p,caras,h).filter(q=>q.ids.length>80&&q.min[1]<.04&&q.max[1]>.265)
 if(pies.length!==2)return
 pies.sort((a,b)=>a.centro[0]-b.centro[0])
 if(pies[0].centro[0]>-.03||pies[1].centro[0]<.03||Math.abs(pies[0].centro[2]-pies[1].centro[2])<.08)return
 const cruce=[pies[0].max[0],-pies[1].min[0]]
 if(Math.max(...cruce)<=0||Math.max(...cruce)>.013)return
 if(pies.some((q,i)=>q.ids.some(k=>p[3*k+1]>.17*h&&(i?1:-1)*p[3*k]<.006*h)))return
 const ajustes=[]
 for(const [i,pie] of pies.entries()){
    if(cruce[i]<=0)continue
    const dx=h*(i?1:-1)*(cruce[i]+.004)
    for(const k of pie.ids){
      const a=3*k,t=Math.max(0,Math.min(1,(p[a+1]/h-.105)/.152))
      const dy=-6*dx*t*(1-t)/(.152*h)
      p[a]+=dx*(1-suave(t))
      const ny=n[a+1]-dy*n[a],l=Math.hypot(n[a],ny,n[a+2])||1
      n[a]/=l;n[a+1]=ny/l;n[a+2]/=l
    }
    ajustes.push({lado:i?'Left':'Right',dx})
 }
 return ajustes
}
const lados=['Left','Right']
const suave=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
const media=(fila,k)=>fila.reduce((v,n)=>v+n[k],0)/fila.length
const centro=(fila,y)=>[-y,media(fila,'x'),media(fila,'z')]
const mezcla=(p,q,t)=>p.map((v,k)=>(1-t)*v+t*q[k])

function separar(nodos,y){
 const libres=new Set(nodos.filter(a=>a.y<y)),piezas=[]
 while(libres.size){
   const g=new Set([libres.values().next().value])
   for(const a of g){
     libres.delete(a)
     for(const b of a.next)if(b.y<y)g.add(b)
   }
   if(g.size>=6)piezas.push([...g])
 }
 return piezas.sort((a,b)=>b.length-a.length)
}
const fila=(nodos,y,r=.003)=>nodos.filter(n=>Math.abs(n.y-y)<r)
const punta=a=>a.reduce((b,c)=>c.y<b.y?c:b)
function estimar(nodos,mano){
 const fin=punta(nodos).y,alto=Math.min(.53,fin+.095)
 if(nodos.length<180||nodos.length>9000||alto-fin<.066||Math.abs(-mano[0]-alto)>.039)return
 const largo=alto-fin
 let pulgar,ramasLargas=0
 for(let y=alto-.25*largo;y>fin+.0045;y-=.0015){
   const partes=separar(nodos,y)
   if(partes.length<2)continue
   if(partes.length>5)return
   if(!pulgar)for(const rama of partes.slice(1)){
     const palma=partes[0]
     const dz=media(rama,'z')-media(palma,'z'),dx=media(rama,'x')-media(palma,'x')
     const tam=y-punta(rama).y
     if(rama.length>19&&rama.length<.41*palma.length&&tam>.006&&tam<.05&&
        punta(rama).y>fin+.008&&dz>-.005&&dz-.6*dx>.013)pulgar={rama,y}
   }
   if(pulgar&&y<pulgar.y-.007){
     const dedo=punta(pulgar.rama)
     ramasLargas=Math.max(ramasLargas,partes.filter(g=>!g.includes(dedo)&&y-punta(g).y>.002).length)
   }
 }
 if(!pulgar||ramasLargas<2||ramasLargas>4)return
 const libres=nodos.filter(n=>!pulgar.rama.includes(n))
 const extremo=punta(pulgar.rama).y
 const u=centro(fila(pulgar.rama,pulgar.y,.004),pulgar.y)
 const v=centro(fila(pulgar.rama,extremo,.004),extremo)
 const raiz=mezcla(mano,u,.53)
 const dedos=[[raiz,u,mezcla(u,v,.54),v]]
 // Eje transversal de cada sección mediante la covarianza XZ.
 // Respetar continuidad al girar los dedos, sin ordenar por el eje global.
 let angulo
 const perfiles=[]
 for(let y=fin+.048;y>=fin+.002;y-=.002){
   const t=fila(libres,y,.0035)
   if(t.length<8)continue
   const x=media(t,'x'),z=media(t,'z')
   let xx=0,xz=0,zz=0
   for(const n of t){xx+=(n.x-x)**2;xz+=(n.x-x)*(n.z-z);zz+=(n.z-z)**2}
   const fase=Math.atan2(2*xz,zz-xx)*.5
   angulo=angulo===undefined?fase:angulo+Math.max(-.15,Math.min(.15,fase-angulo))
   const proy=n=>(n.x-x)*Math.sin(angulo)+(n.z-z)*Math.cos(angulo)
   const vals=t.map(proy),a=Math.max(...vals),b=Math.min(...vals)
   if(a-b<.022)continue
   const grupos=[0,1,2,3].map(i=>t.filter(n=>Math.abs((a-proy(n))/(a-b)*4-i-.5)<.59))
   if(grupos.every(g=>g.length>1))perfiles.push(grupos.map(g=>centro(g,y)))
 }
 if(perfiles.length<11)return
 for(let i=0;i<4;i++){
   const j=Math.round((perfiles.length-1)*[.89,1,.95,.77][i])
   dedos.push([0,.44,.76,1].map(t=>perfiles[Math.round(t*j)][i]))
 }
 if(dedos.some(d=>d.some((p,k)=>!p.every(Number.isFinite)||k&&p[0]-d[k-1][0]<.0015)))return
 return {dedos,ramasLargas}
}

export function explorarManos(p,h,{tri,raw},fit){
 if(!fit.bandas||tri.count>1800000)return
 const manos=[]
 for(const [k,lado] of lados.entries()){
   const s=k?-1:1,lista=new Map(),vertices=new Map()
   const estado={lado,ramasLargas:0,pulgar:false,articulada:false,riesgo:'sin bifurcación fiable'}
   manos.push(estado)
   for(let i=0;i<fit.bandas.length;i++)if(fit.bandas[i]===k+2){
     const x=p[3*i]*s/h,y=p[3*i+1]/h,z=p[3*i+2]/h
     const llave=x+'/'+y+'/'+z
     if(!lista.has(llave))lista.set(llave,{x,y,z,next:new Set()})
     vertices.set(i,lista.get(llave))
   }
   const punto=i=>vertices.get(raw.readUIntLE(tri.start+i*tri.stride,tri.size??4))
   for(let i=0;i<tri.count;i++){
     const a=punto(i),b=punto(i%3===2?i-2:i+1)
     if(a&&b&&a!==b){a.next.add(b);b.next.add(a)}
   }
   const [x,y,z]=fit.joints.find(j=>j.name===lado+'Hand').position
   const muneca=[-y/h,s*x/h,z/h]
   const m=estimar([...lista.values()],muneca)
   if(!m)continue
   const mano={lado,s,horizontal:false,muneca,dedos:m.dedos,cuenta:m.ramasLargas,pulgar:1,orientada:true}
   colocarDedos(fit,h,mano)
   fit.manos??=[]
   fit.manos.push(mano)
   Object.assign(estado,{ramasLargas:m.ramasLargas,pulgar:true,riesgo:'pendiente de flexión'})
 }
 return {manos,piel:{}}
}

// Regularización sobre la superficie de la ropa. Conductancia inversa
// al largo de la arista, con anclaje en cada sección de manga y muñeca.
export function regularPiel(p,h,{tri,raw},fit,{weights,indices},fusion=false){
 const clav=new Map(),alias=new Uint32Array(p.length/3),nodos=[]
 for(let i=0;i<alias.length;i++){
   alias[i]=i
   const y=p[3*i+1]/h
   if(y<(fusion?.25:.435)||y>.875)continue
   const k=p[3*i]+'/'+p[3*i+1]+'/'+p[3*i+2]
   if(!clav.has(k))clav.set(k,i)
   alias[i]=clav.get(k)
   if(alias[i]===i)nodos.push(i)
 }
 const ady=new Map(nodos.map(i=>[i,new Map()]))
 const id=i=>alias[raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)]
 for(let k=0;k<tri.count;k++){
   const a=id(k),b=id(k%3===2?k-2:k+1)
   if(!ady.has(a)||!ady.has(b)||a===b)continue
   const d=Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2])/h
   const c=1/Math.max(.00025,d)
   ady.get(a).set(b,c);ady.get(b).set(a,c)
 }
 const act=[],palmas=[]
 const bases=lados.map(l=>fit.joints.find(j=>j.name===l+'HandIndex1').position[1]/h)
 const pulgares=lados.map(l=>fit.joints.findIndex(j=>j.name===l+'HandThumb1'))
 for(const [i,vec] of ady){
   const y=p[3*i+1]/h
   const lado=fusion?-1:fit.bandas[i]-2
   const palma=lado>=0&&y<.506
   // El paso de la palma al pulgar puede truncarse en el dorso si la
   // distancia al eje estimado supera el radio del núcleo gaussiano.
   const grado=fusion?suave((y-.26)/.095)*suave((.86-y)/.058)*suave((Math.abs(p[3*i])/h-.03)/.035):palma?suave((y-bases[lado]+.005)/.012)*suave((.506-y)/.01):
     suave((y-.497)/.032)*suave((.86-y)/.058)
   if(!grado||!vec.size)continue
   if(palma){
     let distal=false
     for(let k=i*4;k<i*4+4;k++)if(indices[k]>pulgares[lado]&&indices[k]<=pulgares[lado]+2&&weights[k]>.24)distal=true
     if(distal)continue
   }
   const suma=[...vec.values()].reduce((s,w)=>s+w)
   const arcos=[...vec].map(([n,w])=>[n*4,.74*grado*w/suma])
   arcos.push([i*4,1-.74*grado])
   ;(palma?palmas:act).push([4*i,arcos])
 }
 const prev=weights.slice(),hue=indices.slice(),r=new Float64Array(fit.joints.length)
 const pasos=fusion?232:176
 for(let t=0;t<pasos;t++){
   prev.set(weights);hue.set(indices)
   for(const [a,arcos]of t<15?act.concat(palmas):act){
     const ks=[]
     for(const [b,w]of arcos)for(let k=b;k<b+4;k++)if(prev[k]){
       const id=hue[k]
       if(!r[id])ks.push(id)
       r[id]+=prev[k]*w
     }
     ks.sort((a,b)=>r[b]-r[a])
     let suma=0
     for(let k=0;k<4;k++)suma+=r[ks[k]]||0
     for(let k=0;k<4;k++){
       indices[a+k]=ks[k]??0
       weights[a+k]=(r[ks[k]]||0)/suma
     }
     for(const k of ks)r[k]=0
   }
 }
 for(let i=0;i<alias.length;i++)if(alias[i]!==i){
   indices.copyWithin(4*i,4*alias[i],4*alias[i]+4)
   weights.copyWithin(4*i,4*alias[i],4*alias[i]+4)
 }
 return {vertices:act.length,pasos,palmas:palmas.length,pasosPalma:fusion?0:15}
}
