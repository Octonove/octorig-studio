// SPDX-License-Identifier: MIT
// Dinámica centroidal en metros y segundos. La huella se mide después de
// exportar el GLB. El generador de poses no suministra ni centros ni fuerzas.
import {Vector3,Matrix4} from 'three'
import {resolverPoseNativa} from './motion.js'
import {segmentos,masaArticulada,presionArticulada} from './body-segments.js'
import {prepararPielParkour} from './auditar-parkour.js'
import {contorno,distribuir} from './body-forces.js'
import {bandas} from './body-balance.js'
import {huellaConvexa,reaccion} from './body-coupled.js'

const g=9.81
const exigir=(ok,s)=>{if(!ok)throw Error('Dinámica · '+s)}
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const dentro=(p,f)=>f>=p.inicio&&f<p.fin
const segmentosKg=segmentos.flatMap(a=>[a.masa*.5,a.masa*.5])
const centro=p=>p.reduce((c,v,i)=>c.addScaledVector(v,segmentosKg[i]),new Vector3())
export const centroDinamico=rig=>centro(masaArticulada(rig.bones))
// Momento angular discreto en torno a X. Para cada par de poses, tras
// restar el centro de masa, Lx / fps = A*cos(delta) + B*sin(delta).
// Se resuelve una única Lx para toda la fase hasta completar la vuelta.
export function giroBalistico(rig,planes,inicio,fin,fps=24,eje="x"){
 exigir(Number.isInteger(inicio)&&Number.isInteger(fin)&&inicio>=0&&fin<planes.length&&fin-inicio>=6&&fps>0,'Intervalo de giro inválido')
 const pares=[]
 let anterior
 for(let f=inicio;f<=fin;f++){
  resolverPoseNativa(rig,planes[f])
  const p=masaArticulada(rig.bones),c=centro(p)
  for(const a of p)a.sub(c)
  if(anterior){
   let A=0,B=0
   for(const [k,q] of p.entries()){
    const u=anterior[k],w=segmentosKg[k]
    if(eje==='y'){
     A+=w*(u.z*q.x-u.x*q.z)
     B+=w*(u.z*q.z+u.x*q.x)
    }else{
     A+=w*(u.y*q.z-u.z*q.y)
     B+=w*(u.y*q.y+u.z*q.z)
    }
   }
   exigir(B>1e-8,'Cambio de silueta no resoluble en una sola clave')
   pares.push({radio:Math.hypot(A,B),offset:Math.atan2(A,B)})
  }
  anterior=p
 }
 const giro=2*Math.PI
 const calcular=L=>pares.map(t=>Math.asin(limitar(L/t.radio,-1,1))-t.offset)
 const suma=L=>calcular(L).reduce((a,b)=>a+b,0)
 let a=0,b=Math.min(...pares.map(p=>p.radio))
 exigir(suma(a)<=giro&&suma(b)>=giro,'La duración impide completar la vuelta a momento constante')
 for(let j=0;j<52;j++){
  const m=(a+b)*.5
  if(suma(m)<giro)a=m
  else b=m
 }
 const pasos=calcular((a+b)*.5)
 const angulos=Array(planes.length).fill(0)
 for(let i=0;i<pasos.length;i++)angulos[inicio+i+1]=angulos[inicio+i]+pasos[i]
 angulos.fill(giro,fin)
 return {angulos,eje,[eje==='y'?'momentoYPorKg':'momentoXPorKg']:(a+b)*.5*fps,maximoGrados:Math.max(...pasos.map(Math.abs))*180/Math.PI,minimoGrados:Math.min(...pasos)*180/Math.PI}
}



