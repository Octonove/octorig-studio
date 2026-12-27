// SPDX-License-Identifier: MIT
import {Vector3,Quaternion,Euler} from 'three'
import {makeWriter,unpack,check} from './motion-glb.js'
import {direccionQ,relieveQ,presionQ,segmentosQ} from './quad-direction.js'
import {paseo,huellasQ} from './quad-cycle.js'
import {cajas} from './motion-contact.js'
import {invertirPresion} from './body-locomotion.js'
import {acoplar,auditarFisica,resumenFisico} from './body-coupled.js'

const V=(...x)=>new Vector3(...x)
const Q=()=>new Quaternion()
const limit=(v,a,b)=>Math.max(a,Math.min(v,b))
const rad=Math.PI/180
const suavizar=t=>{const s=limit(t,0,1);return s*s*(3-2*s)}
const girar=(x,y,z)=>Q().setFromEuler(new Euler(x*rad,y*rad,z*rad,'YXZ'))


export function arbol(doc){
  const skin=doc.skins?.[0],modelo=skin?.extras?.octoluzQ
  check(modelo?.patas?.length===4&&modelo.height>0,'Se requiere una piel de cuadrúpedo de OctoLuz')
  const padres=new Map(),todos=[]
  for(const node of skin.joints){
    const j=doc.nodes[node],parent=padres.get(node),local=V(...j.translation)
    const rest=local.clone()
    if(parent)rest.add(parent.rest)
    const data={name:j.name,node,local,rest,parent,pos:rest.clone(),q:Q(),w:Q()}
    for(const id of j.children??[])padres.set(id,data)
    todos.push(data)
  }
  const patas=modelo.patas.map(p=>({...p,cadena:p.huesos.map(i=>todos[i])}))
  return {todos,patas,cola:modelo.cola.map(id=>todos[id]),h:modelo.height}
}
export function actualizar(b){
  if(b.parent){
    b.pos.copy(b.local).applyQuaternion(b.parent.w).add(b.parent.pos)
    b.w.copy(b.parent.w).multiply(b.q)
  }else b.w.copy(b.q)
}
function orientar(b,q){
  b.q.copy(b.parent.w).invert().multiply(q).normalize()
  actualizar(b)
}
function mirar(b,hijo,destino){
  orientar(b,Q().setFromUnitVectors(hijo.local.clone().normalize(),destino.clone().sub(b.pos).normalize()))
}

// Envolvente convexa en XZ y punto más próximo. Los contactos de una pata
// son puntos de la suela y no el extremo de la falange.
export function interior(puntos,x,z){
  const cruz=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
  const p=puntos.slice().sort((a,b)=>a.x-b.x||a.z-b.z)
  const mitad=arr=>{
    const pila=[]
    for(const q of arr){
      while(pila.length>1&&cruz(pila.at(-2),pila.at(-1),q)<=0)pila.pop()
      pila.push(q)
    }
    pila.pop()
    return pila
  }
  const borde=[...mitad(p),...mitad(p.reverse())]
  if(borde.length<3)return null
  let d=Infinity,fuera=false,cerca
  for(let i=0;i<borde.length;i++){
    const a=borde[i],b=borde[(i+1)%borde.length]
    if(cruz(a,b,{x,z})<0)fuera=true
    const u=b.x-a.x,v=b.z-a.z
    const t=limit(((x-a.x)*u+(z-a.z)*v)/Math.max(1e-14,u*u+v*v),0,1)
    const px=a.x+u*t,pz=a.z+v*t,r=Math.hypot(x-px,z-pz)
    if(r<d){d=r;cerca={x:px,z:pz}}
  }
  return fuera?{...cerca,d}:{x,z,d:0}
}

// Masa distribuida por segmento. Aproximación para control dinámico, sin
// inventar densidad a partir del número de triángulos del artista.
export function masa(rig,clave='pos'){
  const c=V()
  for(const [i,m] of [.26,.19,.28,.065,.105].entries())c.addScaledVector(rig.todos[i][clave],m)
  for(const {cadena} of rig.patas){
    c.addScaledVector(cadena[1][clave],.017)
    c.addScaledVector(cadena[2][clave],.008)
  }
  return c
}

