// SPDX-License-Identifier: MIT
// Remodelado de bocas con dos ramas y de labios seccionados por OctoLuz.
import {abrirGLB,verificar} from './face-glb.js'
import {islas} from './body-islands.js'
const sat=v=>Math.max(0,Math.min(1,v))
function rampa(x){const t=sat(x);return t*t*(3-2*t)}
function leerForma(bytes,doc,id,n){
 const a=doc.accessors[id],sp=a?.sparse,out=new Map()
 verificar(a?.type==='VEC3'&&a.componentType===5126&&a.count===n&&a.bufferView==null,'Se requiere una forma dispersa de posición')
 if(!sp)return out
 function datos(q,C,len){
   const b=doc.bufferViews[q.bufferView],base=28+bytes.readUInt32LE(12),p=q.byteOffset??0,t=b?.byteOffset??0
   verificar(b?.buffer===0&&[p,t,len].every(x=>Number.isSafeInteger(x)&&x>=0)&&
     p+len*C.BYTES_PER_ELEMENT<=b.byteLength&&base+t+b.byteLength<=bytes.length,'Índice de forma fuera de la malla')
   return new C(bytes.buffer,bytes.byteOffset+base+t+p,len)
 }
 verificar(sp.indices.componentType===5125&&sp.count<=n,'Formato de forma incompatible')
 const ids=datos(sp.indices,Uint32Array,sp.count),delta=datos(sp.values,Float32Array,sp.count*3)
 for(let k=0;k<sp.count;k++){
  verificar(ids[k]<n&&(!k||ids[k]>ids[k-1]),'Índice disperso inválido')
  out.set(ids[k],Array.from(delta.subarray(3*k,3*k+3)))
 }
 return out
}
function sustituir(io,id,n,d){
 io.forma(n,new Map([...d].sort((a,b)=>a[0]-b[0])))
 io.doc.accessors[id]=io.doc.accessors.pop()
}
// Conservar el perfil de cada tira al llevar la mucosa hasta la piel.
// En la unión coinciden posición, huesos y todos los gestos, también entre claves.
function coser(io,b,p,dst,formas){
 const anclas=p?.extras?.anclajes
 verificar(anclas?.length&&p.targets?.length===formas.length,'Faltan anclajes del interior')
 const pos=io.leer(p.attributes.POSITION,'VEC3').slice(),n=pos.length/3,delta=new Map()
 const piel=['JOINTS_0','WEIGHTS_0'].map(k=>[k,io.leer(p.attributes[k],'VEC4',[5121,5123,5126]).slice()])
 const gestos=p.targets.map(t=>leerForma(b,io.doc,t.POSITION,n)),xyz=[0,1,2]
 for(const [k,u,t] of anclas){
  verificar(Number.isInteger(k)&&k>=0&&k<n&&Number.isInteger(u)&&u>=0&&u<dst.POSITION.length/3&&t>=0&&t<=1,'Anclaje oral inválido')
  if(t===1)delta.set(u,xyz.map(j=>dst.POSITION[3*u+j]-pos[3*k+j]))
 }
 for(const [k,u,t] of anclas){
  const d=delta.get(u)
  verificar(d,'Falta el extremo de una tira interior')
  for(const j of xyz)pos[3*k+j]+=d[j]*t**3
  if(t===1)for(const [nombre,v] of piel)v.set(dst[nombre].subarray(4*u,4*u+4),4*k)
  for(const [l,f] of gestos.entries()){
   const a=f.get(k),z=formas[l].get(u)
   if(!a&&!z)continue
   const cambio=xyz.map(j=>(a?.[j]??0)*(1-t**4)+(z?.[j]??0)*t**4)
   if(cambio.some(x=>x!==0))f.set(k,cambio)
   else f.delete(k)
  }
 }
 for(const [k,v] of piel){
  // Misma representación del índice dentro y fuera al transferir los pesos.
  const adaptado=new dst[k].constructor(v)
  verificar(adaptado.every((x,i)=>x===v[i]),'El índice de hueso no cabe en la piel exterior')
  io.atributo(adaptado,'VEC4',{target:34962,sustituir:p.attributes[k]})
 }
 io.atributo(pos,'VEC3',{rango:true,target:34962,sustituir:p.attributes.POSITION})
 for(const [k,f] of gestos.entries())sustituir(io,p.targets[k].POSITION,n,f)
 return delta.size
}
// Refinar aristas vecinas compartiendo el punto medio. Las costuras UV mantienen
// sus dos representaciones. La clasificación anatómica precede a la subdivisión.
function refinar(io,p,arrays,formas,tri,region,ancho){
 const n=arrays.POSITION.length/3,pares=new Map(),nuevo=[],geom=arrays.POSITION
 const clave=(a,b)=>Math.min(a,b)*n+Math.max(a,b)
 const comp={POSITION:3,NORMAL:3,TEXCOORD_0:2,COLOR_0:3,JOINTS_0:4,WEIGHTS_0:4}
 verificar(Object.keys(p.attributes).every(k=>comp[k])&&p.targets.every(t=>Object.keys(t).length===1),'Atributo extra sin interpolación')
 for(let j=0;j<tri.length;j+=3)for(let k=0;k<3;k++){
   const a=tri[j+k],b=tri[j+(k+1)%3]
   if(!region(a)||!region(b))continue
   const l=Math.hypot(...[0,1,2].map(k=>geom[3*a+k]-geom[3*b+k]))
   if(l<ancho*.015||l>ancho*.31)continue
   if([0,1,2].reduce((s,k)=>s+arrays.NORMAL[3*a+k]*arrays.NORMAL[3*b+k],0)<-.9)continue
   const id=clave(a,b)
   if(!pares.has(id))pares.set(id,[n+pares.size,a,b])
 }
 verificar(pares.size<14000,'Densidad excesiva')
 const total=n+pares.size
 const dst={}
 for(const [k,dim]of Object.entries(comp)){
  const a=arrays[k];verificar(a?.length===dim*n,'Atributos de piel incompletos')
  dst[k]=new a.constructor(total*dim);dst[k].set(a)
 }
 for(const [i,a,b]of pares.values()){
  for(const k of ['POSITION','NORMAL','TEXCOORD_0','COLOR_0']){
    const d=comp[k],f=dst[k]
    for(let j=0;j<d;j++)f[i*d+j]=(f[a*d+j]+f[b*d+j])/2
    if(k==='NORMAL'){
     const l=Math.hypot(...f.subarray(i*3,i*3+3))
     verificar(l>.1,'Normales opuestas en labio')
     for(let j=0;j<3;j++)f[i*3+j]/=l
    }
  }
  const pesos=new Map(),J=dst.JOINTS_0,W=dst.WEIGHTS_0
  for(const v of [a,b])for(let u=4*v;u<4*v+4;u++)if(W[u]>0)pesos.set(J[u],(pesos.get(J[u])||0)+W[u])
  const asignar=[...pesos].sort((x,y)=>y[1]-x[1]).slice(0,4)
  const suma=asignar.reduce((t,e)=>t+e[1],0)
  verificar(suma>0,'Falta influencia en una arista')
  asignar.forEach(([h,w],j)=>{J[i*4+j]=h;W[i*4+j]=w/suma})
  for(const f of formas){
   const u=f.get(a),v=f.get(b)
   if(u||v)f.set(i,[0,1,2].map(k=>((u?.[k]||0)+(v?.[k]||0))*.5))
  }
 }
 for(let j=0;j<tri.length;j+=3){
  const v=[tri[j],tri[j+1],tri[j+2]],c=v.map((a,k)=>pares.get(clave(a,v[(k+1)%3]))?.[0])
  const num=c.filter(x=>x!=null).length
  if(!num){nuevo.push(...v);continue}
  const k=num===2?(c.findIndex(x=>x==null)+1)%3:c.findIndex(x=>x!=null)
  const [a,b,d]=[0,1,2].map(t=>v[(k+t)%3]),[u,z,h]=[0,1,2].map(t=>c[(k+t)%3])
  if(num===1)nuevo.push(a,u,d,u,b,d)
  else if(num===2)nuevo.push(a,u,d,u,b,z,u,z,d)
  else nuevo.push(a,u,h,u,b,z,h,z,d,h,u,z)
 }
 return {dst,indices:new Uint32Array(nuevo),total,pares}
}
function localizar(pos,tri,centro,w){
 const [x,y,z]=centro,propias=islas(pos,tri,1).filter(t=>t.ids.length>=4).sort((a,b)=>b.ids.length-a.ids.length)
 if(!propias.length)return
 const cuerpo=new Set(propias[0].ids)
 for(const corte of [.66,.52,.39,.27]){
  const t=[]
  for(let j=0;j<tri.length;j+=3){
   if(!cuerpo.has(tri[j])||[0,1,2].some(k=>pos[3*tri[j+k]+2]<z-w*corte))continue
   t.push(tri[j],tri[j+1],tri[j+2])
  }
  const ramas=islas(pos,t,1).filter(q=>q.ids.length>=12&&q.max[2]>z-.08*w&&Math.abs(q.centro[0]-x)<.35*w)
  const inferior=ramas.filter(q=>q.min[1]<y-.06*w&&q.max[1]<y+.3*w&&q.max[2]<z+.3*w)
  const superior=ramas.filter(q=>q.max[1]>y+.26*w&&q.min[1]<y+.22*w&&q.max[2]>z)
  if(inferior.length===1&&superior.length===1&&inferior[0]!==superior[0])return {propias,corte,abajo:new Set(inferior[0].ids),arriba:new Set(superior[0].ids)}
 }
}
// Únicamente sobre la copia final del rig. Nunca toma decisiones a partir del
// nombre del personaje, del idioma ni del número de fotograma.
export function hocico34(bytes,report){
 const c=report?.cara
 if(report?.perfil!=='cuadrupedo'||c?.anatomy?.mouths?.length!==1)return bytes
 const b=Buffer.from(bytes),io=abrirGLB(b),{doc,leer}=io,m=doc.meshes[0]
 if(!m?.extras?.fauna33||m.extras.hocico34)return bytes
 const p=m.primitives[0],a=p.attributes,nom=m.extras.targetNames
 const oral=c.oral?.[0],natural=oral?.metodo==='arcadas originales'
 if(!natural&&oral?.metodo!=='arcadas/1')return bytes
 const labio=c.anatomy.mouths[0],guia=report.consulta?.[2]
 const centro=guia?.destino??labio.center,w=guia?.ancho??labio.width
 if(!centro?.every(Number.isFinite)||!(w>0&&w<.8))return bytes
 const [cx,cy,cz]=centro
 const arrays=Object.fromEntries(Object.entries(a).map(([k,id])=>[k,leer(id,doc.accessors[id].type,[5121,5123,5126])]))
 const pos=arrays.POSITION,n=pos.length/3,tri=leer(p.indices,'SCALAR',[5123,5125])
 const ramas=natural?localizar(pos,tri,centro,w):null
 if(natural&&!ramas)return bytes
 const formas=p.targets.map(t=>leerForma(b,doc,t.POSITION,n))
 const [ap,arco,red,ancho]=['Apertura1','ArcoMandibula1','Redondeo1','Estirar'].map(k=>formas[nom.indexOf(k)])
 if(!ap||!arco||!red||!ancho)return bytes
 const region=i=>Math.abs(pos[3*i]-cx)<w*.63&&Math.abs(pos[3*i+1]-cy)<w*.28&&pos[3*i+2]>cz-.49*w&&(natural?(ramas.abajo.has(i)||ramas.arriba.has(i)):ap.has(i))
 const {dst,indices,total,pares}=refinar(io,p,arrays,formas,tri,region,w)
 const q=dst.POSITION,info={metodo:natural?'ramas articuladas':'borde seccionado',nuevos:total-n,centro,ancho:w}
 if(natural){
  const {abajo,arriba,corte,propias}=ramas
  for(const [i,a,b] of pares.values()){
   if(abajo.has(a)&&abajo.has(b))abajo.add(i)
   if(arriba.has(a)&&arriba.has(b))arriba.add(i)
  }
  const encaje=(ids,s)=>[...ids].filter(i=>Math.abs(q[i*3]-cx)<w*.16&&q[i*3+2]>cz-.08*w)
    .reduce((a,i)=>s*q[3*i+1]>s*a?q[3*i+1]:a,-s*Infinity)
  const sup=encaje(arriba,-1),inf=encaje(abajo,1)
  if(!Number.isFinite(sup-inf)||Math.abs(sup-inf)>w*.19)return bytes
  const cerrar=Math.min(.071*w,Math.max(0,sup-inf+.004*w))
  const ejeZ=cz-corte*w,ejeY=cy+.18*w
  const giro=.38
  Object.assign(info,{sup,inf,cerrar,corte,ejeZ,ejeY,giro,mandibula:abajo.size})
  // Girar la pieza como una unidad a partir de la bisagra. La raíz de la rama
  // se funde con el cuello. Mantener el puente nasal en el marco craneal.
  const rotar=(i,peso)=>{
   const z=q[3*i+2]-ejeZ,y=q[3*i+1]-ejeY
   const mover=t=>[0,peso*(y*(Math.cos(t)-1)-z*Math.sin(t)),peso*(z*(Math.cos(t)-1)+y*Math.sin(t))]
   const g=mover(giro)
   ap.set(i,g);arco.set(i,mover(giro/2).map((u,k)=>u-g[k]/2))
  }
  for(const i of abajo){
   const x=(q[3*i]-cx)/w,z=(q[3*i+2]-cz)/w,y=(q[3*i+1]-cy)/w
   const peso=rampa((z+corte)/.29),borde=rampa((z+.32)/.3)*rampa((y+.22)/.17)
   q[3*i+1]+=cerrar*borde
   q[3*i+2]+=w*.018*borde
   rotar(i,peso)
   red.set(i,[-x*w*.13*borde,0,w*.041*borde])
   ancho.set(i,[x*w*.10*borde,0,0])
  }
  for(const i of arriba){
   const x=(q[3*i]-cx)/w,z=(q[3*i+2]-cz)/w,y=(q[3*i+1]-cy)/w
   const lab=rampa((z+.36)/.31)*rampa((.25-y)/.15)*rampa((.54-Math.abs(x))/.28)
   ap.set(i,[0,.034*w*lab,0]);arco.delete(i)
   red.set(i,[-x*w*.12*lab,-.009*w*lab,w*.049*lab])
   ancho.set(i,[x*w*.095*lab,0,0])
  }
  // Comparar las alturas en la misma columna de tejido. El contorno de
  // un hocico inclinado tiene extremos a profundidades diferentes.
  const inferior=new Set(abajo),lateral=u=>rampa((.39-Math.abs(q[3*u]-cx)/w)/.22)
  const tejido=i=>lateral(i)*rampa(((q[3*i+2]-cz)/w+.26)/.22)*rampa((.26-Math.abs(q[3*i+1]-cy)/w)/.21)
  function superficie(ids,signo){
   const f=[]
   for(let j=0;j<indices.length;j+=3){
    const a=indices[j],b=indices[j+1],c=indices[j+2]
    if(!ids.has(a)||!ids.has(b)||!ids.has(c)||![a,b,c].some(v=>tejido(v)>0))continue
    f.push([a,b,c])
   }
   return (x,z)=>{
    let v=-Infinity
    for(const [a,b,c] of f){
     const u=q[3*b]-q[3*a],s=q[3*b+2]-q[3*a+2],h=q[3*c]-q[3*a],k=q[3*c+2]-q[3*a+2]
     const det=u*k-s*h
     if(Math.abs(det)<1e-14)continue
     const X=x-q[3*a],Z=z-q[3*a+2],l=(X*k-Z*h)/det,m=(Z*u-X*s)/det
     if(l<0||m<0||l+m>1)continue
     v=Math.max(v,signo*((1-l-m)*q[3*a+1]+l*q[3*b+1]+m*q[3*c+1]))
    }
    return v*signo
   }
  }
  const bajos=superficie(inferior,1),altos=superficie(arriba,-1)
  let holgura=Infinity,medidas=0
  for(let ix=-14;ix<=14;ix++)for(let iz=-11;iz<=5;iz++){
   const x=cx+ix*w*.014,z=cz+iz*w*.012
   const d=altos(x,z)-bajos(x,z)
   if(Number.isFinite(d)){holgura=Math.min(holgura,d);medidas++}
  }
  const ajuste=medidas>=60&&holgura>0&&holgura<.12*w?Math.max(0,holgura-.002*w):0
  if(ajuste)for(const conjunto of [abajo,arriba])for(const i of conjunto){
   const empuje=ajuste*tejido(i)*(conjunto===abajo?.65:-.35)
   if(!empuje)continue
   q[3*i+1]+=empuje
   // El labio recupera su contorno original a plena apertura.
   const d=ap.get(i)
   d[1]-=empuje
  }
  Object.assign(info,{medidas,ajuste})
  let piezas=0
  for(const a of propias.slice(1)){
   const [x,y,z]=a.centro
   if(Math.abs(x-cx)>.57*w||Math.abs(y-cy)>.37*w||z<ejeZ-.5*w||z>cz+.24*w||a.tam[0]>w)continue
   const lengua=a.ids.includes(oral.lengua?.[0]),baja=lengua||y<cy+.048*w
   for(const i of a.ids){
    const t=rampa((q[i*3+2]-ejeZ)/(.35*w))
    q[i*3+2]-=.04*w*t
    if(baja)rotar(i,t)
    else {ap.delete(i);arco.delete(i)}
   }
   piezas++
  }
  info.piezas=piezas
 }else{
  // Con corte previo, los dos bordes ya están separados. Ajustar sus
  // volúmenes opuestos sin aplicar un segundo corte ni desplazar el maxilar.
  for(let i=0;i<total;i++){
   const u=Math.abs(q[3*i]-cx)/w,v=(q[3*i+1]-cy)/w,z=(q[3*i+2]-cz)/w
   const peso=rampa((.52-u)/.28)*rampa((z+.34)/.24)*rampa((.215-Math.abs(v))/.15)
   if(!peso||!ap.has(i))continue
   const dv=ap.get(i)
   q[i*3+2]+=peso*(dv[1]<0?.008:.004)*w
   ap.set(i,[dv[0],dv[1]*(1+peso*.04),dv[2]])
  }
  info.uniones=coser(io,b,m.primitives[1],dst,formas)
 }
 for(const [k,A] of Object.entries(dst))io.atributo(A,doc.accessors[a[k]].type,{rango:k==='POSITION',target:34962,sustituir:a[k]})
 io.atributo(indices,'SCALAR',{target:34963,sustituir:p.indices})
 for(const [k,f] of formas.entries())sustituir(io,p.targets[k].POSITION,total,f)
 m.extras.hocico34=info
 return io.cerrar()
}