function parametros(opts,N){
 const {fps=24,masaKg=75,friccion=.82,apoyos=[],contactos=opts.contacto?[opts.contacto]:[]}=opts
 exigir(Number.isInteger(fps)&&fps===24&&Number.isInteger(N)&&N>=3&&N<=3001,'Reloj incompatible')
 exigir(Number.isFinite(masaKg)&&masaKg>0&&Number.isFinite(friccion)&&friccion>=0,'Masa o fricción inválida')
 const ventanas=[...apoyos.map(a=>({...a,mano:false})),...contactos.map(a=>({...a,mano:true}))]
 const estados=Array.from({length:N},()=>[])
 for(const [id,p] of ventanas.entries()){
  exigir(['Left','Right'].includes(p.lado)&&[p.inicio,p.fin].every(Number.isInteger)&&p.inicio<p.fin&&p.fin>0&&p.inicio<N,'Ventana de apoyo inválida')
  p.id=id;p.grupo=(p.mano?1:3)+(p.lado==='Left'?0:1)
  for(let f=Math.max(0,p.inicio);f<Math.min(p.fin,N);f++){
   exigir(!estados[f].some(t=>t.grupo===p.grupo),'Apoyo duplicado en un mismo instante')
   estados[f].push(p)
  }
 }
 return {fps,masaKg,friccion,estados,ventanas}
}

function tramosDeVuelo(estados){
 const tramos=[]
 for(let a=0;a<estados.length-1;a++){
  if(!estados[a].length||estados[a+1].length)continue
  let b=a+1
  while(b<estados.length&&!estados[b].length)b++
  if(b<estados.length)tramos.push({a,b})
  a=b-1
 }
 return tramos
}

// Posición del centro de masa bajo gravedad constante con ambos extremos
// impuestos. Las dos componentes horizontales mantienen la velocidad.
export function arcoDinamico(A,B,t,duracion){
 exigir(Number.isFinite(t)&&t>=0&&t<=1&&Number.isFinite(duracion)&&duracion>0,'Tiempo de vuelo inválido')
 const p=A.clone().lerp(B,t)
 p.y+=g*duracion**2*t*(1-t)*.5
 return p
}

function trasladar(m,d,escala){
 const local=d.toArray().map(x=>x/escala)
 m.root=m.root.map((x,k)=>x+local[k])
 for(const pie of m.feet)pie.p=pie.p.map((x,k)=>x+local[k])
 for(const mano of m.hands){
  if(mano.muñeca)mano.muñeca=mano.muñeca.clone().add(d)
  if(mano.anclaCarga)mano.anclaCarga=mano.anclaCarga.clone().add(d)
 }
}

// Reparte los picos de frenada dentro de cada fase de apoyo. Por diferencias
// centrales una traslación d cambia la aceleración de esa clave en -2d/dt².
// Solo mueve pelvis durante carga de pies. Los extremos de cada apoyo quedan
// fijados para no alterar las condiciones iniciales de la trayectoria aérea.
function amortiguar(rig,planes,estados,cm,fps,mu,factor,tramos){
 const activos=estados.map(r=>r.length>0&&r.every(a=>!a.mano))
 let correccionM=0,claves=0
 const T=fps**2,base=planes.map(m=>m.root.slice()),s=rig.scale,anteriores=cm.map(c=>c.clone())
 const excluida=f=>tramos.some(t=>dentro(t,f)&&t.intensidad===0)
 for(let paso=0;paso<6;paso++){
  for(let j=1;j<planes.length-1;j++){
   const f=paso%2?planes.length-1-j:j
   if(!activos[f]||!activos[f-1]||!activos[f+1]||excluida(f))continue
   const c=cm[f],a=cm[f-1].clone().add(cm[f+1]).addScaledVector(c,-2).multiplyScalar(T)
   a.y+=g
   const n=limitar(a.y,.1*g,3.8*g),q=Math.hypot(a.x,a.z)
   const k=q>mu*n?mu*n/q:1
   const err=new Vector3(a.x*(1-k),a.y-n,a.z*(1-k))
   if(err.lengthSq()<.0001)continue
   const m=planes[f],previa=m.root
   const d=new Vector3(...m.root).sub(new Vector3(...base[f])).addScaledVector(err,factor*.44/(s*T)).clampLength(0,.026)
   m.root=base[f].map((x,k)=>x+d.getComponent(k))
   const metas=resolverPoseNativa(rig,m)
   if(rig.limbs.some((l,i)=>l.leg[2].p.distanceTo(metas[i])>.00015)){
    m.root=previa
    continue
   }
   cm[f]=centro(masaArticulada(rig.bones))
  }
 }
 for(const [f,c] of cm.entries()){
  const d=c.distanceTo(anteriores[f]);correccionM=Math.max(correccionM,d)
  if(d>.000001)claves++
 }
 return {claves,correccionM}
}