// Inversión discreta de ZMP = centro - (y/g)*aceleración horizontal.
// Matriz tridiagonal con extremos fijos. La referencia de presión sigue
// el triángulo de las otras tres patas y las pausas de apoyo completo.
function compensar(planes,rig,fps){
  const m=masa(rig,'rest')
  const k=m.y*fps*fps/9.81
  for(const f of planes){
    const x=m.x,z=m.z+f.avance
    let puntos=[]
    for(const o of f.objetivos)if(!o.vuelo)puntos.push(o.p)
    const cerca=interior(puntos,x,z)
    const centro=puntos.reduce((v,p)=>v.add(p),V()).divideScalar(puntos.length)
    const ajuste=puntos.length===3 ? .085 : 0
    f.soporte={x:(cerca?.x??x)*(1-ajuste)+centro.x*ajuste,z:(cerca?.z??z)*(1-ajuste)+centro.z*ajuste}
  }
  const n=planes.length
  for(const eje of ['x','z']){
    const b=new Float64Array(n),s=new Float64Array(n)
    for(let i=0;i<n;i++){
      const limite=i===0||i===n-1
      const factor=limite?1:1+2*k-k*b[i-1]
      b[i]=limite?0:k/factor
      s[i]=(planes[i].soporte[eje]+(limite?0:k*s[i-1]))/factor
    }
    for(let i=n-1;i>=0;i--){
      const f=planes[i]
      if(i<n-1)s[i]+=b[i]*s[i+1]
      const d=(s[i]-m[eje]-(eje==='z'?f.avance:0))
      f.raiz[eje]+=limit(d,-.058*rig.h,.058*rig.h)
    }
  }
}

function recorrer(rig,{frames,fps,inicioVoz,finVoz,energia,animo,giro,terreno}){
  const {h,patas}=rig,planes=[],apoyos=[],activos=[]
  const longitud=Math.min(...patas.map(({cadena:[a,,,b]})=>a.rest.y-b.rest.y))
  const separacion=Math.min(...[0,2].map(i=>patas[i+1].cadena[3].rest.z-patas[i].cadena[3].rest.z))
  const paso=Math.min(.33*h,.54*separacion,.55*longitud)
  check(paso>0,'Apoyos incompatibles con la marcha')
  // Si las huellas son anchas, desplazar primero la mano del mismo lado
  // para dejar libre el trayecto de la pata posterior.
  const dir=direccionQ(rig,{animo,giro,energia,inicioVoz,finVoz,fps},paso,separacion)
  const sueloEn=relieveQ(terreno)
  const ancho=Math.max(...patas.map(p=>Math.max(p.ancho,p.largoZ)))
  const orden=separacion-paso<1.29*ancho?[1,0,3,2]:[0,1,2,3]
  for(let i=0;i<frames;i++){
    const salida=i>=finVoz
    const ciclo=salida?(i-finVoz)/(frames-finVoz-1):Math.min(1,i/(inicioVoz-1))
    const fraccion=limit((ciclo-.055)/.89,0,1)
    // El primer apoyo de la salida recibe el impulso de la despedida.
    const ritmo=animo==='alegre' ? .14 : animo==='atento' ? -.07 : .06
    const fase=4*fraccion+(salida?1:-1)*ritmo*Math.sin(Math.PI*fraccion)
    const marcha=suavizar(fase)*suavizar(4-fase)
    // Repartir el arranque y el frenado por casi todo el primer y
    // último paso. La integral sigue siendo el recorrido completo.
    const rampa=.84
    const u=fase<rampa?fase**2/(2*rampa):fase>4-rampa?4-rampa-(4-fase)**2/(2*rampa):fase-rampa/2
    const avance=paso*((salida?1:0)+u/(4-rampa))
    const t=(i-inicioVoz)/fps,voz=suavizar((t+.1)/.4)*suavizar(((finVoz-i)/fps+.1)/.4)
    let pulso=0
    const radio=Math.max(2,Math.round(.16*fps))
    for(let j=1-radio;j<radio;j++)pulso+=(energia?.[i+j]??.45)*(radio-Math.abs(j))/radio**2
    const objetivos=patas.map(({cadena,label,suelo},j)=>{
      const tiempo=limit(fase-orden[j],0,1),v=suavizar(tiempo),vuelo=tiempo>0&&tiempo<1
      const elevate=Math.sin(Math.PI*tiempo)**2
      const n=salida?1:0
      const p=dir.huella(cadena[3].rest,n).lerp(dir.huella(cadena[3].rest,n+1),v)
      const yaw=dir.anclas[n].yaw*(1-v)+dir.anclas[n+1].yaw*v
      const piso=sueloEn(p.z)
      p.y+=Math.min(.067*h,.19*longitud)*elevate*(1.17-.34*tiempo)-suelo+piso.y
      p.x+=(j<2?1:-1)*.019*h*elevate
      if(vuelo)activos[j]=null
      else{
        if(!activos[j]){
          activos[j]={lado:label,inicio:i,ancla:p.toArray()}
          apoyos.push(activos[j])
        }
        activos[j].fin=i+1
      }
      return {p,vuelo,yaw,pitch:piso.pitch-9*elevate*Math.sin(2*Math.PI*tiempo),altura:piso.y}
    })
    const raiz=rig.todos[0].rest.clone()
    raiz.z+=avance
    raiz.y+=h*(.004*Math.sin(2.7*t)-.011*marcha*(.5+.5*Math.cos(Math.PI*fase*2)))
    const accion=dir.actuar(i,raiz,salida,u/(4-rampa),marcha)
    raiz.y+=objetivos.reduce((s,p)=>s+.25*p.altura,0)
    planes.push({objetivos,raiz,voz,pulso,marcha,fase,t,avance:raiz.z-rig.todos[0].rest.z,accion})
  }
  compensar(planes,rig,fps)
  // Suavizar la llegada a posición de diálogo y no arrastrar la pelvis en la pausa.
  for(const [i,p] of planes.entries()){
    const distancia=i<inicioVoz?inicioVoz-i:i-finVoz+1
    const s=suavizar(distancia/(.54*fps))
    p.raiz.z=(1-s)*(rig.todos[0].rest.z+p.avance)+s*p.raiz.z
    p.raiz.x=(1-s)*rig.todos[0].rest.x+s*p.raiz.x
  }
  // La desaceleración aumenta la presión hacia las patas delanteras.
  // Recalcular la transferencia lateral sin tocar el avance ni la pausa.
  const centros=planes.map(f=>{
    tronco(rig,f)
    for(const [j,{cadena,signo}] of patas.entries())resolver(cadena,signo,f.objetivos[j])
    return masa(rig)
  })
  const correccion=centros.map((c,i)=>{
    if(!i||i===frames-1)return 0
    const presion=centros[i-1].clone().add(centros[i+1]).addScaledVector(c,-2)
      .multiplyScalar(-c.y*fps**2/9.81).add(c)
    const activos=planes[i].objetivos.filter(o=>!o.vuelo).map(o=>o.p)
    const proyeccion=interior(activos,presion.x,presion.z)
    return (proyeccion?.x??presion.x)-presion.x
  })
  const lateral=invertirPresion(correccion,centros.map(c=>c.y),fps)
  for(const [i,p] of planes.entries())p.raiz.x+=limit(lateral[i],-.035*h,.035*h)
  return {planes,apoyos,paso,direccion:dir.guion}
}

