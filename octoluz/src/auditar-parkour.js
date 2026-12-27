// SPDX-License-Identifier: MIT
// Auditoría independiente. Solo usa del plan la caja y el reloj, y del
// movimiento las ventanas y, si está disponible, su ancla declarada.
// Reconstruye la piel del GLB exportado, incluidas las formas animadas.
import {Matrix4,Quaternion,Vector3} from 'three'
import {abrirGLB} from './face-glb.js'
import {sparse} from './contacto-3d.js'

const exigir=(valor,texto)=>{if(!valor)throw Error('Control de parkour · '+texto)}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const ambos=['Left','Right']
const mm=x=>x*1000
const media=(x,y,t)=>x+(y-x)*t
const punto=(p,i)=>[p[i*3],p[i*3+1],p[i*3+2]]

// Precalcular las bandas de mano y suela una sola vez, sin utilizar
// las regiones elegidas por el generador de la acción.
export {preparar as prepararPielParkour,medirApoyo,anillo,comprobarPiel}
function preparar(bytes,frames,fps){
 const {doc,leer}=abrirGLB(bytes)
 const nodo=doc.nodes.findIndex(n=>n.mesh===0&&n.skin!==undefined)
 const skin=doc.skins?.[doc.nodes[nodo]?.skin]
 const clip=doc.animations?.find(a=>a.name==='parkour')
 exigir(nodo>=0&&skin&&clip&&doc.meshes.length===1,'Faltan malla, piel o clip parkour')
 const inv=leer(skin.inverseBindMatrices,'MAT4'),matrices=new Float64Array(skin.joints.length*16)
 const nombres=skin.joints.map(i=>doc.nodes[i].name)
 const huesos=skin.joints.map((i,k)=>({id:i,inv:new Matrix4().fromArray(inv,16*k)}))
 const pistas=doc.nodes.map(()=>({}))
 const R=frames+1
 const padres=new Map()
 for(const [i,n] of doc.nodes.entries())for(const h of n.children||[])padres.set(h,i)
 for(const c of clip.channels){
  const k=c.target.node,t=c.target.path,s=clip.samplers[c.sampler]
  exigir((s.interpolation??'LINEAR')==='LINEAR','Las pistas deben ser lineales')
  const reloj=leer(s.input,'SCALAR')
  const doble=t==='rotation'&&reloj.length===2*frames+1
  const factor=doble?2:1
  exigir((doble||reloj.length===R)&&reloj.every((v,i)=>Math.abs(v-i/(factor*fps))<.00001),'Desfase de pistas')
  const v=leer(s.output,t==='weights'?'SCALAR':t==='rotation'?'VEC4':'VEC3')
  exigir(v.every(Number.isFinite),'Curva no finita')
  exigir(t==='weights'||v.length===reloj.length*(t==='rotation'?4:3),'Número de claves incorrecto')
  pistas[k][t]=v
 }
 const mundo=new Map()
 function clave(f,g,t){
  mundo.clear()
  function resolver(id){
   if(mundo.has(id))return mundo.get(id)
   const n=doc.nodes[id],c=pistas[id]
   exigir(n&&!n.matrix,'Nodo sin descomponer')
   const v=(q,base)=>c[q]?new Vector3().fromArray(c[q],3*f).lerp(new Vector3().fromArray(c[q],3*g),t):new Vector3(...(n[q]||base))
   const r=c.rotation
   // El tiempo llega en unidades del reloj principal. Una rotación de
   // frecuencia doble interpola sobre el subintervalo que contiene la consulta.
   const u=media(f,g,t)*(r?.length===4*(2*frames+1)?2:1),i=Math.floor(u),j=Math.ceil(u)
   const rot=r?new Quaternion().fromArray(r,4*i).slerp(new Quaternion().fromArray(r,4*j),u-i):new Quaternion(...(n.rotation||[0,0,0,1]))
   const m=new Matrix4().compose(v('translation',[0,0,0]),rot,v('scale',[1,1,1]))
   if(padres.has(id))m.premultiply(resolver(padres.get(id)))
   mundo.set(id,m)
   return m
  }
  for(const [k,h] of huesos.entries())new Matrix4().multiplyMatrices(resolver(h.id),h.inv).toArray(matrices,16*k)
 }
 const mano=nombres.map(n=>/^LeftHand/.test(n)?1:/^RightHand/.test(n)?2:0)
 const pie=nombres.map(n=>/^Left(Foot|Toe)/.test(n)?3:/^Right(Foot|Toe)/.test(n)?4:0)
 const pierna=nombres.map(n=>/(UpLeg|Leg|Foot|Toe)/.test(n))
 const grupos=[0,1,2,3,4].map(()=>[])
 let total=0
 const partes=doc.meshes[0].primitives.map((p,parte)=>{
  const a=p.attributes
  exigir(!('WEIGHTS_1' in a)&&p.indices!==undefined&&(p.mode??4)===4,'Se requieren triángulos con cuatro pesos')
  const P=leer(a.POSITION,'VEC3'),J=leer(a.JOINTS_0,'VEC4',[5121,5123]),W=leer(a.WEIGHTS_0,'VEC4')
  const T=leer(p.indices,'SCALAR',[5125,5123,5121]),N=P.length/3,lista=new Uint8Array(N)
  total+=N
  exigir(N*4===J.length&&J.length===W.length&&P.every(Number.isFinite)&&T.length>0&&T.length%3===0&&T.every(i=>i<N),'Malla incompatible')
  for(const j of T)lista[j]=1
  const zona=new Uint8Array(N),x=P.slice(),q=new Float64Array(P.length),cosas=new Float64Array(6)
  for(let i=0;i<N;i++)if(lista[i]){
   cosas.fill(0)
   let suma=0
   for(let j=4*i;j<4*i+4;j++){
    const k=J[j],w=W[j]
    exigir(k<huesos.length&&w>=0&&w<=1,'Influencia inválida')
    suma+=w
    cosas[mano[k]||pie[k]]+=w
    if(pierna[k])cosas[5]+=w
   }
   exigir(Math.abs(suma-1)<.001,'Piel sin normalizar')
   for(let k=1;k<=5;k++)if(cosas[k]>=.5){
    zona[i]=k
    if(k<5)grupos[k].push({i,parte,p:q})
    break
   }
  }
  const modos=(p.targets||[]).map(r=>{
   if(r.POSITION===undefined)return null
   const info=doc.accessors[r.POSITION]
   if(info.bufferView!==undefined){
    const delta=leer(r.POSITION,'VEC3')
    exigir(delta.length===P.length&&delta.every(Number.isFinite)&&!info.sparse,'Forma densa inválida')
    return [null,delta]
   }
   const z=sparse(bytes,doc,r.POSITION,N)
   if(z)exigir(z[0].every(i=>i<N)&&z[1].every(Number.isFinite),'Forma inválida')
   return z
  })
  const n=modos.length,pesos=pistas[nodo].weights
  exigir(!pesos||pesos.length===n*R,'Reloj facial incoherente')
  function posar(f,g,t){
   x.set(P)
   for(let i=0;i<n;i++){
    const w=pesos?media(pesos[f*n+i],pesos[g*n+i],t):(doc.nodes[nodo].weights??doc.meshes[0].weights)?.[i]??0
    if(!w||!modos[i])continue
    const [ids,d]=modos[i]
    if(ids)for(let k=0;k<ids.length;k++){
     const ix=3*ids[k];x[ix]+=d[3*k]*w;x[ix+1]+=d[3*k+1]*w;x[ix+2]+=d[3*k+2]*w
    }
    else for(let h=0;h<x.length;h++)x[h]+=d[h]*w
   }
   return deformar(x,q,J,W,matrices,lista)
  }
  return {P,J,W,T,q,N,zona,lista,posar}
 })
 return {clave,grupos,partes,total,nombres,huesos,matrices}
}

