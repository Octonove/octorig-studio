// SPDX-License-Identifier: MIT
// Las capturas con las manos bajas pueden incluir una manga que continúa
// hasta el pantalón, o una bolsa completamente independiente de la pelvis.
// Distinguir las dos situaciones recorriendo aristas, no la distancia al eje.
const lados=['Left','Right']
function curva(a,b,t){
 const s=Math.max(0,Math.min(1,(t-a)/(b-a)))
 return s*s*(3-2*s)
}
const mezclar=(a,b,t)=>a+(b-a)*t

// Soldar únicamente duplicados exactos de una posición (costuras UV).
// Una discontinuidad de los pesos no demuestra por sí sola que exista una
// mano. Requerir una componente que termine cerca del muñón, nunca en el pie.
export function ramasBajas(p,h,t,munecas,nivel){
 const n=p.length/3,rep=new Int32Array(n),tabla=new Map()
 for(let i=0;i<n;i++){
   rep[i]=i
   if(p[3*i+1]>h*nivel)continue
   const clave=p[i*3]+'/'+p[i*3+1]+'/'+p[i*3+2]
   if(tabla.has(clave))rep[i]=tabla.get(clave)
   else tabla.set(clave,i)
 }
 const raiz=i=>{
  while(rep[i]!==i){rep[i]=rep[rep[i]];i=rep[i]}
  return i
 }
 for(let k=0;k<t.length;k++){
  const i=t[k],j=t[k%3===2?k-2:k+1]
  if(p[3*i+1]>nivel*h||p[3*j+1]>nivel*h)continue
  const a=raiz(i),b=raiz(j)
  if(a!==b)rep[b]=a
 }
 const grupos=new Map()
 for(const i of tabla.values()){
  const m=raiz(i)
  if(!grupos.has(m))grupos.set(m,{id:m,n:0,x:0,min:Infinity,max:-Infinity,cerca:[Infinity,Infinity]})
  const g=grupos.get(m),x=p[i*3]/h,y=p[i*3+1]/h,z=p[i*3+2]/h
  g.n++;g.x+=x;g.min=Math.min(y,g.min);g.max=Math.max(y,g.max)
  for(let l=0;l<2;l++){
   const [u,v,w]=munecas[l]
   g.cerca[l]=Math.min(g.cerca[l],Math.hypot(x-u,y-v,z-w))
  }
 }
 const gruposBajos=[...grupos.values()]
 const candidatos=munecas.map((m,l)=>gruposBajos.filter(g=>
   g.n>=50&&g.x*(l?-1:1)/g.n>.054&&g.min>.265&&g.min<m[1]+.01&&g.max>nivel-.052&&
   g.max-g.min>.078&&g.cerca[l]<.069).sort((a,b)=>a.cerca[l]-b.cerca[l])[0])
 const rama=new Uint8Array(n)
 for(let i=0;i<n;i++){
  const j=raiz(i)
  for(let l=0;l<2;l++)if(candidatos[l]?.id===j)rama[i]=l+1
 }
 return {nivel,rama,componentes:candidatos.map((g,i)=>g?{lado:lados[i],nodos:g.n,distancia:g.cerca[i]}:null)}
}