function tronco(rig,f){
  const {todos:[cadera,lomo,pecho,cuello,cabeza],cola}=rig
  const {marcha,fase,voz,pulso,t}=f
  const onda=Math.sin(Math.PI*fase*.5)*marcha
  const energia=voz*(pulso-.44)
  cadera.pos.copy(f.raiz)
  const {yaw,bajar,ladear,mirar,carga}=f.accion
  const [flexion,inclinacion]=f.corregir??[0,0]
  cadera.q.copy(girar(.5*carga+flexion,yaw+2.35*onda,1.26*onda+inclinacion))
  lomo.q.copy(girar(.68*onda+.27*carga-.65*flexion,-2.61*onda,-.84*onda-.55*inclinacion))
  pecho.q.copy(girar(.72*energia+.51*carga,-1.23*onda+mirar*.09,.3*onda))
  cuello.q.copy(girar(bajar*.42+1.79*marcha*Math.sin(Math.PI*fase)+2.4*energia,mirar*.4-2.2*onda+voz*Math.sin(2.2*t)*1.6,ladear*.31))
  cabeza.q.copy(girar(bajar*.58+4.4*energia+1.6*voz*Math.sin(t*4.3),mirar*.51-voz*2.7*Math.sin(t*2.2)+2*onda,ladear*.69+voz*2.6*Math.cos(2.4*t)))
  for(const b of [cadera,lomo,pecho,cuello,cabeza])actualizar(b)
  for(const [j,b] of cola.entries()){
    const cola=f.accion.cola
    const amplitud=(j===0?7:4)*(1+.44*voz)*(cola?.impulso??1)
    b.q.copy(girar(.8*Math.sin(t*2.5-j*.44)+(cola?.rit??0)*.62,amplitud*Math.sin(t*(cola?.frecuencia??4.16)-j*.57),amplitud*.54*Math.cos(t*3.1-j*.5)))
    actualizar(b)
  }
  for(const {cadena:[superior]} of rig.patas)actualizar(superior)
}
function distal(cadena,target,flexion=0){
  const [a,,,d]=cadena
  const eje=d.rest.clone().sub(a.rest).normalize()
  const direccion=target.clone().sub(a.pos).normalize()
  const giro=Q().slerp(Q().setFromUnitVectors(eje,direccion),.86)
  // El segmento distal se recoge hacia atrás al despegar. El solucionador
  // utiliza la misma rotación al calcular alcance, balance y pose final.
  if(flexion)giro.multiply(girar(flexion,0,0))
  const deseado=target.clone().sub(d.local.clone().applyQuaternion(giro))
  return {giro,deseado}
}
function resolver(cadena,signo,{p,pitch,yaw,flexion:distalGrados,poloX=0}){
  const [a,b,c,d]=cadena
  const {giro,deseado}=distal(cadena,p,distalGrados)
  const direccion=deseado.clone().sub(a.pos),dist=direccion.length()
  const l=b.local.length(),r=c.local.length()
  const alcance=limit(dist,Math.abs(l-r)+1e-8,l+r-1e-8)
  const x=(l*l+alcance**2-r*r)/(2*alcance)
  const y=Math.sqrt(Math.max(0,l*l-x*x))
  direccion.normalize()
  const polo=V(poloX,0,signo).applyQuaternion(girar(0,yaw,0))
  polo.addScaledVector(direccion,-direccion.dot(polo)).normalize()
  const flexion=a.pos.clone().addScaledVector(direccion,x).addScaledVector(polo,y)
  mirar(a,b,flexion)
  actualizar(b)
  mirar(b,c,deseado)
  orientar(c,giro)
  orientar(d,girar(pitch,yaw,0))
  return d.pos.distanceTo(p)
}