function deformar(x,q,J,W,m,lista){
 let zMin=Infinity,zMax=-Infinity
 for(let i=0;i<lista.length;i++)if(lista[i]){
  const h=3*i,x0=x[h],x1=x[h+1],x2=x[h+2]
  let a=0,b=0,c=0
  for(let k=i*4;k<i*4+4;k++)if(W[k]){
   const j=J[k]*16,w=W[k]
   a+=w*(x0*m[j]+x1*m[j+4]+x2*m[j+8]+m[j+12])
   b+=w*(x0*m[j+1]+x1*m[j+5]+x2*m[j+9]+m[j+13])
   c+=w*(x0*m[j+2]+x1*m[j+6]+x2*m[j+10]+m[j+14])
  }
  q[h]=a;q[h+1]=b;q[h+2]=c
  zMin=Math.min(zMin,c);zMax=Math.max(zMax,c)
 }
 exigir(Number.isFinite(zMin+zMax),'Posición indefinida')
 return [zMin,zMax]
}

function pico(destino,k,x,f){
 if(!(k in destino)||x>destino[k]){
  destino[k]=x;destino[k+'Frame']=f
  return true
 }
 return false
}
function medirApoyo(ventana,puntos,caja){
 const {lado,inicio,fin}=ventana
 exigir(ambos.includes(lado)&&Number.isInteger(inicio)&&Number.isInteger(fin)&&fin>inicio&&inicio>=0&&puntos?.length,'Apoyo sin muestras o sin vértices')
 const dato={lado,inicio,fin,vertices:puntos.length,muestras:0,fuera5mm:0,minContactos:Infinity}
 let fijo,origen
 const objetivo=caja&&vector(ventana.objetivo)?ventana.objetivo:null
 const elegido=objetivo&&puntos.find(a=>a.parte===(ventana.parte??0)&&a.i===ventana.vertice)
 if(caja){
  dato.serie=[]
  dato.objetivo=objetivo
  dato.verticeObjetivo=elegido?elegido.i:null
 }
 function tomar(f,min,max,delta){
  if(f<inicio||f>fin-1)return
  let d=Infinity,id,penetracion=0,contactos=0
  for(let k=0;k<puntos.length;k++){
   const {i,p}=puntos[k],x=p[3*i],y=p[3*i+1],z=p[3*i+2]
   const dx=caja?Math.max(min[0]-x,x-max[0],0):0,dz=caja?Math.max(min[2]-z,z-max[2],0):0
   const dy=y-(caja?max[1]:0)
   const distancia=dx*dx+dy*dy+dz*dz
   if(distancia<d){d=distancia;id=k}
   if(distancia<=.005**2)contactos++
   if(dx===0&&dz===0&&dy<0&&(!caja||y>min[1]))penetracion=Math.max(penetracion,-dy)
  }
  if(!fijo){
   // El vértice material de la primera muestra no se vuelve a seleccionar
   // durante el gesto, aunque otro dedo se acerque después.
   fijo=puntos[id]
   origen=punto(fijo.p,fijo.i).map((x,i)=>x-(caja?delta[i]:0))
   dato.vertice=fijo.i;dato.parte=fijo.parte
  }
  const q=punto(fijo.p,fijo.i).map((x,i)=>x-(caja?delta[i]:0)-origen[i])
  dato.muestras++
  if(d>.005**2)dato.fuera5mm++
  dato.minContactos=Math.min(dato.minContactos,contactos)
  pico(dato,'separacionMm',mm(Math.sqrt(d)),f)
  pico(dato,'derivaMm',mm(Math.hypot(q[0],q[2])),f)
  pico(dato,'normalMm',mm(Math.abs(q[1])),f)
  pico(dato,'penetracionMm',mm(penetracion),f)
  if(caja){
   const real=elegido?punto(elegido.p,elegido.i):null
   let errorMm=null
   if(real){
    errorMm=mm(Math.hypot(...real.map((v,k)=>v-objetivo[k]-delta[k])))
    pico(dato,'errorObjetivoMm',errorMm,f)
   }
   dato.serie.push({frame:f,separacionMm:mm(Math.sqrt(d)),derivaMm:mm(Math.hypot(q[0],q[2])),penetracionMm:mm(penetracion),contactos,real,errorMm})
  }
 }
 return {tomar,dato}
}

