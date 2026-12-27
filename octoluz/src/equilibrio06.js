// SPDX-License-Identifier: MIT
// Proyección de las posiciones y la carga sobre el esqueleto ya animado.
// Se resuelve en metros y segundos. No se modifican las ventanas de contacto.
import {progresion10} from './resorte10.js'
import {Vector3,Quaternion} from 'three'
import {abrirGLB} from './face-glb.js'
import {segmentos,masaArticulada} from './body-segments.js'
import {bandas} from './body-balance.js'
import {reaccion,huellaConvexa} from './body-coupled.js'
import {arcoDinamico} from './dinamica05.js'
import {contorno} from './body-forces.js'
const V=(...v)=>new Vector3(...v),Q=()=>new Quaternion(),g=9.81
const kg=segmentos.flatMap(a=>[a.masa/2,a.masa/2])
const centro=p=>p.reduce((c,v,i)=>c.addScaledVector(v,kg[i]),V())
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
const dentro=(f,a)=>a.inicio<=f&&f<a.fin
const lados=['Left','Right']
function puntosContacto(bytes){
 const {doc,leer}=abrirGLB(bytes),h=doc.skins[0].joints.map(i=>doc.nodes[i].name)
 const a=doc.meshes[0].primitives[0].attributes
 const P=leer(a.POSITION,'VEC3'),W=leer(a.WEIGHTS_0,'VEC4'),J=leer(a.JOINTS_0,'VEC4',[5121,5123])
 const grupos=Object.fromEntries(lados.flatMap(l=>['Foot','Hand'].map(k=>[l+k,[]])))
 const tipo=h.map(n=>n.match(/^(Left|Right)(Hand|Foot|Toe)/)?.[0].replace('Toe','Foot'))
 for(let i=0;i<P.length/3;i++){
  const suma={}
  for(let j=4*i;j<4*i+4;j++){
   const k=tipo[J[j]]
   if(k)suma[k]=(suma[k]??0)+W[j]
  }
  for(const k in suma)if(suma[k]>=.5)grupos[k].push({i,p:V().fromArray(P,i*3)})
 }
 return grupos
}
function huella(grupo,h,altura){
 const puntos=grupo.map(({p})=>p.clone().sub(h.rest).applyQuaternion(h.w).add(h.p))
 let y=Infinity
 for(const p of puntos)y=Math.min(y,p.y)
 const borde=contorno(puntos.filter(p=>p.y<=y+.004))
 if(borde.length<3)throw Error('No hay superficie para sostener la carga')
 const c=borde.reduce((s,p)=>s.add(p),V()).divideScalar(borde.length)
 return {borde,c,y:altura+.5*(y-altura+c.y-altura)}
}
function leerClave(rig,raiz,giros,f){
 const b={}
 function añadir(h){
  if(!h)return
  if(b[h.node])return b[h.node]
  const padre=añadir(h.parent)
  const w=Q().fromArray(giros.get(h.node).values,4*f).normalize()
  const p=padre?h.offset.clone().applyQuaternion(padre.w).add(padre.p):V().fromArray(raiz.values,3*f)
  if(padre)w.premultiply(padre.w)
  return b[h.node]={p,w,padre,rest:h.rest}
 }
 const huesos=Object.fromEntries([...rig.joints].map(([k,h])=>[k,añadir(h)]))
 const masas=masaArticulada(huesos)
 return {huesos,p:masas,c:centro(masas)}
}
// Cambios de traslación de pelvis con cinemática inversa del miembro apoyado.
// La dirección del pliegue se transporta con el eje largo para evitar un salto de polo.
function cadena(b,lado,mano,libre=0){
 const claves=(mano?['Arm','ForeArm','Hand']:['UpLeg','Leg','Foot']).map(n=>lado+n)
 const [a,u,e]=claves.map(n=>b[n].p)
 const eje=e.clone().sub(a).normalize(),L=u.distanceTo(a),M=u.distanceTo(e)
 const polo=u.clone().sub(a);polo.addScaledVector(eje,-polo.dot(eje)).normalize()
 const tope=L+M
 return {claves,mano,tope,L,M,calcular(d){
  const A=a.clone().add(d)
  const v=e.clone().sub(A)
  if(libre)v.addScaledVector(d,libre)
  const l=v.length()
  const altura=lim(l,Math.abs(L-M)+1e-6,tope-1e-6)
  v.normalize()
  const h=(L*L-M*M+altura*altura)/(2*altura),s=Math.sqrt(Math.max(0,L*L-h*h))
  const B=polo.clone().applyQuaternion(Q().setFromUnitVectors(eje,v)).multiplyScalar(s).addScaledVector(v,h).add(A)
  return {A,B,E:v.multiplyScalar(altura).add(A),l}
 }}
}
function orientar(b,ang){
 const q=Q().setFromAxisAngle(V(1,0,0),ang.x).premultiply(Q().setFromAxisAngle(V(0,0,1),ang.z))
 const origen=b.Spine.p
 for(const k of Object.keys(b)){
  if(/Leg|Foot|Toe|Hips/.test(k))continue
  b[k].p=b[k].p.clone().sub(origen).applyQuaternion(q).add(origen)
 }
 return q
}
function pose(m,d,ang){
 const b={}
 for(const k of Object.keys(m.huesos))b[k]={p:m.huesos[k].p.clone().add(d)}
 const alcances=[],codos=[];orientar(b,ang)
 for(const c of m.cadenas){
  const {B,E,l}=c.calcular(c.mano?b[c.claves[0]].p.clone().sub(m.huesos[c.claves[0]].p):d)
  const [,n,k]=c.claves
  b[n].p=B;b[k].p=E
  const punta=k+(c.mano?'Middle3':'')
  const t=c.mano?punta:k.replace('Foot','ToeBase')
  b[t].p=m.huesos[t].p.clone().add(E.clone().sub(m.huesos[k].p))
  alcances.push(l)
  if(c.mano&&c.previa){
   const [a,u,e]=c.claves.map(k=>m.huesos[k]),A=b[c.claves[0]].p
   const x=Q().setFromUnitVectors(u.p.clone().sub(a.p).normalize(),B.clone().sub(A).normalize()).multiply(a.w)
   const z=Q().setFromUnitVectors(e.p.clone().sub(u.p).normalize(),E.clone().sub(B).normalize()).multiply(u.w)
   codos.push(c.previa.angleTo(x.invert().multiply(z)))
  }
 }
 const p=masaArticulada(b)
 return {p,c:centro(p),alcances,codos}
}
function trasladada(m,d){
 return {p:m.p.map(p=>p.clone().add(d)),c:m.c.clone().add(d)}
}
function escribir(m,raiz,giros,f,d,ang){
 const b0=Object.fromEntries(Object.entries(m.huesos).map(([k,h])=>[k,{p:h.p}]))
 const cambio=orientar(b0,ang)
 const {Hips,Spine}=m.huesos
 Hips.w.clone().invert().multiply(cambio).multiply(Spine.w).normalize().toArray(giros.get('Spine').values,f*4)
 for(let j=0;j<3;j++)raiz.values[f*3+j]+=d.getComponent(j)
 for(const c of m.cadenas){
  const inicio=c.claves[0]
  const correccion=c.mano?b0[inicio].p.clone().sub(m.huesos[inicio].p):V()
  const {A,B,E}=c.calcular(d.clone().add(correccion))
  for(const p of [A,B,E])p.sub(correccion)
  const [a,u,e]=c.claves.map(k=>m.huesos[k])
  const alinear=(h,k,p,q)=>Q().setFromUnitVectors(k.p.clone().sub(h.p).normalize(),q.clone().sub(p).normalize()).multiply(h.w)
  const superior=alinear(a,u,A,B),inferior=alinear(u,e,B,E)
  const padre=c.mano?cambio.clone().multiply(a.padre.w):a.padre.w
  const rot=[padre.clone().invert().multiply(superior),superior.clone().invert().multiply(inferior),inferior.clone().invert().multiply(e.w)]
  c.claves.forEach((k,j)=>rot[j].normalize().toArray(giros.get(k).values,f*4))
 }
}
export function equilibrar(bytes,rig,raiz,canales,op){
 const {fps,apoyos,contactos,friccion}=op,N=raiz.values.length/3
 const porNodo=new Map(canales.map(t=>[t.node,t])),porNombre=new Map(canales.map(t=>[t.nombre,t]))
 const grupos=puntosContacto(bytes)
 const ventanas=[...apoyos,...contactos].map(p=>({...p,mano:!!p.objetivo}))
 const claves=[],activos=[],vuelos=[],M=f=>claves[f]
 // Índices de las articulaciones que puede alterar la proyección.
 const bisagras=lados.flatMap(l=>[[l+'Arm',l+'ForeArm',l+'Hand'],[l+'UpLeg',l+'Leg',l+'Foot']])
 const flexion=(a,b,c)=>b.clone().sub(a).angleTo(c.clone().sub(b))
 const perfiles=new Map()
 const soles=lados.map(l=>grupos[l+'Foot'].map(p=>p.p.clone().sub(rig.bones[l+'Foot'].rest)))
 function despeje(m){
  let minimo=Infinity
  for(const [i,lado] of lados.entries()){
   const h=m.huesos[lado+'Foot'],p=V()
   for(const v of soles[i]){
    p.copy(v).applyQuaternion(h.w).add(h.p)
    minimo=Math.min(minimo,p.y)
   }
  }
  return minimo
 }
 for(let f=0;f<N;f++){
  let m=leerClave(rig,raiz,porNodo,f)
  if(op.plan.ajuste.suela11){
   // La flexión y el filtrado angular cambian la altura real de la zapatilla.
   // Resolver IK sin desplazar la pelvis, antes de calcular cargas y centro de masa.
   for(const [i,lado] of lados.entries()){
    if(!op.cambios.some(v=>v.lado===lado&&v.A<f&&f<v.B))continue
    const h=m.huesos[lado+'Foot'],p=V()
    let y=Infinity
    for(const v of soles[i])y=Math.min(y,p.copy(v).applyQuaternion(h.w).add(h.p).y)
    const borde=op.plan.ajuste.red12&&op.cambios.some(v=>v.lado===lado&&(v.A+1===f||v.B-1===f))
    const elevar=Math.max(0,op.plan.ajuste.suela11+(borde?(op.plan.ajuste.borde12??.011):0)-y)
    if(!elevar)continue
    const c=cadena(m.huesos,lado,false),d=V(0,-elevar,0)
    const {A,B,E,l}=c.calcular(d)
    m.cadenas=[{...c,calcular:()=>({A:A.sub(d),B:B.sub(d),E:E.sub(d),l})}]
    escribir(m,raiz,porNombre,f,V(),V())
    m=leerClave(rig,raiz,porNodo,f)
   }
  }
  claves.push(m);m.suelo=despeje(m)
  const base=ventanas.filter(v=>dentro(f,v))
  if(op.plan.ajuste.apoyo12&&base.length===1&&!base[0].mano&&!base[0].altura){
   const pie=base[0],proximo=apoyos.filter(p=>p.inicio>=pie.fin).sort((a,b)=>a.inicio-b.inicio)[0]
   const anterior=apoyos.filter(p=>p.fin<=pie.inicio).sort((a,b)=>b.inicio-a.inicio)[0]
   const rapido=proximo&&proximo.inicio-pie.inicio<=10&&proximo.lado!==pie.lado
   if(rapido&&anterior&&pie.inicio-anterior.inicio<=10&&pie.fin-pie.inicio>=4){
    const u=(f-pie.inicio)/(pie.fin-pie.inicio-1)
    const objetivo=(op.plan.ajuste.match13?34+11*Math.sin(Math.PI*u)-5*u:39+12*Math.sin(Math.PI*u)-6*u)*Math.PI/180
    m.pisada12={objetivo,lado:pie.lado,peso:op.plan.ajuste.apoyo12*1500}
   }
  }
  m.cadenas=base.map(v=>cadena(m.huesos,v.lado,v.mano))
  m.reposo=bisagras.map(h=>flexion(...h.map(k=>m.huesos[k].p)))
  for(const [j,v] of base.entries())if(v.mano&&v.inicio===f&&f>0){
   const anterior=M(f-1).huesos
   m.cadenas[j].previa=anterior[v.lado+'Arm'].w.clone().invert().multiply(anterior[v.lado+'ForeArm'].w)
  }
  if(!base.length)continue
  // Conservar la planta en la aproximación y en la salida. El pie libre
  // sigue progresivamente la traslación de pelvis lejos de las anclas.
  for(const lado of lados)if(!base.some(v=>!v.mano&&v.lado===lado)){
   const dt=Math.min(...apoyos.filter(p=>p.lado===lado).map(p=>Math.max(p.inicio-f,f-p.fin+1)))
   if(dt<5)m.cadenas.push(cadena(m.huesos,lado,false,Math.max(0,(dt-1)/4)))
  }
  m.i=activos.length;activos.push(f)
  const pies=base.map(v=>{
   if(!perfiles.has(v)){
    const k=v.lado+(v.mano?'Hand':'Foot')
    perfiles.set(v,huella(grupos[k],m.huesos[k],v.objetivo?.[1]??v.altura??0))
   }
   return perfiles.get(v)
  })
  m.apoyo=pies.reduce((p,a)=>p.add(a.c),V()).divideScalar(pies.length)
  if(op.plan.pisada10&&base.length===1&&!base[0].mano&&f<op.plan.recepciones.at(-1)){
   m.apoyo.z+=progresion10(pies[0],base[0],f,op.plan.ajuste.rodadura??.86)
  }
  m.y=pies.reduce((p,a)=>p+a.y,0)/pies.length
  m.hull=huellaConvexa(pies.flatMap(a=>a.borde),.42)
  m.mano=base[0].mano
 }
 if(activos[0]!==0||activos.at(-1)!==N-1)throw Error('Se requieren apoyos en los extremos')
 for(let j=1;j<activos.length;j++){
  const a=activos[j-1],b=activos[j]
  for(let f=a+1;f<b;f++)M(f).aire={a,b,t:(f-a)/(b-a)}
  if(b>a+1)vuelos.push({a,b})
 }
 // En el vuelo de salida del doble apoyo no se puede bajar el centro
 // de masa sin desplazar también los dos pies. Reservar la profundidad
 // de la suela antes de ajustar el arco, incluyendo el margen de barrido.
 for(const {a,b} of vuelos){
  const contacto=contactos.find(p=>p.fin===a+1)
  if(!contacto)continue
  const o=op.plan.ruta[contacto.etapa]
  if(o.accion!=='doble')continue
  for(let f=a+1;f<b;f++){
   const m=M(f)
   for(const [i,lado] of lados.entries()){
    const pie=m.huesos[lado+'Foot'],p=V()
    for(const v of soles[i]){
     p.copy(v).applyQuaternion(pie.w).add(pie.p)
     if(p.z<o.min[2]-.20||p.z>o.max[2]+.01)continue
     m.margen=Math.min(m.margen??Infinity,p.y-o.h)
    }
   }
  }
 }
 // Reserva de la suela libre sobre la plataforma, calculada a partir de
 // la geometría del pie y de la proyección vertical del obstáculo real.
 for(const {a,b} of vuelos){
  const plataforma=op.plan.ruta.find(x=>x.accion==='trepa')
  if(!plataforma||!apoyos.some(v=>v.inicio===b&&v.altura===plataforma.h))continue
  for(let f=a+1;f<b;f++){
   const m=M(f)
   for(const [i,lado] of lados.entries()){
    const pie=m.huesos[lado+'Foot'],p=V()
    if(pie.p.z<plataforma.min[2]+.02)continue
    for(const v of soles[i]){
     p.copy(v).applyQuaternion(pie.w).add(pie.p)
     if(p.z>plataforma.min[2]-.1&&p.z<plataforma.max[2]+.1)
      m.margen=Math.min(m.margen??Infinity,p.y-plataforma.h)
    }
   }
  }
 }
 let dureza=1,refinar=false
 const D=activos.map(()=>V()),R=activos.map(()=>V()),T=fps**2,n=D.length*5
 function calcular(derivar){
  const sistema=derivar?bandas(n,15):null,F=[],J=[]
  let coste=0,peor=0,exceso=0,pico=0,fric=0
  const agregar=(i,a,b,w)=>{coste+=w*b*b;sistema?.termino(i,a,b,w)}
  for(const f of activos){
   const m=M(f),d=D[m.i],ang=R[m.i],u=pose(m,d,ang),eps=.00001
   F[f]=u
   if(derivar)J[f]=[0,1,2,3,4].map(j=>{
    const a=d.clone(),b=ang.clone(),t=j<3?a:b,k=j<3?j:2*(j-3)
    t.setComponent(k,t.getComponent(k)+eps)
    const v=pose(m,a,b)
    return {p:v.p.map((p,i)=>p.sub(u.p[i]).divideScalar(eps)),c:v.c.sub(u.c).divideScalar(eps),
     l:v.alcances.map((x,i)=>(x-u.alcances[i])/eps),codos:v.codos.map((x,i)=>(x-u.codos[i])/eps)}
   })
   if(refinar)for(const [j,q] of u.codos.entries()){
    if(q>.702)agregar(m.i*5,J[f]?.map(s=>s.codos[j]),.702-q,480)
   }
   for(const [j,l] of u.alcances.entries()){
    const a=m.cadenas[j],err=l-a.tope*(a.mano?.965:.966)
    if(err>0)agregar(m.i*5,J[f]?.map(s=>s.l[j]),-err,12000)
    if(!a.mano){
     const {L,M:distal}=a
     const theta=v=>Math.acos(lim((v*v-L*L-distal*distal)/(2*L*distal),-.99999,.99999))
     const angulo=theta(l),anterior=claves[f-1]
     if(op.plan.ajuste.apoyo12&&m.pisada12&&m.pisada12.lado+'UpLeg'===a.claves[0]){
      const {objetivo,peso}=m.pisada12
      const jac=derivar?J[f].map(s=>s.l[j]):[]
      const meta=Math.sqrt(L*L+distal*distal+2*L*distal*Math.cos(objetivo))
      agregar(m.i*5,jac,meta-l,peso)
     }
     const q=anterior?.cadenas.findIndex(b=>b.claves[0]===a.claves[0])??-1
     if(q>=0&&anterior.i!==undefined){
      const orig=F[f-1].alcances[q],d=angulo-theta(orig)
      const grad=v=>-v/(L*distal*Math.max(.2,Math.sin(theta(v))))
      const jac=derivar?[...J[f-1].map(s=>-s.l[q]*grad(orig)),...J[f].map(s=>s.l[j]*grad(l))]:[]
      if(Math.abs(d)>.63)agregar(m.i*5-5,jac,lim(d,-.63,.63)-d,240)
      agregar(m.i*5-5,jac,-d,.075)
     }
    }
    exceso=Math.max(exceso,l-a.tope)
   }
   for(let j=0;j<5;j++){
    const i=m.i*5+j,v=j<3?D:R,k=j<3?j:2*(j-3),x=v[m.i].getComponent(k)
    agregar(i,[1],-x,j===1?12:j<3?2.2:1.6)
    if(m.mano&&m.y>.82&&m.cadenas.filter(a=>a.mano).length===2){
     const borde=op.plan.ruta[2].min[2],p=m.huesos.Hips.p,distancia=p.z+x-borde
     if(j===2&&distancia>-.21)agregar(i,[1],-.21-distancia,4000)
     if(j===1&&p.y+x<m.y+.17)agregar(i,[1],m.y+.17-p.y-x,1000)
    }
    if(m.i){
     const dt=f-activos[m.i-1],anterior=v[m.i-1].getComponent(k)
     agregar(i-5,[-1,0,0,0,0,1],anterior-x,(j<3?3:12)/dt)
    }
    const tope=j===1?.12:j<3?.24:.19
    if(Math.abs(x)>tope)agregar(i,[1],lim(x,-tope,tope)-x,180)
   }
  }
  // Penalizar la segunda diferencia de flexión EN el solucionador. Incluir
  // la aproximación y la salida con su rotación libre real como condición de
  // borde. Los apoyos se conservan también al suavizar el codo y la rodilla.
  for(const f of activos){
   const m=M(f)
   for(const [j,c] of m.cadenas.entries()){
    if(!c.mano&&f>270)continue
    const k=bisagras.findIndex(h=>h[0]===c.claves[0])
    let indices=[],d=0
    for(const salto of [-1,0,1]){
     const vecino=M(f+salto)
     if(!vecino)continue
     const idx=vecino.cadenas.findIndex(h=>h.claves[0]===c.claves[0])
     const signo=salto?1:-2
     if(idx<0){d+=signo*vecino.reposo[k];continue}
     const l=F[f+salto].alcances[idx],{L,M:s}=c
     const ang=Math.acos(lim((l*l-L*L-s*s)/(2*L*s),-.99999,.99999))
     d+=signo*ang
     indices.push({o:vecino.i*5,v:derivar?J[f+salto].map(v=>-signo*v.l[idx]*l/(L*s*Math.max(.2,Math.sin(ang)))):[]})
    }
    if(f<1||f>=N-1)continue
    const transicion=op.plan.ajuste.match13&&f>0&&op.cambios.some(v=>v.A-1<=f&&f<=v.B+1)
    agregar(indices[0].o,indices.flatMap(q=>q.v),-d,c.mano?1.7:transicion?6.8:.64)
   }
  }
  for(const {a,b} of vuelos)for(let f=a+1;f<b;f++){
   const m=M(f),c=arcoDinamico(F[a].c,F[b].c,m.aire.t,(b-a)/fps)
   const d=c.sub(m.c)
   F[f]=trasladada(m,d)
   const falta=Math.max(.009-m.suelo,refinar&&Number.isFinite(m.margen)?.014-m.margen:-Infinity)-d.y
   if(falta>0){
    const t=m.aire.t,grad=derivar?[...J[a].map(v=>(1-t)*v.c.y),...J[b].map(v=>t*v.c.y)]:[]
    agregar(5*M(a).i,grad,falta,refinar?80000:12000)
   }
  }
  for(const f of activos){
   if(!f||f===N-1)continue
   const m=M(f),{x,y,z,mx,mz}=reaccion(F[f-1].p,F[f].p,F[f+1].p,kg,fps)
   const Y=m.y,den=Math.max(y,2),cx=(mx+x*Y)/den,cz=(mz+z*Y)/den
   const borde=m.hull(cx,cz)
   const tx=m.apoyo.x,tz=m.apoyo.z
   const h=Math.hypot(x,z),mu=friccion*.87
   const inicio=Math.max(0,5*m.i-5),largo=Math.min(n-inicio,5*m.i+10-inicio)
   const RX=new Float64Array(largo),RZ=new Float64Array(largo),RN=new Float64Array(largo),RF=new Float64Array(largo)
   if(derivar)for(const l of [-1,0,1]){
    const q=M(f+l).aire
    for(const v of (q?[q.a,q.b]:[f+l]))for(let j=0;j<5;j++){
     const jac=J[v][j]
     const comun=q?jac.c.clone().multiplyScalar(v===q.a?1-q.t:q.t):null
     const df=(l===0?-2:1)*T,k=5*M(v).i+j-inicio
     for(let id=0;id<kg.length;id++){
      const p=F[f].p[id],r=comun||jac.p[id],w=kg[id]/g
      RX[k]+=w*df*((p.x-tx)*r.y-(p.y-Y)*r.x)
      RZ[k]+=w*df*((p.z-tz)*r.y-(p.y-Y)*r.z)
      if(!l){
       const A=F[f-1].p[id],B=F[f+1].p[id],fy=g+T*(A.y-2*p.y+B.y)
       RX[k]+=w*(r.x*fy-r.y*T*(A.x-2*p.x+B.x))
       RZ[k]+=w*(r.z*fy-r.y*T*(A.z-2*p.z+B.z))
      }
      RN[k]+=w*df*r.y
      RF[k]+=w*df*(mu*r.y-(x*r.x+z*r.z)/(h||1))
     }
    }
   }
   const indice=op.plan.recepciones?.findIndex(t=>f>=t&&f<t+6)??-1
   const c=op.plan.biomecanica?.controles
   const tope=c&&[0,3].includes(indice)?lim(5.47-.95*(c.amortiguacion+(op.plan.ajuste.absorcion??0))+.2*(indice===3),4.45,5.55):5.55
   const normal=y/g,a=lim(normal,.54,tope)
   agregar(inicio,RX,(tx*y-mx-x*Y)/g,30*dureza)
   agregar(inicio,RZ,(tz*y-mz-z*Y)/g,30*dureza)
   agregar(inicio,RN,a-normal,a===normal?.03:50*dureza)
   agregar(inicio,RN,1-normal,.007)
   if(h>mu*y)agregar(inicio,RF,(h-mu*y)/g,40*dureza)
   peor=Math.max(peor,borde.d)
   pico=Math.max(pico,normal);fric=Math.max(fric,h/den)
  }
  return {F,sistema,coste,peor,pico,fric,exceso}
 }
 const historial=[]
 for(let iter=0;iter<76;iter++){
  refinar=iter>=42
  dureza=iter<10?1:iter<19?10:iter<29?80:iter<42?600:iter<53?5:iter<64?60:1200
  const {sistema,coste,peor,pico,fric,exceso}=calcular(true)
  historial.push({iter,coste,peor,pico,fric,exceso})
  const dx=sistema.resolver(),base=D.map(d=>d.clone()),angulos=R.map(d=>d.clone())
  const mover=t=>D.forEach((d,i)=>{
   d.copy(base[i]).addScaledVector(V().fromArray(dx,i*5),t)
   R[i].copy(angulos[i]).addScaledVector(V(dx[5*i+3],0,dx[5*i+4]),t)
  })
  let aceptado=false
  for(const t of [1,.5,.25,.125,.0625,.03125,.015625,.0078125,.00390625,.001953125]){
   mover(t)
   if(calcular(false).coste<coste){aceptado=true;break}
  }
  if(!aceptado){
   mover(0)
   if(iter<64)iter=iter<10?9:iter<19?18:iter<29?28:iter<42?41:iter<53?52:63
   else break
  }
 }
 const {F}=calcular(false),delta=[]
 for(let f=0;f<N;f++){
  const m=M(f),d=m.aire?F[f].c.clone().sub(m.c):D[m.i]
  escribir(m,raiz,porNombre,f,d,m.aire?V():R[m.i]);delta.push(d.toArray())
 }
 for(const t of canales)for(let f=1;f<N;f++){
  const i=f*4,q=Q().fromArray(t.values,i)
  if(q.dot(Q().fromArray(t.values,i-4))<0)q.set(-q.x,-q.y,-q.z,-q.w).toArray(t.values,i)
 }
 return {metodo:'equilibrio-articulado/1',historial,delta,angulos:activos.map((f,i)=>[f,R[i].x,R[i].z])}
}
export function actualizarPoses(rig,raiz,canales,poses,flexion){
 const mapa=new Map(canales.map(t=>[t.node,t])),nodos=new Map([...rig.joints].map(([nombre,h])=>[h.node,nombre]))
 for(let f=0;f<poses.length;f++){
  const {huesos:b,c}=leerClave(rig,raiz,mapa,f)
  for(const l of rig.limbs)for(const grupo of [l.leg,l.arm]){
   const [a,u,e]=grupo.map(h=>b[nodos.get(h.node)].p)
   flexion[nodos.get(grupo[1].node)][f]=u.clone().sub(a).angleTo(e.clone().sub(u))*180/Math.PI
  }
  poses[f]={raiz:b.Hips.p.toArray(),centro:c.toArray(),cabeza:b.Head.p.toArray(),manoDerecha:b.RightHand.p.toArray(),manoIzquierda:b.LeftHand.p.toArray(),pieDerecho:b.RightFoot.p.toArray(),pieIzquierdo:b.LeftFoot.p.toArray()}
 }
}