// Se estabilizan las dos estimaciones de centro de presión simultáneamente.
// El casco se obtiene de la suela real de la piel en cada fase de apoyo.
function equilibrar(rig,planes,bytes,{fps,inicioVoz,finVoz}){
  const huellas=huellasQ(bytes,rig),h=rig.h
  const bases=planes.map(f=>f.raiz.clone())
  const soportes=planes.map(f=>f.objetivos.flatMap((p,j)=>p.vuelo?[]:huellas[j](p).map(q=>Object.assign(q,{pata:j}))))
  const altura=()=>{
    const techos=planes.map((f,i)=>{
      f.raiz.y=bases[i].y
      tronco(rig,f)
      let descenso=0
      for(const [j,{cadena}] of rig.patas.entries()){
        const [a,b,c]=cadena
        const destino=f.objetivos[j].p.clone()
        destino.y-=f.salto?.altura??0
        const {deseado}=distal(cadena,destino,f.objetivos[j].flexion)
        const d=deseado.sub(a.pos),r=b.local.length()+c.local.length()-.009*h
        descenso=Math.max(descenso,-d.y-Math.sqrt(Math.max(0,r*r-d.x*d.x-d.z*d.z)))
      }
      return descenso
    })
    const radio=Math.ceil(fps*.30)
    for(const [i,f] of planes.entries()){
      let ajuste=0
      for(let j=Math.max(0,i-radio);j<=Math.min(planes.length-1,i+radio);j++){
        ajuste=Math.max(ajuste,techos[j]-.00029*h*((j-i)*24/fps)**2)
      }
      f.raiz.y-=ajuste
    }
    const ys=planes.map(f=>f.raiz.y)
    for(const [i,f] of planes.entries()){
      let s=0
      for(let j=-3;j<=3;j++)s+=ys[limit(i+j,0,ys.length-1)]*(4-Math.abs(j))/16
      f.raiz.y=s-.002*h+(f.salto?.altura??0)-(f.reserva??0)
    }
  }
  for(let paso=0;paso<9;paso++){
    altura()
    const pose=planes.map(f=>{
      tronco(rig,f)
      for(const [j,{cadena,signo}] of rig.patas.entries())resolver(cadena,signo,f.objetivos[j])
      return {c:masa(rig),s:segmentosQ(rig)}
    })
    const dif=pose.map(({c,s},i)=>{
      if(!i||i===planes.length-1||!soportes[i].length)return V()
      const a=pose[i-1],b=pose[i+1]
      const acc=a.c.clone().add(b.c).addScaledVector(c,-2).multiplyScalar(fps*fps)
      const p=c.clone().addScaledVector(acc,-c.y/Math.max(4,9.81+acc.y))
      const q=presionQ(a.s,s,b.s,fps)
      const delta=V(),huella=soportes[i]
      const centro=huella.reduce((v,p)=>v.add(p),V()).divideScalar(huella.length)
      for(const punto of [q,p]){
        const peso=.915
        const cerca=interior(huella,centro.x+(punto.x-centro.x)/peso,centro.z+(punto.z-centro.z)/peso)
        if(!cerca||cerca.d<1e-6)continue
        delta.x+=(cerca.x*peso+centro.x*(1-peso)-punto.x)
        delta.z+=(cerca.z*peso+centro.z*(1-peso)-punto.z)
      }
      return delta.multiplyScalar(.72).clampLength(0,.27*h)
    })
    if(dif.every(v=>v.length()<.00002))break
    for(const eje of ['x','z']){
      const ajuste=invertirPresion(dif.map(p=>p[eje]),pose.map(p=>p.c.y),fps)
      for(const [i,f] of planes.entries()){
        const k=eje==='x'?1:suavizar(1+Math.max(inicioVoz-i,i-finVoz+1)/(.46*fps))
        f.raiz[eje]=bases[i][eje]+limit(f.raiz[eje]-bases[i][eje]+ajuste[i]*k,-.055*h,.055*h)
      }
    }
  }
  altura()
  const a=planes.findIndex(f=>f.salto?.altura>0)-1
  const b=planes.findLastIndex(f=>f.salto?.altura>0)+1
  if(a>=0&&b>a){
    // Tras el despegue, el centro de masas articulado describe la parábola
    // exacta de gravedad. Trasladar todos los objetivos mantiene la pose IK.
    const centro=f=>{
      tronco(rig,f)
      for(const [j,{cadena,signo}] of rig.patas.entries())resolver(cadena,signo,f.objetivos[j])
      return segmentosQ(rig).reduce((v,s)=>v.addScaledVector(s.p,s.masa),V())
    }
    const origen=centro(planes[a]),fin=centro(planes[b])
    for(let i=a+1;i<b;i++){
      const f=planes[i],delta=origen.clone().lerp(fin,(i-a)/(b-a)).sub(centro(f))
      delta.y+=f.salto.altura
      f.raiz.add(delta)
      for(const o of f.objetivos)o.p.add(delta)
    }
  }
  // El ajuste anterior prepara una trayectoria cercana. La última pasada
  // trata también alturas, cabeceo, balanceo, reacciones y fricción.
  const leer=i=>{
    const f=planes[i],limites=[]
    tronco(rig,f)
    for(const [j,{cadena,signo}] of rig.patas.entries()){
      const error=resolver(cadena,signo,f.objetivos[j])
      const [u,v,w]=cadena
      const ang=v.pos.clone().sub(u.pos).angleTo(w.pos.clone().sub(v.pos))
      limites.push(.0001-error,.17*(2.67-ang))
    }
    const seg=segmentosQ(rig)
    const pesos=[0,...seg.map(q=>q.masa)]
    return {p:[masa(rig),...seg.map(q=>q.p)],modelos:[[1],pesos],limites,
      quieto:i>=inicioVoz&&i<finVoz}
  }
  const mover=(i,j,dt)=>{
    if(a>=0&&i>=a&&i<=b||j===2&&i>=inicioVoz&&i<finVoz)return
    const f=planes[i]
    if(j<3)f.raiz.setComponent(j,f.raiz.getComponent(j)+dt*h*(j===1?.0019:.005))
    else (f.corregir??=[0,0])[j-3]+=dt*.41
  }
  const ajuste=acoplar({n:planes.length,fps,D:5,leer,mover,soportes,escala:h,maxPasos:6})
  const filas=planes.map((f,i)=>{
    const {p,modelos}=leer(i)
    return {p,pesos:modelos[1],soporte:soportes[i]}
  })
  const vuelo=planes.flatMap((f,i)=>f.salto?.altura>0?[i]:[])
  return {ajuste,fisica:auditarFisica(filas,{fps,patas:4,vuelo})}
}