// Verifica el avance real independientemente de los apoyos declarados.
// Entre las muestras que se proyectan sobre la caja, el mínimo solo
// estima el margen de paso para los vértices de pie o puntera.
function pasoSobreCaja(lado,puntos,frames,fps,apoyos,contacto){
 const aterrizaje=apoyos.filter(a=>a.lado===lado&&a.inicio>=contacto.fin).sort((a,b)=>a.inicio-b.inicio)[0]?.inicio
 const dato={lado,vertices:puntos.length,muestrasSobreCaja:0,antes:false,despues:false,margenMm:null,aterrizaje:aterrizaje??null}
 let previo
 function tomar(f,min,max){
  if(!puntos.length)return
  let zMin=Infinity,zMax=-Infinity,yMin=Infinity,margen=Infinity
  for(let k=0;k<puntos.length;k++){
   const {i,p}=puntos[k],x=p[3*i],y=p[3*i+1],z=p[3*i+2]
   zMin=Math.min(zMin,z);zMax=Math.max(zMax,z);yMin=Math.min(yMin,y)
   if(x>=min[0]&&x<=max[0]&&z>=min[2]&&z<=max[2])margen=Math.min(margen,y-max[1])
  }
  if(f===0)dato.antes=zMax<min[2]
  if(f===frames)dato.despues=zMin>max[2]
  if(Number.isFinite(margen)){
   dato.muestrasSobreCaja++
   dato.primera??=f;dato.ultima=f
   if(dato.margenMm===null||mm(margen)<dato.margenMm){dato.margenMm=mm(margen);dato.margenMmFrame=f}
  }
  if(f===aterrizaje&&previo!==undefined){
   dato.verticalEntradaMps=(yMin-previo)*2*fps
   dato.alturaRecepcionMm=mm(yMin)
  }
  previo=yMin
 }
 return {tomar,dato}
}