export function separarSuperficies(p,h,{tri,raw},fit,{indices,weights,metrics}){
 if(fit.pose!=='vertical'||fit.manos?.length||metrics.passive?.length!==30||
    !tri?.count||tri.count>1800000||p.length>900000)return
 const id=Object.fromEntries(fit.joints.map((a,i)=>[a.name,i]))
 const punto=n=>fit.joints[id[n]]?.position.map(x=>x/h)
 const manos=lados.map(l=>punto(l+'Hand')),codos=lados.map(l=>punto(l+'ForeArm')),brazos=lados.map(l=>punto(l+'Arm'))
 const torso=['Hips','Spine','Spine1','Spine2','Neck','Head'].map(n=>id[n])
 const piernas=lados.map(l=>id[l+'UpLeg'])
 const cadenas=lados.map(l=>['Hand','ForeArm','Arm','Shoulder'].map(n=>id[l+n]))
 if([...torso,...piernas,...cadenas.flat()].some(k=>k===undefined))return
 if(!manos.every(([x,y],l)=>x*(l?-1:1)>.07&&y>.36&&y<.615&&codos[l][1]>y+.074&&brazos[l][1]>codos[l][1]+.09))return
 const n=p.length/3,t=new Uint32Array(tri.count),tipo=new Uint8Array(fit.joints.length)
 for(let k=0;k<t.length;k++)t[k]=raw.readUIntLE(tri.start+k*tri.stride,tri.size??4)
 for(let l=0;l<2;l++)for(const j of cadenas[l])tipo[j]=l+1
 function medir(){
   const nivel=new Float64Array(n)
   for(let i=0;i<n;i++)for(let k=4*i;k<4*i+4;k++)
    if(tipo[indices[k]])nivel[i]+=weights[k]*(tipo[indices[k]]===1?1:-1)
   let pico=0,bruscas=0
   for(let k=0;k<t.length;k++){
     const a=t[k],b=t[k%3===2?k-2:k+1],delta=Math.abs(nivel[a]-nivel[b])
     if(!delta)continue
     const largo=Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2])/h
     if(largo<.00005)continue
     pico=Math.max(pico,delta/largo)
     if(delta/largo>75)bruscas++
   }
   return {pico,bruscas}
 }
 const antes=medir()
 // Un par de incidencias aisladas puede provenir de una sola arista
 // diminuta del escáner. Exigir un grupo o un gradiente severo.
 if(antes.bruscas<6&&antes.pico<110)return
 const techo=Math.min(...brazos.map(a=>a[1]))-.09
 const superior=ramasBajas(p,h,t,manos,techo)
 const inferior=ramasBajas(p,h,t,manos,techo-.055)
 const corta=lados.some((_,l)=>!superior.componentes[l]&&!inferior.componentes[l])?
    ramasBajas(p,h,t,manos,techo-.104):inferior
 const elegidas=lados.map((_,l)=>superior.componentes[l]?superior:inferior.componentes[l]?inferior:corta)
 const ramas=elegidas.map((x,l)=>x.componentes[l])
 const alto=Math.min(...brazos.map(a=>a[1]))
 const alturas=[.505,.59,.655,alto-.015,punto('Neck')[1]-.008,punto('Head')[1]+.007]
 if(alturas.some((v,i)=>!Number.isFinite(v)||i&&v<=alturas[i-1]))return
 const cotas=manos.map((m,l)=>[Math.max(.465,m[1]-.013),m[1]+.082,codos[l][1]+.057,brazos[l][1]+.035])
 if(cotas.some(c=>c[1]<=c[0]))return
 const anterior=indices.slice(),previo=weights.slice()
 function mezclarCadena(k,cadena,alturas,y,peso){
   let j=1
   while(j<alturas.length-1&&y>alturas[j])j++
   const q=curva(alturas[j-1],alturas[j],y)
   indices[k]=cadena[j-1];weights[k]=peso*(1-q)
   indices[k+1]=cadena[j];weights[k+1]=peso*q
 }
 const dominantes=[0,0]
 for(let i=0;i<n;i++){
   const x=p[i*3]/h,y=p[i*3+1]/h,l=x>0?0:1,k=4*i
   if(y<=.27)continue
   const c=codos[l],b=brazos[l],m=manos[l],u=Math.abs(x)
   const raiz=curva(c[1],b[1],y)
   const borde=mezclar(Math.max(.074,Math.abs(c[0])*.65),Math.max(.038,Math.abs(b[0])*.57),raiz)
   const radio=Math.min(borde,.09-.05*raiz)
   let q=curva(borde-radio,borde+radio,u)*curva(.33,Math.max(.465,m[1]+.008),y)*
       (1-curva(b[1]+.008,b[1]+.068,y))
   const grafo=elegidas[l]
   if(ramas[l]){
     // La influencia del componente desaparece al llegar al corte de axila.
     const mezcla=(1-curva(grafo.nivel-.112,grafo.nivel,y))*curva(0,.045,u)
     q=mezclar(q,grafo.rama[i]===l+1?1:0,mezcla)
   }else q*=.68+.32*curva(m[1],c[1],y)
   if(y<.465){
     let a=0,d=0,izq=0,der=0
     for(let j=k;j<k+4;j++){
       if(indices[j]===piernas[0]||indices[j]===id.LeftLeg)a+=weights[j]
       if(indices[j]===piernas[1]||indices[j]===id.RightLeg)d+=weights[j]
       if(indices[j]===id.LeftLeg)izq+=weights[j]
       if(indices[j]===id.RightLeg)der+=weights[j]
     }
     const bilateral=curva(-.09,.09,x)
     const izquierda=mezclar(a+d>0?a/(a+d):bilateral,bilateral,curva(.30,.375,y))
     if(y<.33){
       const resto=(1-curva(.27,.33,y))/(a+d||1)
       const a0=Math.min(izq*resto,izquierda),a1=Math.min(der*resto,1-izquierda)
       indices[k]=piernas[0];weights[k]=izquierda-a0
       indices[k+1]=piernas[1];weights[k+1]=1-izquierda-a1
       indices[k+2]=id.LeftLeg;weights[k+2]=a0
       indices[k+3]=id.RightLeg;weights[k+3]=a1
       continue
     }
     const pelvis=curva(.33,.465,y)
     indices[k]=piernas[0];weights[k]=izquierda*(1-q)*(1-pelvis)
     indices[k+1]=piernas[1];weights[k+1]=(1-izquierda)*(1-q)*(1-pelvis)
     indices[k+2]=id.Hips;weights[k+2]=pelvis*(1-q)
     indices[k+3]=cadenas[l][0];weights[k+3]=q
   }else{
     mezclarCadena(k,torso,alturas,y,1-q)
     mezclarCadena(k+2,cadenas[l],cotas[l],y,q)
   }
   let mayor=k
   for(let j=k+1;j<k+4;j++)if(weights[j]>weights[mayor])mayor=j
   if(indices[mayor]===cadenas[l][0])dominantes[l]++
 }
 const despues=medir()
 const rechazo=despues.pico>=antes.pico||dominantes.some(n=>n<12)
 if(rechazo){indices.set(anterior);weights.set(previo)}
 return {metodo:'ramas por conectividad bajo la axila',antes,despues,dominantes,ramas,rechazo}
}