// Proyección de la reacción sobre el polígono local de cada apoyo. Las
// incógnitas son desplazamientos de pelvis agrupados por clave con carga.
// Las claves de vuelo dependen de la interpolación de sus dos extremos,
// por lo que la matriz normal tiene solo dos bloques fuera de la diagonal.
function proyectarPresiones(rig,planes,estados,cm,fps,mu,factor,tramos){
 const activos=[],indices=[],N=planes.length
 const libre=Array(N).fill(null),s=rig.scale,T=fps**2
 for(let f=0;f<N;f++)if(estados[f].length){indices[f]=activos.length;activos.push(f)}
 const cantidad=activos.length*3
 if(cantidad<6)return {correccionM:0,claves:0,pasos:0}
 const omitido=f=>tramos.some(t=>t.intensidad===0&&dentro(t,f))
 const bloqueado=f=>omitido(f)||estados[f].some(t=>t.mano||t.altura>.005)
 const base=planes.map(m=>m.root.slice())
 const proyectado=planes.map(()=>null),pies=planes.map(()=>null)
 function pose(f){
  const metas=resolverPoseNativa(rig,planes[f])
  const p=masaArticulada(rig.bones)
  const apoyos=estados[f].map(a=>{
   const i=a.lado==='Left'?0:1,l=rig.limbs[i]
   const q=a.mano?l.arm[2].p:l.leg[2].p
   const ref=a.mano?planes[f].hands[i].muñeca:metas[i]
   return ref?q.distanceTo(ref):0
  })
  return {p,c:centro(p),apoyos}
 }
 for(let f=0;f<N;f++){
  const m=pose(f)
  if(estados[f].length){
   const puntos=[]
   for(const a of estados[f]){
    const l=rig.limbs[a.lado==='Left'?0:1],mano=a.mano
    const c=mano?l.b('Hand').p.clone().lerp(l.b('HandMiddle3').p,.53):l.b('Foot').p.clone().lerp(l.b('ToeBase').p,.28)
    const suelo=mano?(a.objetivo?.[1]??(c.y-.025*s)):a.altura??0
    for(const dx of [-1,1])for(const dz of [-1,1]){
     puntos.push({x:c.x+s*dx*(mano?.012:.029),z:c.z+s*dz*(mano?.018:.059),y:suelo})
    }
   }
   const y=puntos.reduce((r,p)=>r+p.y,0)/puntos.length
   pies[f]={borde:huellaConvexa(puntos),y,errores:m.apoyos}
  }else libre[f]=m
 }
 for(const {a,b} of tramosDeVuelo(estados))for(let f=a+1;f<b;f++){
  proyectado[f]={a,b,t:(f-a)/(b-a)}
 }
 const k=idx=>3*indices[idx]
 const peso=e=>e===1?.006:.008
 const limite=(f,j)=>{
  // La ventana de absorción de carga empieza al recibir un salto largo.
  // Los tramos cortos de carrera conservan el despeje de las suelas.
  const salto=f=>f>=7&&proyectado[f-1]&&f-proyectado[f-1].a>=7
  const recepcion=salto(f)||salto(f-1)||salto(f-2)
  return j===1?(recepcion?.047:.011):.025
 }
 const desplazar=(f,j,dt)=>{planes[f].root[j]+=dt*peso(j)}
 const pasos=[]
 function evaluar(derivar){
  const F=Array(N),J=Array(N)
  let peor=0
  for(const f of activos){
   const ref=pose(f)
   F[f]=ref
   for(const [i,d] of ref.apoyos.entries())peor=Math.max(peor,d-pies[f].errores[i])
   if(!derivar)continue
   J[f]=[0,1,2].map(j=>{
    if(bloqueado(f))return null
    const h=.002
    const orig=planes[f].root[j]
    desplazar(f,j,h);const mov=pose(f);planes[f].root[j]=orig
    const p=mov.p.map((q,i)=>q.sub(ref.p[i]).divideScalar(h))
    return {p,c:centro(p)}
   })
  }
  for(let f=0;f<N;f++)if(!F[f]){
   const u=proyectado[f],p=libre[f]
   if(!u||omitido(f)){F[f]=p;continue}
   const d=arcoDinamico(F[u.a].c,F[u.b].c,u.t,(u.b-u.a)/fps).sub(p.c)
   F[f]={p:p.p.map(v=>v.clone().add(d)),c:p.c.clone().add(d)}
  }
  const sistema=derivar?bandas(cantidad,9):null
  let coste=0,maximo=0,pico=0
  for(const f of activos){
   if(!f||f===N-1||bloqueado(f))continue
   const {y:y0,borde}=pies[f]
   const {x,y,z,mx,mz}=reaccion(F[f-1].p,F[f].p,F[f+1].p,segmentosKg,fps)
   const cx=(mx+x*y0)/Math.max(y,1),cz=(mz+z*y0)/Math.max(y,1)
   const d=borde(cx,cz),tx=cx+d.x,tz=cz+d.z
   const h=Math.hypot(x,z),fric=Math.max(0,h-mu*.83*y)
   const normal=limitar(y,.43*g,3.8*g)-y
   const i0=Math.max(0,k(f)-3),L=Math.min(cantidad-i0,k(f)+6-i0)
   const RX=new Float64Array(L),RZ=new Float64Array(L),RF=new Float64Array(L),RY=new Float64Array(L)
   if(derivar)for(const l of [-1,0,1]){
    const u=proyectado[f+l]
    if(omitido(f+l))continue
    for(const v of (u?[u.a,u.b]:estados[f+l].length?[f+l]:[]))for(let j=0;j<3;j++){
     const jac=J[v][j]
     if(!jac)continue
     const comun=u?jac.c.clone().multiplyScalar(v===u.a?1-u.t:u.t):null
     const df=(l===0?-2:1)*T,m=k(v)+j-i0
     for(let id=0;id<segmentosKg.length;id++){
      const p=F[f].p[id],r=comun||jac.p[id],w=segmentosKg[id]
      RX[m]+=w*df*((p.x-tx)*r.y-(p.y-y0)*r.x)/g
      RZ[m]+=w*df*((p.z-tz)*r.y-(p.y-y0)*r.z)/g
      if(!l){
       const A=F[f-1].p[id],B=F[f+1].p[id],fy=g+T*(A.y-2*p.y+B.y)
       RX[m]+=w*(r.x*fy-r.y*T*(A.x-2*p.x+B.x))/g
       RZ[m]+=w*(r.z*fy-r.y*T*(A.z-2*p.z+B.z))/g
      }
      RF[m]+=w*df*(.83*mu*r.y-(x*r.x+z*r.z)/(h||1))/g
      RY[m]+=w*df*r.y/g
     }
    }
   }
   function termino(R,b,w){
    coste+=w*b*b
    sistema?.termino(i0,R,b,w)
   }
   const gain=d.d?1:.001
   termino(RX,(tx*y-mx-x*y0)/g,gain)
   termino(RZ,(tz*y-mz-z*y0)/g,gain)
   if(fric)termino(RF,fric/g,6)
   if(normal)termino(RY,normal/g,normal>0?4:.25)
   maximo=Math.max(maximo,d.d)
   pico=Math.max(pico,y/g)
  }
  return {coste,sistema,maximo,pico,peor}
 }
 const varianza=new Float64Array(cantidad)
 for(let iter=0;iter<6;iter++){
  const {coste,sistema,maximo,pico}=evaluar(true)
  pasos.push({coste,maximo,pico})
  if(coste<.0000001)break
  for(let i=0;i<cantidad;i++){
   sistema.termino(i,[1],-varianza[i],.00056)
   if(i>=3)sistema.termino(i-3,[-1,0,0,1],varianza[i-3]-varianza[i],.003)
   if(i>=6)sistema.termino(i-6,[1,0,0,-2,0,0,1],-varianza[i-6]+2*varianza[i-3]-varianza[i],.004)
  }
  const d=sistema.resolver()
  const inicial=activos.map(f=>planes[f].root.slice())
  const mover=t=>{
   for(const [i,f] of activos.entries()){
    if(bloqueado(f))continue
    const m=planes[f]
    for(let j=0;j<3;j++){
     const lim=limite(f,j)
     m.root[j]=limitar(inicial[i][j]+d[3*i+j]*peso(j)*t,base[f][j]-lim,base[f][j]+lim)
    }
   }
  }
  let mejora=false
  for(const t of [1,.5,.25,.125]){
   mover(t)
   const candidato=evaluar(false)
   if(candidato.coste<coste&&candidato.peor<.00015){mejora=true;break}
  }
  if(!mejora){mover(0);break}
  for(const f of activos)for(let j=0;j<3;j++)varianza[k(f)+j]=(planes[f].root[j]-base[f][j])/peso(j)
 }
 let claves=0,correccionM=0
 for(const f of activos){
  const m=planes[f]
  m.root=m.root.map((v,j)=>base[f][j]+(v-base[f][j])*factor)
  let final=pose(f)
  if(final.apoyos.some((v,j)=>v>pies[f].errores[j]+.00015)){
   m.root=base[f];final=pose(f)
  }
  const c=final.c,d=c.distanceTo(cm[f]);cm[f]=c
  if(d>1e-6)claves++
  correccionM=Math.max(correccionM,d)
 }
 return {claves,correccionM,pasos}
}