function anillo(modelo,lado,brazo=false){
 const j=modelo.nombres.indexOf(lado+(brazo?'Arm':'UpLeg')),k=modelo.nombres.indexOf(lado+(brazo?'ForeArm':'Leg'))
 if(j<0||k<0)return null
 const base=h=>new Vector3().setFromMatrixPosition(modelo.huesos[h].inv.clone().invert())
 const A=base(j),B=base(k),dir=B.sub(A),long=dir.length()
 if(long<.02)return null
 dir.normalize()
 const u=new Vector3(0,0,1).cross(dir).normalize(),v=dir.clone().cross(u).normalize()
 const {N,P,J,W,q,lista}=modelo.partes[0],ids=[],p=new Vector3()
 for(let i=0;i<N;i++)if(lista[i]){
  let s=0
  for(let a=i*4;a<i*4+4;a++)if(J[a]===j)s+=W[a]
  if(s<.5)continue
  p.fromArray(P,i*3).sub(A)
  if(Math.abs(p.dot(dir)/long-.5)<.055)ids.push(i)
 }
 if(ids.length<20)return null
 const seccion=ids.length<=512?ids:Array.from({length:512},(_,i)=>ids[Math.floor(ids.length*i/512)])
 const x=new Float64Array(seccion.length),a=Math.floor(x.length*.05)
 function ancho(m,r){
  for(let i=0;i<seccion.length;i++){
   const h=3*seccion[i]
   x[i]=m[h]*r.x+m[h+1]*r.y+m[h+2]*r.z
  }
  x.sort()
  return x[x.length-a-1]-x[a]
 }
 const rx=ancho(P,u),rz=ancho(P,v)
 if(Math.min(rx,rz)<.005)return null
 const dato={lado,puntos:x.length,referenciaMm:[mm(rx),mm(rz)],minimoRelativo:Infinity}
 const mat=new Matrix4()
 function tomar(f){
  mat.fromArray(modelo.matrices,16*j)
  const razon=Math.min(ancho(q,u.clone().transformDirection(mat))/rx,ancho(q,v.clone().transformDirection(mat))/rz)
  if(razon<dato.minimoRelativo){dato.minimoRelativo=razon;dato.frame=f}
 }
 return {tomar,dato}
}


