// SPDX-License-Identifier: MIT
// Línea de la boca de un hocico cerrado. El surco entre los labios rodea la cara y termina bajo los
// ojos, así que se busca en un desarrollo del hocico: la columna avanza desde el centro hacia cada
// comisura y la fila es la altura. Se suman las dos mitades, porque un cráneo es simétrico.
import {project} from './face-view.js'

const recortar=(x,a,b)=>Math.max(a,Math.min(x,b))
export const paso=(a,b,x)=>{const t=recortar((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const mediana=a=>a.length?a.slice().sort((x,y)=>x-y)[a.length>>1]:NaN

// Plano sagital. Las pupilas y la nariz llegan con ruido de detector: se ajusta con la propia superficie.
export function simetria(g,{ojos,nariz,d}){
  const cx=(ojos[0][0]+ojos[1][0]+nariz[0])/3,alto=(ojos[0][1]+ojos[1][1])/2,zo=(ojos[0][2]+ojos[1][2])/2
  const span=3.4*d,top=alto+.9*d,v=project(g,{cx,top,span,rows:384,cols:384}),puntos=[]
  for(let j=2;j<382;j+=4)for(let i=2;i<382;i+=4){
    const p=v.point(i,j)
    if(p[2]>zo-.55*d&&p[1]<alto+.45*d&&p[1]>nariz[1]-1.1*d)puntos.push(p)
  }
  const o=[cx,nariz[1],nariz[2]]
  const coste=([x0,guino,ladeo])=>{
    // Normal del plano, girada en Y y en Z
    const n=[Math.cos(guino)*Math.cos(ladeo),Math.sin(ladeo),-Math.sin(guino)*Math.cos(ladeo)]
    let s=0,k=0
    for(const p of puntos){
      const t=2*((p[0]-o[0]-x0)*n[0]+(p[1]-o[1])*n[1]+(p[2]-o[2])*n[2])
      const x=p[0]-t*n[0],y=p[1]-t*n[1],z=p[2]-t*n[2]
      const i=Math.round((x-v.cx)*v.px+192),j=Math.round((v.top-y)*v.px)
      if(i<0||j<0||i>=384||j>=384)continue
      const e=v.z[j*384+i]-z
      s+=Math.min(.08*d,Number.isFinite(e)?Math.abs(e):.08*d);k++
    }
    return k>puntos.length*.5?s/k:Infinity
  }
  let mejor=[0,0,0],valor=coste(mejor)
  for(let x=-.2;x<=.2;x+=.01){const c=[x*d,0,0],e=coste(c);if(e<valor){valor=e;mejor=c}}
  for(let salto=[.02*d,.06,.06];salto[1]>.0015;salto=salto.map(x=>x/2))for(let cambio=true,r=0;cambio&&r<12;r++){
    cambio=false
    for(let k=0;k<3;k++)for(const s of [-1,1]){
      const c=mejor.slice();c[k]+=s*salto[k]
      if(Math.abs(c[1])>.3||Math.abs(c[2])>.3)continue
      const e=coste(c);if(e<valor-1e-9){valor=e;mejor=c;cambio=true}
    }
  }
  const [x0,guino,ladeo]=mejor
  return {origen:[o[0]+x0,o[1],o[2]],guino,ladeo,error:valor/d}
}

// Marco del hocico: x hacia el lado derecho de la imagen, b hacia arriba, a hacia delante.
export function marcoHocico({origen,guino,ladeo},cabeceo=0){
  const cg=Math.cos(guino),sg=Math.sin(guino),cl=Math.cos(ladeo),sl=Math.sin(ladeo),cc=Math.cos(cabeceo),sc=Math.sin(cabeceo)
  const X=[cg*cl,sl,-sg*cl],Z=[sg,0,cg]
  const Y=[Z[1]*X[2]-Z[2]*X[1],Z[2]*X[0]-Z[0]*X[2],Z[0]*X[1]-Z[1]*X[0]]
  const B=Y.map((y,k)=>cc*y+sc*Z[k]),A=Z.map((z,k)=>cc*z-sc*Y[k])
  const ejes=[X,B,A]
  return {origen,ejes,
    dentro:p=>{const q=[p[0]-origen[0],p[1]-origen[1],p[2]-origen[2]];return ejes.map(e=>e[0]*q[0]+e[1]*q[1]+e[2]*q[2])},
    fuera:q=>[0,1,2].map(k=>origen[k]+ejes[0][k]*q[0]+ejes[1][k]*q[1]+ejes[2][k]*q[2]),
    girar:q=>[0,1,2].map(k=>ejes[0][k]*q[0]+ejes[1][k]*q[1]+ejes[2][k]*q[2])}
}

// Muestras repartidas por área. Una malla de pocas caras mide lo mismo que un escaneo denso.
function muestrear({pos,tri,uv,map},M,caja,lado){
  const P=[],N=[],L=[],[lo,hi]=caja
  const luz=(U,V)=>{
    if(!map)return 128
    const x=Math.floor((U-Math.floor(U))*map.w),y=Math.floor((V-Math.floor(V))*map.h),k=3*(y*map.w+x)
    return .3*map.pixels[k]+.59*map.pixels[k+1]+.11*map.pixels[k+2]
  }
  for(let t=0;t<tri.length;t+=3){
    const v=[0,1,2].map(k=>M.dentro([pos[3*tri[t+k]],pos[3*tri[t+k]+1],pos[3*tri[t+k]+2]]))
    if([0,1,2].some(k=>Math.max(v[0][k],v[1][k],v[2][k])<lo[k]||Math.min(v[0][k],v[1][k],v[2][k])>hi[k]))continue
    const u=v[1].map((x,k)=>x-v[0][k]),w=v[2].map((x,k)=>x-v[0][k])
    const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],a=Math.hypot(...n)
    if(!(a>1e-14))continue
    const m=Math.min(60,Math.max(1,Math.ceil(Math.max(Math.hypot(...u),Math.hypot(...w),Math.hypot(...u.map((x,k)=>x-w[k])))/lado)))
    for(let i=0;i<m;i++)for(let j=0;j<m-i;j++)for(const c of i+j<m-1?[1/3,2/3]:[1/3]){
      const s=(i+c)/m,r=(j+c)/m,p=v[0].map((x,k)=>x+u[k]*s+w[k]*r)
      if([0,1,2].some(k=>p[k]<lo[k]||p[k]>hi[k]))continue
      P.push(p[0],p[1],p[2]);N.push(n[0]/a,n[1]/a,n[2]/a,a/(m*m))
      const l=1-s-r;L.push(luz(uv[2*tri[t]]*l+uv[2*tri[t+1]]*s+uv[2*tri[t+2]]*r,uv[2*tri[t]+1]*l+uv[2*tri[t+1]+1]*s+uv[2*tri[t+2]+1]*r))
    }
  }
  return {P:Float32Array.from(P),N:Float32Array.from(N),L:Float32Array.from(L),n:L.length}
}
export function rejilla(P,n,r){
  const celdas=new Map(),clave=(x,y,z)=>(x+512)*1048576+(y+512)*1024+z+512
  for(let i=0;i<n;i++){
    const k=clave(Math.floor(P[3*i]/r),Math.floor(P[3*i+1]/r),Math.floor(P[3*i+2]/r))
    const c=celdas.get(k);if(c)c.push(i);else celdas.set(k,[i])
  }
  return (x,y,z,f)=>{
    const a=Math.floor(x/r),b=Math.floor(y/r),c=Math.floor(z/r)
    for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(let k=-1;k<2;k++){
      const l=celdas.get(clave(a+i,b+j,c+k));if(!l)continue
      for(const q of l){const u=P[3*q]-x,v=P[3*q+1]-y,w=P[3*q+2]-z,e=u*u+v*v+w*w;if(e<r*r)f(q,u,v,w,e)}
    }
  }
}

// Pliegue: la piel vecina queda por delante del punto. Trazo: el punto es más oscuro que su entorno.
// Un bigote es fino: detrás de cada punto está enseguida su otra cara. No cuenta como piel.
function medirSurco(m,r){
  const {P,N,L,n}=m,cerca=rejilla(P,n,r),pliegue=new Float32Array(n),sombra=new Float32Array(n),suelo=new Float32Array(n),fino=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const nx=N[4*i],ny=N[4*i+1],nz=N[4*i+2]
    cerca(P[3*i],P[3*i+1],P[3*i+2],(q,u,v,w,e)=>{
      if(fino[i]||nx*N[4*q]+ny*N[4*q+1]+nz*N[4*q+2]>-.35)return
      const t=-(u*nx+v*ny+w*nz)
      if(t>.02*r&&t<.75*r&&e-t*t<.5*t*t)fino[i]=1
    })
  }
  for(let i=0;i<n;i++){
    if(fino[i])continue
    const nx=N[4*i],ny=N[4*i+1],nz=N[4*i+2]
    let s=0,h=0,l=0,m0=0,l0=0,x=0,y=0,z=0
    cerca(P[3*i],P[3*i+1],P[3*i+2],(q,u,v,w,e)=>{
      if(fino[q])return
      const a=N[4*q+3]
      s+=a;h+=a*(u*nx+v*ny+w*nz);l+=a*L[q];x+=a*N[4*q];y+=a*N[4*q+1];z+=a*N[4*q+2]
      if(e<.06*r*r){m0+=a;l0+=a*L[q]}
    })
    pliegue[i]=h/s/r;suelo[i]=-y/(Math.hypot(x,y,z)||1)
    const media=l/s;sombra[i]=(media-l0/m0)/Math.max(45,media)
  }
  return {pliegue,sombra,suelo,fino}
}

// La trufa: lo más adelantado entre los ojos y la boca.
export function puntaNasal(g,{ojos,boca,d}){
  const cx=(ojos[0][0]+ojos[1][0])/2,alto=(ojos[0][1]+ojos[1][1])/2,span=2*d
  const v=project(g,{cx,top:alto+.3*d,span,rows:256,cols:256})
  let mejor=null
  for(let j=0;j<256;j+=2)for(let i=0;i<256;i+=2){
    const p=v.point(i,j)
    if(p[1]<alto-.1*d&&p[1]>boca[1]+.12*d&&Math.abs(p[0]-boca[0])<.3*d&&p[2]>(mejor?.[2]??-Infinity))mejor=p
  }
  return mejor
}

export function trazarHocico(g,{ojos,boca,d}){
  const nariz=puntaNasal(g,{ojos,boca,d})
  if(!nariz)return null
  const plano=simetria(g,{ojos,nariz,d})
  const caida=Math.atan2((ojos[0][1]+ojos[1][1])/2-nariz[1],nariz[2]-(ojos[0][2]+ojos[1][2])/2)
  const M=marcoHocico(plano,Math.max(0,caida-.7))
  const o=ojos.map(M.dentro),ojo=[(Math.abs(o[0][0])+Math.abs(o[1][0]))/2,(o[0][1]+o[1][1])/2,(o[0][2]+o[1][2])/2]
  const nar=M.dentro(nariz),D=2*ojo[0]
  // Una cara plana no tiene hocico que abrir
  if(!(nar[2]-ojo[2]>.38*D))return null
  const caja=[[-1.05*D,nar[1]-1.15*D,ojo[2]-.85*D],[1.05*D,ojo[1]+.05*D,nar[2]+.45*D]]
  const m=muestrear(g,M,caja,.017*D),{P,n}=m,r=.062*D,{pliegue,sombra,suelo,fino}=medirSurco(m,r)
  const frente=[],anchos=[]
  for(let i=0;i<n;i++)if(!fino[i]&&Math.abs(P[3*i])<.12*D&&Math.abs(P[3*i+1]-nar[1])<.12*D)frente.push(P[3*i+2])
  frente.sort((x,y)=>x-y)
  const punta=frente.length?frente[Math.floor(frente.length*.97)]:nar[2]
  for(let i=0;i<n;i++)if(!fino[i]&&P[3*i+2]>punta-.62*D&&P[3*i+2]<punta-.3*D&&P[3*i+1]<nar[1]&&P[3*i+1]>nar[1]-.55*D)anchos.push(Math.abs(P[3*i]))
  anchos.sort((x,y)=>x-y)
  const semi=recortar(anchos.length?anchos[Math.floor(anchos.length*.75)]:.4*D,.16*D,.75*D),aF=punta-semi
  // Cada columna es un semiplano vertical que pasa por el eje de la cabeza, así el mentón cae debajo de
  // su labio aunque esté retrasado. Se numera por la distancia recorrida sobre el contorno del hocico.
  const cuarto=semi*Math.PI/2,h=.02*D,eje=ojo[2]-.8*D,k0=aF-eje
  // El segundo valor dice a qué parte del contorno llega el punto: el cuello queda muy por dentro.
  const contorno=(x,a)=>{
    const t=Math.atan2(Math.abs(x),a-eje),s=Math.sin(t),c=Math.cos(t),l=Math.hypot(x,a-eje)
    if(s>1e-6&&eje+semi*c/s<=aF)return [cuarto+aF-eje-semi*c/s,l*s/semi]
    const u=k0*c+Math.sqrt(Math.max(0,semi*semi-k0*k0*s*s))
    return [semi*Math.atan2(u*s,u*c-k0),l/u]
  }
  const C=Math.floor((cuarto+aF-ojo[2]+.75*D)/h),b0=caja[0][1],F=Math.ceil((nar[1]+.3*D-b0)/h)
  const S=[new Float32Array(C*F),new Float32Array(C*F)],Q=[new Int32Array(C*F).fill(-1),new Int32Array(C*F).fill(-1)]
  const celda=i=>{
    const [l,k]=contorno(P[3*i],P[3*i+2]),c=Math.round(l/h),f=Math.round((P[3*i+1]-b0)/h)
    return k<.6||c<0||c>=C||f<0||f>=F?-1:c*F+f
  }
  // La nariz y las fosas también son pliegues
  const libre=i=>!fino[i]&&!(P[3*i+1]>nar[1]-.16*D&&P[3*i+2]>punta-.45*D)
  // Profundidad habitual del surco: el valor más alto de cada columna, y de ellos el central
  const cimas=new Float32Array(C)
  for(let i=0;i<n;i++)if(libre(i)&&P[3*i+2]>ojo[2]){const q=celda(i);if(q>=0){const c=Math.floor(q/F);cimas[c]=Math.max(cimas[c],pliegue[i])}}
  const hondo=recortar(mediana([...cimas].filter(x=>x>0)),.03,.2)
  for(let i=0;i<n;i++){
    if(!libre(i))continue
    const q=celda(i);if(q<0)continue
    // La papada y el cuello también se pliegan, pero miran al suelo
    const e=(Math.min(1.25,Math.max(0,pliegue[i])/hondo)+.3*paso(.1,.5,sombra[i]))*(1-paso(.86,.98,suelo[i]))
    for(const l of Math.abs(P[3*i])<.012*D?[0,1]:[P[3*i]<0?0:1])if(e>S[l][q]){S[l][q]=e;Q[l][q]=i}
  }
  const bruto=new Float32Array(C*F),E=new Float32Array(C*F)
  for(let k=0;k<C*F;k++)bruto[k]=.5*(S[0][k]+S[1][k])+.5*Math.min(S[0][k],S[1][k])
  // Un surco es continuo. Los puntos sueltos (poros, raíces de bigote, ruido) pierden peso.
  for(let c=0;c<C;c++)for(let f=0;f<F;f++){
    if(!bruto[c*F+f])continue
    let linea=0
    for(let p=-5;p<=5;p++){
      let s=0,k=0
      for(let i=-4;i<=4;i++){
        const x=Math.abs(c+i),y=f+Math.round(i*p/2.5)
        if(x>=C||y<0||y>=F)continue
        s+=Math.min(1,Math.max(bruto[x*F+y],y?bruto[x*F+y-1]*.8:0,y<F-1?bruto[x*F+y+1]*.8:0));k++
      }
      linea=Math.max(linea,s/k)
    }
    E[c*F+f]=bruto[c*F+f]*(.15+.85*paso(.25,.7,linea))
  }
  const tramo=(p,q)=>{
    let s=Q[0][q]<0&&Q[1][q]<0?.085*D:0
    for(let l=0;l<2;l++){
      const i=Q[l][p],j=Q[l][q]
      if(i>=0&&j>=0)s=Math.max(s,Math.hypot(P[3*i]-P[3*j],P[3*i+1]-P[3*j+1],P[3*i+2]-P[3*j+2]))
    }
    return s/D
  }
  // Camino de mayor evidencia. El salto de altura por columna queda limitado y el arranque, cerca de la
  // boca que ya vio el detector.
  const salto=3,coste=new Float32Array(C*F).fill(-Infinity),de=new Int32Array(C*F),bm=M.dentro(boca)[1]
  for(let f=0;f<F;f++)coste[f]=E[f]-2*((b0+f*h-bm)/(.09*D))**2
  for(let c=1;c<C;c++)for(let f=0;f<F;f++){
    let v=-Infinity,k=f
    for(let q=Math.max(0,f-salto);q<=Math.min(F-1,f+salto);q++){
      const z=coste[(c-1)*F+q]-.09*(q-f)**2-Math.min(5,30*Math.max(0,tramo((c-1)*F+q,c*F+f)-.075))
      if(z>v){v=z;k=q}
    }
    coste[c*F+f]=v+E[c*F+f];de[c*F+f]=k
  }
  // La comisura cae bajo el ojo. Dentro de ese margen, el camino acaba donde el surco se pierde, se
  // empina o salta a otra superficie.
  const colDe=a=>a>aF?semi*Math.acos(recortar((a-aF)/semi,-1,1))/h:(cuarto+aF-a)/h
  const minimo=Math.floor(colDe(ojo[2]+.5*(punta-ojo[2]))),maximo=Math.min(C-2,Math.ceil(colDe(ojo[2]-.7*D)))
  const bajoElOjo=colDe(ojo[2]+.12*D)
  let mejor=-Infinity,camino=null
  for(let c=minimo;c<=maximo;c++)for(let f=0;f<F;f++){
    const v=coste[c*F+f]-.34*(c+1)
    if(v<=mejor)continue
    const l=[];for(let i=c,j=f;i>=0;i--){l.unshift([i,j]);j=de[i*F+j]}
    let fin=l.length,hueco=0
    for(let i=6;i<l.length;i++){
      const [x,y]=l[i],[u,w]=l[i-1]
      // Delante del ojo el surco puede borrarse un tramo y seguir después
      hueco=i>bajoElOjo&&E[x*F+y]<.2?hueco+1:0
      if(hueco>3||Math.abs(y-l[i-4][1])>8||tramo(u*F+w,x*F+y)>.12){fin=i-(hueco>3?hueco:Math.abs(y-l[i-4][1])>8?4:0);break}
    }
    if(fin<minimo)continue
    const z=coste[l[fin-1][0]*F+l[fin-1][1]]-.34*fin
    if(z>mejor){mejor=z;camino=l.slice(0,fin)}
  }
  if(!camino)return null
  // El final pierde el tramo donde el surco ya se ha desdibujado
  const claro=.35*mediana(camino.slice(0,minimo).map(([c,f])=>E[c*F+f]))
  while(camino.length>minimo+1&&camino.slice(-5).reduce((s,[c,f])=>s+E[c*F+f],0)<5*claro)camino.pop()
  // Una comisura que sube no vuelve a caer: eso ya es un pliegue de la mejilla
  let alta=camino.length-1
  for(let i=camino.length-2;i>=Math.max(minimo,camino.length-14);i--)if(camino[i][1]>camino[alta][1])alta=i
  if(camino[alta][1]-camino[alta-8][1]>0)camino.length=alta+1
  // Puntos de la piel, del centro a cada comisura, y su versión simétrica suavizada
  const punto=(l,[c,f])=>{const i=Q[l][c*F+f];return i<0?null:[P[3*i],P[3*i+1],P[3*i+2]]}
  const lados=[0,1].map(l=>camino.map(q=>punto(l,q)))
  const media=camino.map((_,i)=>{const [p,q]=[lados[0][i],lados[1][i]];return p&&q?[(q[0]-p[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2]:p?[-p[0],p[1],p[2]]:q})
  // Sin surco ni trazo pintado no hay línea que seguir
  const fuerza=mejor/camino.length+.34
  if(!(fuerza>.2)||!media[0])return null
  while(!media.at(-1))for(const l of [media,camino,...lados])l.pop()
  // Donde el surco se borra, la línea sigue recta entre los dos puntos que sí se ven
  for(let i=0;i<media.length;i++)if(!media[i]){
    let j=i;while(!media[j])j++
    const b=media[j],a=media[i-1]??b
    for(let k=i;k<j;k++)media[k]=a.map((v,c)=>v+(b[c]-v)*(k-i+1)/(j-i+1))
  }
  return {plano,M,D,ojo,nar,punta,semi,aF,cuarto,h,C,F,b0,E,S,Q,hondo,m,pliegue,sombra,fino,camino,lados,media,fuerza}
}