export function proyectarDinamica(rig,planes,opciones={}){
 const {intensidad=1,limiteM=.27,frenada=0,equilibrio=0,tramos=[]}=opciones
 const {fps,friccion,estados}=parametros(opciones,planes.length)
 exigir([equilibrio,frenada,intensidad,...tramos.map(t=>t.intensidad)].every(v=>Number.isFinite(v)&&v>=0&&v<=1),'Intensidad fuera de rango')
 exigir(Number.isFinite(limiteM)&&limiteM>=0,'Límite inválido')
 const cm=planes.map(m=>{resolverPoseNativa(rig,m);return centro(masaArticulada(rig.bones))})
 const ajuste=frenada?amortiguar(rig,planes,estados,cm,fps,friccion,frenada,tramos):{claves:0,correccionM:0}
 const presiones=equilibrio?proyectarPresiones(rig,planes,estados,cm,fps,friccion,equilibrio,tramos):null
 const vuelos=[]
 for(const {a,b} of tramosDeVuelo(estados)){
  const duracion=(b-a)/fps
  const proyeccion=tramos.find(t=>t.inicio<b&&t.fin>a+1)?.intensidad??intensidad
  const desplazamientos=[]
  let maximo=0
  for(let f=a+1;f<b;f++){
   const d=arcoDinamico(cm[a],cm[b],(f-a)/(b-a),duracion).sub(cm[f])
   maximo=Math.max(maximo,d.length())
   desplazamientos.push(d)
  }
  const aplicado=Math.min(proyeccion,limiteM/Math.max(maximo,1e-12))
  if(aplicado>0)for(let f=a+1;f<b;f++)trasladar(planes[f],desplazamientos[f-a-1].multiplyScalar(aplicado),rig.scale)
  const salida=cm[b].clone().sub(cm[a]).divideScalar(duracion)
  salida.y+=.5*duracion*g
  vuelos.push({despegue:a,recepcion:b,duracion,velocidadObjetivo:salida.toArray(),aplicado,correccionM:aplicado*maximo,residuoObjetivoM:(1-aplicado)*maximo})
 }
 return {gravedad:g,ajuste,presiones,vuelos}
}