// Recorte convexo en los seis semiespacios de la caja.
// También detecta caras que atraviesan la cornisa sin vértices interiores.
function corta(a,b,c,min,max,d){
 let v=[a,b,c]
 for(let j=0;j<6&&v.length;j++){
  const i=j>>1,signo=(j&1)?-1:1,tope=signo===1?min[i]+d:max[i]-d
  let p=v.at(-1),d0=signo*(p[i]-tope)
  const r=[]
  for(const q of v){
   const d1=signo*(q[i]-tope)
   if((d0<0)!==(d1<0)){
    const t=d0/(d0-d1)
    r.push([media(p[0],q[0],t),media(p[1],q[1],t),media(p[2],q[2],t)])
   }
   if(d1>=0)r.push(q)
   p=q;d0=d1
  }
  v=r
 }
 return v.length>0
}
function parteDelCuerpo(z){
 return ['torso y otros','mano izquierda','mano derecha','pie izquierdo','pie derecho','piernas'][z]
}
function comprobarPiel({q,lista,zona,T},rango,min,max,suelo,muro,f,parte){
 const [x0,y0,z0]=min,[x1,y1,z1]=max
 const cerca=rango[0]<z1&&rango[1]>z0
 let yMin=Infinity,vertice=-1,d=0,id=-1,piernas=0,otra=0
 for(let i=0;i<lista.length;i++)if(lista[i]){
  const y=q[3*i+1]
  if(y<yMin){yMin=y;vertice=i}
  if(!cerca||y>=y1||y<=y0)continue
  const z=q[3*i+2]
  if(z<=z0||z>=z1)continue
  const x=q[3*i]
  if(x<=x0||x>=x1)continue
  const prof=Math.min(x-x0,x1-x,y-y0,y1-y,z-z0,z1-z)
  if(prof>d){d=prof;id=i}
  if(zona[i]>=3)piernas=Math.max(piernas,prof)
  if(zona[i]===0)otra=Math.max(otra,prof)
 }
 if(pico(suelo,'penetracionMm',mm(Math.max(0,-yMin)),f)&&vertice>=0)Object.assign(suelo,{parte,vertice,zona:parteDelCuerpo(zona[vertice])})
 if(!cerca)return
 const cota=Math.min(x1-x0,y1-y0,z1-z0)*.5
 let cara=-1
 // Incrementar la cota inferior solo si la cara entra al menos 0,025 mm más.
 for(let k=0;k<T.length;k+=3){
  const a=T[k]*3,b=T[k+1]*3,c=T[k+2]*3,umbral=d+.000025
  if(umbral>=cota)break
  if(Math.min(q[a+2],q[b+2],q[c+2])>=z1-umbral||Math.max(q[a+2],q[b+2],q[c+2])<=z0+umbral)continue
  if(Math.min(q[a+1],q[b+1],q[c+1])>=y1-umbral||Math.max(q[a+1],q[b+1],q[c+1])<=y0+umbral)continue
  if(Math.min(q[a],q[b],q[c])>=x1-umbral||Math.max(q[a],q[b],q[c])<=x0+umbral)continue
  const A=punto(q,T[k]),B=punto(q,T[k+1]),C=punto(q,T[k+2])
  if(!corta(A,B,C,min,max,umbral))continue
  d=umbral;cara=k/3;id=T[k]
  let alto=cota
  for(let n=0;n<18&&alto-d>.000012;n++){
   const h=(alto+d)*.5
   if(corta(A,B,C,min,max,h))d=h
   else alto=h
  }
 }
 if(id>=0&&pico(muro,'penetracionMm',mm(d),f))Object.assign(muro,{zona:parteDelCuerpo(zona[id]),parte,cara,vertice:cara===-1?id:null})
 pico(muro,'piernasMm',mm(piernas),f)
 pico(muro,'torsoOtrosMm',mm(otra),f)
 if(d>.000025&&muro.ultimo!==f){muro.ultimo=f;muro.muestrasConCruce++}
}