export function actuarCuadrupedo(bytes,{fps=24,frames,inicioVoz,finVoz,energia,animo,giro,terreno=null,obstaculos=[],accion,intensidad=1,referencia,ritmo=false,rescate=false}={}){
  const asset=unpack(bytes),doc=asset.doc
  check(!doc.animations?.length,'Se requiere cuadrúpedo en reposo')
  check([fps,frames,inicioVoz,finVoz].every(Number.isInteger)&&fps>=12&&fps<=120&&frames<=fps*60&&
    inicioVoz>=fps&&finVoz>inicioVoz&&frames-finVoz>=fps,'Duración o pausas no válidas para marcha')
  if(energia!==undefined)check(energia.length===frames&&energia.every(x=>Number.isFinite(x)&&x>=0&&x<=1),'Energía incompatible')
  const rig=arbol(doc),writer=makeWriter(asset)
  const opciones={frames,inicioVoz,finVoz,fps,energia,animo,giro,terreno,accion,intensidad,referencia,ritmo,rescate}
  const {planes,apoyos,paso,direccion}=accion===undefined?recorrer(rig,opciones):paseo(rig,opciones)
  const balance=accion?equilibrar(rig,planes,bytes,opciones):null
  // Rebaja común de la pelvis necesaria para que ninguna pata alcance
  // su singularidad en extensión. La envolvente anticipa la frenada.
  const techos=accion?null:planes.map(f=>{
    tronco(rig,f)
    let descenso=0
    for(const [j,{cadena}] of rig.patas.entries()){
      const [a,b,c]=cadena
      const {deseado}=distal(cadena,f.objetivos[j].p,f.objetivos[j].flexion)
      const delta=deseado.sub(a.pos)
      const radio=b.local.length()+c.local.length()-.0045*rig.h
      descenso=Math.max(descenso,-delta.y-Math.sqrt(Math.max(0,radio**2-delta.x**2-delta.z**2)))
    }
    return descenso
  })
  const radio=Math.ceil(fps*.21)
  let errorIKMax=0,maxAngulo=0,articulacion=null,frameAngulo=null
  const raiz=[],tracks=rig.todos.map(j=>({node:j.node,path:'rotation',values:[]}))
  const limites=rig.patas.map(({label})=>({nombre:label,min:180,max:0,tope:154,cumple:true}))
  for(const [i,f] of planes.entries()){
    let ajuste=0
    if(!accion)for(let j=Math.max(0,i-radio);j<=Math.min(frames-1,i+radio);j++){
      ajuste=Math.max(ajuste,techos[j]-.00056*rig.h*((j-i)*24/fps)**2)
    }
    if(!accion)f.raiz.y-=ajuste
    tronco(rig,f)
    for(const [j,{cadena,signo}] of rig.patas.entries()){
      errorIKMax=Math.max(errorIKMax,resolver(cadena,signo,f.objetivos[j]))
      const [u,v,w]=cadena,limitacion=limites[j]
      const ang=v.pos.clone().sub(u.pos).angleTo(w.pos.clone().sub(v.pos))/rad
      limitacion.min=Math.min(limitacion.min,ang);limitacion.max=Math.max(limitacion.max,ang)
      limitacion.cumple=limitacion.max<=limitacion.tope
    }
    raiz.push(f.raiz.toArray())
    for(const [j,b] of rig.todos.entries()){
      const track=tracks[j],q=b.q.clone().normalize()
      if(track.prev){
        if(track.prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
        const angulo=q.angleTo(track.prev)/rad
        if(angulo>maxAngulo){maxAngulo=angulo;articulacion=b.name;frameAngulo=i}
      }
      track.prev=q
      track.values.push(...q.toArray())
    }
  }
  const name='actuacion',avance=raiz.at(-1)[2]-raiz[0][2]
  writer.clip(name,planes.map((f,i)=>i/fps),[{node:rig.todos[0].node,path:'translation',values:raiz.flat()},...tracks])
  const report={name,raiz,direccion,terreno,frames,fps,inicioVoz,finVoz,paso,avance,apoyos,errorIKMax,maxAngulo,articulacion,frameAngulo,
    colisiones:{obstaculos:cajas(obstaculos)},control:accion?'Compensación de presión puntual y segmentaria con anclas de suela':'Referencia de presión y altura común con apoyo de tres o cuatro patas'}
  if(balance){
    report.limites=limites
    report.ajusteZMP={acoplado:balance.ajuste}
    report.fisica=resumenFisico(balance.fisica,report,balance.ajuste)
  }
  return {bytes:writer.finish(),report}
}

