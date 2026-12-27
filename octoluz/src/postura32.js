// SPDX-License-Identifier: MIT
// Reconstrucción de apoyos antes del ajuste de articulaciones. Se usa la
// conectividad de la malla, no el signo de X, para asignar el calzado.
const acotar=x=>Math.min(1,Math.max(0,x))
function peso(y,a,b){
 const s=acotar((y-a)/(b-a))
 return [(1-s)**2*(1+2*s),-6*s*(1-s)/(b-a)]
}
function limites(a,p=0){
 a.sort((x,y)=>x-y)
 const i=Math.floor(a.length*p),min=a[i],max=a[a.length-1-i]
 return {min,max,centro:(min+max)/2,ancho:max-min}
}
// Dos islas con trayecto continuo desde el pie hasta la caña. Soldar las
// costuras de textura para el análisis y omitir fragmentos del escaneado.
function segmentos(p,h,tri,base){
 const n=p.length/3,grupo=new Int32Array(n).fill(-1)
 function raiz(i){
   while(grupo[i]!==i){grupo[i]=grupo[grupo[i]];i=grupo[i]}
   return i
 }
 const une=(i,j)=>{i=raiz(i);j=raiz(j);grupo[Math.max(i,j)]=Math.min(i,j)}
 const altura=i=>p[i*3+1]/h
 const previos=new Map()
 for(const i of base){
   grupo[i]=i
   const clave=[0,1,2].map(j=>Math.round(p[3*i+j]*1e5/h)).join('/')
   if(previos.has(clave))une(i,previos.get(clave));else previos.set(clave,i)
 }
 const aristas=[]
 for(let j=0;j<tri.length;j+=3)for(let k=0;k<3;k++){
   const a=tri[j+k],b=tri[j+(k+1)%3],y=Math.max(altura(a),altura(b))
   if(y<.34)aristas.push([a,b,y])
 }
 aristas.sort((a,b)=>a[2]-b[2])
 let j=0,ultimo
 for(const y of [.18,.20,.225,.25,.275,.30,.32,.34]){
   while(j<aristas.length&&aristas[j][2]<y){
     const [a,b]=aristas[j++]
     une(a,b)
   }
   const partes=new Map()
   for(const i of base)if(altura(i)<y){
     const k=raiz(i)
     if(!partes.has(k))partes.set(k,{ids:[],min:y,max:0})
     const q=partes.get(k)
     q.ids.push(i);q.min=Math.min(q.min,altura(i));q.max=Math.max(q.max,altura(i))
   }
   const piernas=[...partes.values()].filter(q=>q.ids.length>=42&&q.min<.065&&q.max>y*.89)
   if(piernas.length===2)ultimo={piernas,y}
   else if(ultimo)break
 }
 return ultimo
}
// Buscar un plano de apoyo a partir de las muestras más bajas de la suela.
// Requerir anchura, rango longitudinal y un mínimo de puntos distintos.
function pie(p,h,g){
 const indices=g.ids.filter(i=>p[i*3+1]/h-g.min<.056)
 // Conservar la superficie inferior de un calzado con paredes verticales.
 const bajos=new Map()
 for(const i of indices){
   const clave=p[i*3]+','+p[i*3+2]
   if(!bajos.has(clave)||bajos.get(clave)[1]>p[i*3+1]/h)
     bajos.set(clave,Array.from(p.slice(3*i,3*i+3),x=>x/h))
 }
 const pts=[...bajos.values()]
 if(pts.length<10||pts.length>6000)return
 const x=limites(pts.map(a=>a[0])),z=limites(pts.map(a=>a[2]))
 if(x.ancho<.026||x.ancho>.152||z.ancho<.043||z.ancho>.213)return
 let plano
 for(let k=-22;k<=22;k++){
   const m=k*.02
   let c=Infinity
   for(const [x,y,z] of pts)c=Math.min(c,y-m*z)
   const contacto=pts.filter(([x,y,z])=>y-m*z-c<.0068)
   if(contacto.length<5)continue
   const u=limites(contacto.map(a=>a[0])),v=limites(contacto.map(a=>a[2]))
   if(u.ancho<.017||v.ancho<.036)continue
   const valor=v.ancho+.42*u.ancho-.022*Math.abs(m)+.001*Math.min(15,contacto.length)
   if(!plano||valor>plano.valor)plano={m,c,valor,n:contacto.length,x:u,z:v}
 }
 if(plano)return {...g,x,z,plano}
}
export function reconstruirPaso(p,h,n,tri){
 const base=[],tronco=[],rodilla=[],inferior=[]
 for(let k=0;k<p.length;k+=3){
   const y=p[k+1]/h
   if(y<.34)base.push(k/3)
   if(y>.46&&y<.625&&Math.abs(p[k])<.064*h)tronco.push(p[k+2]/h)
   if(y>.235&&y<.312)rodilla.push(p[k]/h)
   if(y<.079)inferior.push(k)
 }
 if(tronco.length<36||rodilla.length<25||inferior.length<30)return
 const torso=limites(tronco,.03)
 if(torso.ancho<.056||torso.ancho>.305)return
 // Reservar esta vía para pérdida real de apoyo en escaneos inclinados,
 // piernas cruzadas o una zancada que sobrepasa el apoyo ordinario.
 const arco=limites(inferior.map(k=>p[k+2]/h))
 if(Math.abs(torso.centro-arco.centro)<.098&&arco.ancho<.29&&
   [-1,1].every(s=>inferior.some(k=>p[k]*s>.025*h&&p[k+1]<.014*h)))return
 const seccion=segmentos(p,h,tri,base)
 if(!seccion)return
 const pies=seccion.piernas.map(g=>pie(p,h,g))
 if(!pies.every(Boolean))return
 pies.sort((a,b)=>a.x.centro-b.x.centro)
 const [a,b]=pies
 const desfase=Math.abs(a.z.centro-b.z.centro)
 // Dos suelas largas con extremos ya distinguibles se dejan en manos
 // del ajuste de pendiente convencional mientras no haya paso cruzado.
 if(Math.min(a.z.ancho,b.z.ancho)>.096&&desfase<.176&&
   a.x.centro<-.022&&b.x.centro>.022&&Math.max(a.min,b.min)<.018)return
 const distancia=torso.centro-(a.plano.z.centro+b.plano.z.centro)/2
 if(Math.abs(distancia)>.235||desfase>.34)return
 if(Math.abs(distancia)<.115&&desfase<.176&&a.min<.018&&b.min<.018)return
 const desv=limites(rodilla,.035)
 const dx=desv.min<-.015&&desv.max>.015?0:-desv.centro
 if(Math.abs(dx)>.103)return
 // Corrección común de la inclinación con caída hacia la pelvis. La
 // componente diferencial se extingue antes de la unión de ambas piernas.
 const dz=distancia
 const destino=new Int8Array(p.length/3).fill(-1),ajustes=[]
 for(const [lado,g] of pies.entries()){
   const signo=lado?1:-1
   const x=signo*Math.max(.063,g.x.ancho*.5+.019)
   g.dx=x-g.x.centro-dx;g.dz=torso.centro-g.plano.z.centro-dz
   if(Math.hypot(g.dx,g.dz)>.194)return
   for(const i of g.ids)destino[i]=lado
   ajustes.push({lado:signo===1?'Left':'Right',vertices:g.ids.length,
     lateral:(g.dx+dx)*h,profundidad:(g.dz+dz)*h,vertical:-g.min*h,
     pendiente:g.plano.m,muestras:g.plano.n})
 }
 const destinoP=p.slice(),destinoN=n?.slice()
 let desplazamiento=0
 for(let i=0;i<destino.length;i++){
   const k=i*3,y=p[k+1]/h
   if(y>=.498)continue
   const [f,d]=peso(y,.068,.498),g=pies[destino[i]]
   let X=dx*f,Z=dz*f,Xy=dx*d,Zy=dz*d,Y=y,Yz=0,Yy=1
   if(g){
     const [t,D]=peso(y,g.min+.051,seccion.y-.018)
     X+=g.dx*t;Z+=g.dz*t;Xy+=g.dx*D;Zy+=g.dz*D
     const {m,c}=g.plano
     const [v,u]=peso(y,g.min+.055,Math.min(seccion.y-.018,g.min+.171))
     const plano=m*p[k+2]/h+c
     Y=y-plano*v;Yz=-m*v;Yy=1-plano*u
     if(Y< -1e-6||Yy-Zy*Yz<.24)return
     Y=Math.max(0,Y)
     const [r,dr]=peso(Y,.0068,.032)
     const s=1-.86*r,der=s-.86*Y*dr
     Y*=s;Yy*=der;Yz*=der
   }
   desplazamiento=Math.max(desplazamiento,Math.hypot(X,Z,Y-y))
   destinoP[k]+=X*h;destinoP[k+1]=Y*h;destinoP[k+2]+=Z*h
   if(n){
      const vx=n[k],vy=(n[k+1]-vx*Xy-n[k+2]*Zy)/(Yy-Yz*Zy),vz=n[k+2]-vy*Yz
      const l=Math.hypot(vx,vy,vz)||1
      destinoN[k]=vx/l;destinoN[k+1]=vy/l;destinoN[k+2]=vz/l
   }
 }
 if(desplazamiento>.36)return
 let menor=1,mayor=1
 for(let k=0;k<tri.length;k++){
   const a=tri[k]*3,b=tri[k%3===2?k-2:k+1]*3
   const largo=v=>Math.hypot(v[a]-v[b],v[a+1]-v[b+1],v[a+2]-v[b+2])
   const previo=largo(p)
   if(previo<.0001*h)continue
   const razon=largo(destinoP)/previo
   menor=Math.min(menor,razon);mayor=Math.max(mayor,razon)
 }
 if(!(menor>.09&&mayor<3.2))return
 for(let k=0;k<p.length;k++){p[k]=destinoP[k];if(n)n[k]=destinoN[k]}
 return {metodo:'apoyos por secciones y plano de suela',corte:seccion.y,ajustes,
   desplazamientoMax:desplazamiento*h,menor,mayor,centroRodillas:dx*h,centroTorso:torso.centro*h}
}