export function auditarParkour(bytes,plan,informe=plan){
 const {muro:caja,frames,fps=24}=plan
 exigir(Number.isInteger(frames)&&frames>0&&frames<=720&&fps===24,'Reloj no compatible')
 exigir(vector(caja?.min)&&vector(caja?.max)&&caja.min.every((x,k)=>x<caja.max[k]),'Caja no válida')
 const D=caja.desplazamientos
 exigir(!D||(D.length===frames+1&&D.every(vector)),'Trayectoria de la caja inválida')
 const {contacto,apoyos=[]}=informe
 exigir(contacto&&Array.isArray(apoyos)&&[contacto,...apoyos].every(a=>a.fin<=frames+1),'Faltan ventanas de apoyo')
 const m=preparar(bytes,frames,fps)
 const palma=medirApoyo(contacto,m.grupos[1+ambos.indexOf(contacto.lado)],true)
 const botas=apoyos.map(a=>medirApoyo(a,m.grupos[3+ambos.indexOf(a.lado)],false))
 const secciones=ambos.map(lado=>anillo(m,lado)).filter(Boolean)
 const brazos=ambos.map(lado=>anillo(m,lado,true)).filter(Boolean)
 const uniones=[],{P,q,lista,J,W}=m.partes[0],enlace=new Map()
 const facial=m.nombres.map(n=>/Head|Eye|Jaw/.test(n))
 const abertura={pares:0,maximoMm:0}
 for(let i=0;i<lista.length;i++)if(lista[i]){
  const clave=P[3*i]+':'+P[3*i+1]+':'+P[3*i+2]
  if(enlace.has(clave)){
   let cabeza=0
   for(let j=4*i;j<4*i+4;j++)if(facial[J[j]])cabeza+=W[j]
   uniones.push([enlace.get(clave),3*i,cabeza>=.5])
   if(cabeza>=.5)abertura.pares++
  }
  else enlace.set(clave,3*i)
 }
 const costuras={pares:uniones.length-abertura.pares,maximoMm:0,cabezaIncluidosLabios:abertura}
 const cruces=ambos.map((lado,i)=>pasoSobreCaja(lado,m.grupos[3+i],frames,fps,apoyos,contacto))
 const muestras=2*frames+1
 const suelo={penetracionMm:0},muro={penetracionMm:0,piernasMm:0,torsoOtrosMm:0,muestrasConCruce:0}
 for(let k=0;k<muestras;k++){
  const f=k*.5,i=k>>1,j=(k+1)>>1,t=f-i
  const delta=D?D[i].map((x,u)=>media(x,D[j][u],t)):[0,0,0]
  const min=caja.min.map((x,h)=>x+delta[h]),max=caja.max.map((x,h)=>x+delta[h])
  m.clave(i,j,t)
  const rangos=m.partes.map(p=>p.posar(i,j,t))
  for(const b of botas)b.tomar(f)
  for(const a of secciones)a.tomar(f)
  for(const a of brazos)a.tomar(f)
  for(const [a,b,cabeza] of uniones){
   const zona=cabeza?abertura:costuras
   const d=(q[a]-q[b])**2+(q[a+1]-q[b+1])**2+(q[a+2]-q[b+2])**2
   if(d>(zona.maximoMm/1000)**2)pico(zona,'maximoMm',mm(Math.sqrt(d)),f)
  }
  for(const [h,p] of m.partes.entries()){
   if(caja.giro){
    // Medir el suelo en el marco original y la caja en su marco inclinado.
    const C=Math.cos(caja.giro),S=Math.sin(caja.giro),xc=(min[0]+max[0])/2,yc=max[1]
    for(let k=0;k<p.N;k++)if(p.lista[k]){
     const x=p.q[3*k]-xc,y=p.q[3*k+1]-yc
     pico(suelo,'penetracionMm',Math.max(0,-1000*p.q[3*k+1]),f)
     p.q[3*k]=xc+x*C+y*S;p.q[3*k+1]=yc-x*S+y*C
    }
   }
   comprobarPiel(p,rangos[h],min,max,caja.giro?{penetracionMm:0}:suelo,muro,f,h)
  }
  palma.tomar(f,min,max,delta)
  for(const a of cruces)a.tomar(f,min,max)
 }
 delete muro.ultimo
 const mano=palma.dato,pies=botas.map(b=>b.dato),muslos=secciones.map(a=>a.dato),avisos=[]
 const paso=cruces.map(a=>a.dato)
 for(const a of paso){
  const pie=a.lado==='Left'?'izquierdo':'derecho'
  if(!a.antes||!a.despues||!a.muestrasSobreCaja)avisos.push('Paso del pie '+pie+' sobre el obstáculo sin verificar')
  else if(a.aterrizaje===null||a.ultima>=a.aterrizaje)avisos.push('Recepción del pie '+pie+' sin verificar tras el cruce')
 }
 if(mano.objetivo&&mano.verticeObjetivo===null)avisos.push('Ancla fuera de la zona de mano')
 if(mano.errorObjetivoMm>5)avisos.push('Ancla de mano a más de 5 mm de su objetivo')
 if(mano.separacionMm>5)avisos.push('Separación de mano > 5 mm')
 if(mano.derivaMm>3)avisos.push('Deriva tangencial de mano > 3 mm')
 if(mano.normalMm>5)avisos.push('Desplazamiento normal de mano > 5 mm')
 if(mano.muestras<3)avisos.push('Contacto demasiado breve')
 if(muro.penetracionMm>2)avisos.push('Penetración en muro > 2 mm')
 if(suelo.penetracionMm>2)avisos.push('Penetración en suelo > 2 mm')
 if(!pies.some(a=>a.inicio>=contacto.fin))avisos.push('Falta apoyo tras el salto')
 if(pies.some(a=>a.separacionMm>5))avisos.push('Separación de suela > 5 mm')
 if(pies.some(a=>a.derivaMm>5))avisos.push('Deriva tangencial de suela > 5 mm')
 if(costuras.maximoMm>1)avisos.push('Separación corporal en costura > 1 mm')
 if(brazos.some(b=>b.dato.minimoRelativo<.75))avisos.push('Ancho de brazo inferior al 75 %')
 if(muslos.length<2)avisos.push('Sección de muslo indeterminada')
 if(muslos.some(a=>a.minimoRelativo<.75))avisos.push('Ancho de muslo inferior al 75 %')
 return {metodo:'parkour-malla/1',costuras,brazos:brazos.map(b=>b.dato),estado:avisos.length?'revisar':'candidato',avisos,vertices:m.total,muestras,mano,muro,suelo,pies,paso,muslos,
  limites:['Se comprueban claves y puntos medios. No se descartan cruces entre muestras.',
  'Mano y suela son vértices con peso de la extremidad ≥ 0,5. Distancia a la cara superior o al suelo. Deriva del vértice más cercano al iniciar el apoyo.',
  'La caja admite traslación. Penetración máxima por vértices y recorte de triángulos con tolerancia de 0,025 mm. Subtotales por zona solo de vértices.',
  'Se espera un paso de −Z a +Z. El margen usa vértices del pie sobre la tapa. La velocidad vertical de entrada usa el punto más bajo del pie en la última media clave hasta el apoyo declarado.',
  'Ancho entre los percentiles 5 y 95 en dos ejes de la banda media, incluyendo ropa. No estima volumen muscular ni fuerza.']}
}