// Presión equivalente en Y=0 para fuerzas paralelas sobre apoyos a alturas
// distintas. El punto de aplicación conserva la identificación de su ventana.
function puntosDeApoyo(m,ventana){
 const grupo=m.grupos[ventana.grupo]
 let bajo=Infinity
 for(const q of grupo)bajo=Math.min(bajo,q.p[q.i*3+1])
 const puntos=[]
 for(const q of grupo){
  const i=q.i*3,p=q.p
  if(p[i+1]<=bajo+.005)puntos.push({x:p[i],y:p[i+1],z:p[i+2]})
 }
 return puntos
}

export function auditarDinamica(bytes,opciones){
 const {frames,clip='parkour'}=opciones
 exigir(clip==='parkour','Se requiere el clip parkour')
 const {fps,masaKg,friccion,estados,ventanas}=parametros(opciones,frames+1)
 const m=prepararPielParkour(bytes,frames,fps)
 const nombres=new Set(segmentos.flatMap(s=>[s.a,s.b]))
 const enlaces=m.huesos.flatMap((h,k)=>nombres.has(m.nombres[k])?[{nombre:m.nombres[k],origen:new Vector3().setFromMatrixPosition(h.inv.clone().invert()),k}]:[])
 exigir(enlaces.length===nombres.size,'Esqueleto incompleto')
 const huesos=Object.fromEntries(enlaces.map(t=>[t.nombre,{p:new Vector3()}]))
 const matriz=new Matrix4()
 const filas=estados.map((estado,f)=>{
  m.clave(f,f,0)
  for(const {nombre,origen,k} of enlaces)huesos[nombre].p.copy(origen).applyMatrix4(matriz.fromArray(m.matrices,k*16))
  const masas=masaArticulada(huesos)
  if(estado.length)for(const p of m.partes)p.posar(f,f,0)
  const base=estado.map(v=>puntosDeApoyo(m,v))
  return {masas,cm:centro(masas),base}
 })
 const cargas=ventanas.map(p=>({id:p.id,lado:p.lado,efector:p.mano?'mano':'pie',inicio:p.inicio,fin:p.fin,medibles:0,indeterminadas:0,impulsoNormalNs:0,picoN:0}))
 const resumen={claves:filas.length,apoyadas:0,vuelo:0,sinCompresion:0,excesosFriccion:0,sinEquilibrio:0,picoEnPesos:0,desvioPresionM:0,residuoVueloMps2:0,friccionNecesaria:0}
 const serie=[]
 for(let f=1;f<frames;f++){
  const m=presionArticulada(filas[f-1].masas,filas[f].masas,filas[f+1].masas,fps)
  const [x,y,z]=m.reaccion,apoyos=estados[f]
  const dato={f,centro:m.centro,fuerzaN:m.reaccion.map(a=>a*masaKg),ventanas:apoyos.map(v=>v.id)}
  if(!apoyos.length){
   resumen.vuelo++
   dato.residuoMps2=Math.hypot(x,y,z)
   resumen.residuoVueloMps2=Math.max(resumen.residuoVueloMps2,dato.residuoMps2)
  }else{
   resumen.apoyadas++
   resumen.picoEnPesos=Math.max(resumen.picoEnPesos,y/g)
   dato.normalPorApoyoN=null
   if(y<=0)resumen.sinCompresion++
   else{
    const mu=Math.hypot(x,z)/y
    resumen.friccionNecesaria=Math.max(resumen.friccionNecesaria,mu)
    dato.friccion=mu
    if(mu>friccion)resumen.excesosFriccion++
    const puntos=filas[f].base.flatMap((n,pata)=>n.map(p=>({pata,x:p.x-p.y*x/y,z:p.z-p.y*z/y})))
    const borde=contorno(puntos)
    dato.presionXZ=m.presion
    const reparto=distribuir(borde,{x:m.presion[0],z:m.presion[1]},apoyos.length)
    const hull=huellaConvexa(borde)
    const d=hull?hull(...m.presion).d:null
    dato.desvioPresionM=d
    if(d!==null)resumen.desvioPresionM=Math.max(resumen.desvioPresionM,d)
    if(!reparto)resumen.sinEquilibrio++
    else if(mu<=friccion){
     dato.normalPorApoyoN=reparto.map(r=>r*y*masaKg)
     if(apoyos.length===1&&!apoyos[0].mano&&borde.length>=3){
      const min=Math.min(...borde.map(q=>q.z)),max=Math.max(...borde.map(q=>q.z))
      if(max-min>.015){
       // Interpolar entre centros longitudinales de presión. La normal total
       // y su momento en el plano sagital coinciden con la reacción resuelta.
       const avance=(m.presion[1]-min)/(max-min)
       const atras=Math.max(0,1-2*avance),punta=Math.max(0,2*avance-1)
       dato.planta={avance,talonN:atras*y*masaKg,medioN:(1-atras-punta)*y*masaKg,puntaN:punta*y*masaKg}
      }
     }
    }
   }
   for(const [j,v] of apoyos.entries()){
    const c=cargas[v.id],n=dato.normalPorApoyoN?.[j]
    if(n===undefined)c.indeterminadas++
    else{c.medibles++;c.picoN=Math.max(c.picoN,n);c.impulsoNormalNs+=n/fps}
   }
  }
  serie.push(dato)
 }
 const vuelos=tramosDeVuelo(estados).map(({a,b})=>{
  const d=(b-a)/fps,salida=filas[b].cm.clone().sub(filas[a].cm).divideScalar(d)
  salida.y+=.5*g*d
  const recepcion=salida.clone();recepcion.y-=g*d
  let desviacionM=0
  const lx=[]
  for(let f=a;f<b;f++){
   const iz=filas[f],de=filas[f+1]
   let L=0
   for(const [k,p] of iz.masas.entries()){
    const q=de.masas[k]
    L+=segmentosKg[k]*fps*((p.y-iz.cm.y)*(q.z-de.cm.z)-(p.z-iz.cm.z)*(q.y-de.cm.y))
   }
   lx.push(L)
  }
  const momentoXPorKg={min:Math.min(...lx),max:Math.max(...lx),rango:Math.max(...lx)-Math.min(...lx)}
  for(let f=a+1;f<b;f++)desviacionM=Math.max(desviacionM,filas[f].cm.distanceTo(arcoDinamico(filas[a].cm,filas[b].cm,(f-a)/(b-a),d)))
  const velocidad=f=>filas[f+1].cm.clone().sub(filas[f].cm).multiplyScalar(fps)
  const impulsoAgrupado=(i,j)=>{
   const p=velocidad(j).sub(velocidad(i));p.y+=g*(j-i)/fps
   return p.multiplyScalar(masaKg).toArray()
  }
  return {despegue:a,recepcion:b,duracion:d,desviacionM,momentoXPorKg,salidaObjetivoMps:salida.toArray(),recepcionObjetivoMps:recepcion.toArray(),
   impulsoDespegueNs:impulsoAgrupado(Math.max(0,a-3),a),impulsoRecepcionNs:impulsoAgrupado(b-1,Math.min(frames-1,b+2))}
 })
 const avisos=[]
 if(!resumen.apoyadas)avisos.push('Sin apoyos medibles')
 if(resumen.excesosFriccion)avisos.push('Demanda de fricción excesiva')
 if(resumen.sinCompresion)avisos.push('Carga normal no positiva')
 if(resumen.sinEquilibrio)avisos.push('Presión fuera de huella o huella insuficiente')
 if(resumen.residuoVueloMps2>.01)avisos.push('Trayectoria de vuelo sin cierre balístico')
 return {metodo:'dinamica-centroidal/1',fps,masaKg,friccion,gravedad:g,viable:!avisos.length,avisos,resumen,vuelos,cargas,serie,
  limites:['Masa supuesta. Modelo articulado de 16 segmentos, dos puntos por segmento. Las reacciones son las requeridas por el movimiento.',
   'Ventanas de contacto declaradas. Apoyos horizontales, huella de los vértices del efector a 5 mm de su mínimo local. Requiere control de contacto independiente.',
   'El momento angular discreto en torno a X se mide en m²/s por unidad de masa. Se informa, sin exigir que el torso rote en un único plano.',
   'El reparto exige fuerzas paralelas, fricción suficiente y centro de presión admisible. No prueba torsión axial, fricción rotacional ni capacidad muscular.',
   'Impulsos requeridos en las tres claves más próximas al despegue y a la recepción. Los de cada apoyo suman solo muestras con reparto factible.']}
}

