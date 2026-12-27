// SPDX-License-Identifier: MIT
// Decodificador temporal. Produce 25 poses completas por gesto antes de proyectar los contactos.
import {resolverPoseNativa} from './motion.js'
import {buscar13,consulta13,combinar13,firma13} from './coincidir13.js'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Vector3,Euler,Quaternion} from 'three'
const datos=readFileSync(new URL('../data/cuerpo12.json',import.meta.url))
const huella=createHash('sha256').update(datos).digest('hex')
const {art,tipos,centros,sigma,capas,N}=JSON.parse(datos)
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
const mezclar=(a,b,u)=>a+(b-a)*u
const rad=Math.PI/180
function ruido(semilla){
 let n=semilla
 const u=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)+.5)/4294967296
 return Array.from({length:6},()=>lim(Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u()),-2,2))
}
export function muestra12(tipo,segundos,semilla,velocidad=3,variacion=.62){
 const k=tipos.indexOf(tipo)
 if(![velocidad,variacion].every(Number.isFinite)||k<0||!Number.isFinite(segundos)||segundos<=0||!Number.isSafeInteger(semilla))throw Error('Condición de movimiento inválida')
 let v=[...ruido(semilla).map(x=>x*variacion),...tipos.map((_,j)=>Number(j===k)),lim((segundos-(k===0?.33:.5))*5,-1,1),lim((velocidad-3)*.65,-1,1)]
 for(const [j,{w,b}] of capas.entries()){
  v=w.map((fila,i)=>{
   const a=fila.reduce((s,n,l)=>s+n*v[l],b[i])
   return j===0?Math.tanh(a):a
  })
 }
 return centros[k].map((p,t)=>Object.fromEntries(p.map((q,i)=>[art[i],q.map((x,j)=>x+sigma[i][j]*v[3*(t*art.length+i)+j])])))
}
function pose(seq,u,inv){
 const t=lim(u,0,1)*(N-1),a=Math.min(N-2,Math.floor(t))
 return nombre=>{
  const clave=inv?nombre.replace(/Left|Right/,x=>x==='Right'?'Left':'Right'):nombre
  const p=new Vector3(...seq[a][clave]).lerp(new Vector3(...seq[a+1][clave]),t-a)
  if(inv)p.x=-p.x
  return p
 }
}
const lados=['Left','Right']
const suave=t=>{t=lim(t,0,1);return t*t*(3-2*t)}
const giro=([x,y,z])=>new Quaternion().setFromEuler(new Euler(rad*x,rad*y,rad*z,'YXZ'))
const mezcla=(p,q,u)=>n=>p(n).lerp(q(n),u)
// Construir un campo de poses continuo. El lado de apoyo manda sobre el reloj.
function ciclo(seq,t,inv){
 const fase=t-Math.floor(t)
 const lado=inv!==(Math.abs(Math.floor(t))%2===1)
 const p=pose(seq,fase,lado)
 if(fase<.16)return mezcla(p,pose(seq,1,!lado),.5*(1-suave(fase/.16)))
 if(fase>.84)return mezcla(p,pose(seq,0,!lado),.5*suave((fase-.84)/.16))
 return p
}
function transferir(m,rig,p,w,accion){
 const pelvis=p('LeftUpLeg').sub(p('RightUpLeg')),hombros=p('LeftArm').sub(p('RightArm'))
 const cuello=p('Neck'),cabeza=p('Head').sub(cuello)
 const yaw=v=>lim(-Math.atan2(v.z,v.x)/rad,-19,19)
 const roll=v=>lim(Math.atan2(v.y,v.x)/rad,-9,9)
 const incl=lim(Math.atan2(cuello.z,cuello.y)/rad,5,39)
 // Suavizar las torsiones de pelvis y hombros en oposición.
 m.hips[1]=mezclar(m.hips[1],yaw(pelvis),w*.70)
 m.hips[2]=mezclar(m.hips[2],roll(pelvis),w*.65)
 m.torso[1]=mezclar(m.torso[1],yaw(hombros)-m.hips[1],w*.92)
 m.torso[2]=mezclar(m.torso[2],roll(hombros)-m.hips[2],w*.69)
 m.torso[0]=mezclar(m.torso[0],incl-m.hips[0]+(accion?0:3),w*.66)
 m.look[0]=mezclar(m.look[0],lim(Math.atan2(cabeza.z,cabeza.y)/rad*.25,-4,12),w*.62)
 m.look[2]=mezclar(m.look[2],roll(hombros)*.32,w*.68)
 const local=giro(m.hips).multiply(giro(m.torso)).invert()
 for(const [i,lado] of lados.entries()){
  const h=m.hands[i],signo=i?-1:1
  if(h.pesoApoyo>0)continue
  const brazo=rig.limbs[i].arm
  const a=brazo[1].offset.length(),b=brazo[2].offset.length()
  const u=p(lado+'ForeArm').sub(p(lado+'Arm')).normalize(),v=p(lado+'Hand').sub(p(lado+'ForeArm')).normalize()
  // El húmero y el radio se adaptan por separado a las longitudes del actor.
  const palma=u.clone().multiplyScalar(a).addScaledVector(v,b).multiplyScalar(1/(a+b)).applyQuaternion(local)
  const codo=u.applyQuaternion(local)
  const ancho=lim(rig.bones.LeftArm.rest.distanceTo(rig.bones.RightArm.rest)/(a+b)*.17,.095,.225)
  palma.x=signo*lim(signo*palma.x,ancho,.68)
  codo.x=signo*Math.max(ancho*1.17,codo.x*signo)
  // El polo pertenece al plano del codo, no a la dirección de la muñeca.
  const eje=palma.clone().normalize()
  codo.addScaledVector(eje,-codo.dot(eje)).normalize()
  palma.clampLength(.46,.93)
  h.target=palma.toArray().map((x,k)=>mezclar(h.target[k],x,w))
  h.pole=codo.toArray().map((x,k)=>mezclar(h.pole[k],x,w*.90))
  h.forward=mezclar(h.forward,lim(5+11*palma.z,0,14),w)
  h.lift=mezclar(h.lift,lim(5+6*codo.x*signo,2,11),w)
 }
}
export function generar12(planes,loc,plan,rig,apoyos,modo){
 const {fps,escala,ajuste:{semilla11,aporte11,alto12=.87,variacion12=.6}}=plan
 if(!Number.isFinite(aporte11)||aporte11<=0||aporte11>1)throw Error('Aporte de generación fuera de rango')
 const emitir=(tipo,dt,k,v)=>modo==='media'?centros[tipos.indexOf(tipo)].map(f=>Object.fromEntries(art.map((n,k)=>[n,f[k]]))):muestra12(tipo,dt,k,v,variacion12)
 const largo=loc.piernaM/escala,registro=[]
 const mm=plan.ajuste.match13&&modo!=='media'&&modo!=='sinMatching'
 const peso=plan.ajuste.captura13??.68
 const usados=[],seleccion=new Map()
 const casar=(tipo,consultas)=>{
  const clips=buscar13(tipo,consultas)
  return clips.map(({poses,registro},k)=>{
   usados.push({tipo,...registro,A:consultas[k].A,B:consultas[k].B})
   return combinar13(consultas[k].poses,poses,peso)
  })
 }
 const pasos=apoyos.slice().sort((a,b)=>a.inicio-b.inicio)
 const segmentos=[]
 for(let i=0;i<pasos.length-1;i++){
  const a=pasos[i],b=pasos[i+1],A=a.inicio,B=b.inicio
  if(a.altura||b.altura||a.lado===b.lado||B-A<5||B-A>10||B>plan.recepciones[4]-12)continue
  if(a.fin>B||a.fin-A<3)continue
  const v=(planes[B].root[2]-planes[A].root[2])*escala*fps/(B-A)
  const g=segmentos.at(-1)
  if(g&&g.B===A){g.pasos.push({a,b});g.B=B;g.suma+=v}
  else segmentos.push({A,B,pasos:[{a,b}],suma:v})
 }
 const campos=new Map()
 for(const [j,g] of segmentos.entries()){
  const {A,B}=g,n=g.pasos.length
  if(n<2)continue
  const vel=g.suma/n,seq=emitir('carrera',(B-A)/(n*fps),semilla11+j*2539,vel)
  const serie=mm?casar('carrera',g.pasos.map(({a,b},k)=>{
   const inicio=a.inicio,fin=b.inicio,dt=(fin-inicio)/fps
   const v=(planes[fin].root[2]-planes[inicio].root[2])*escala/dt
   const propuesta=emitir('carrera',dt,semilla11+j*2539+k*31,v)
   return {...consulta13(planes,plan,inicio,fin,propuesta),A:inicio,B:fin}
  })):null
  registro.push({tipo:'carrera',A,B,velocidad:vel,pasos:n})
  for(const [k,{a,b}] of g.pasos.entries()){
   const inv=a.lado==='Right',ini=a.inicio,fin=a.fin-1
   if(mm)seleccion.set(ini,{actual:serie[k],siguiente:serie[k+1],lado:a.lado,fin})
   for(let f=ini;f<b.inicio;f++){
    const t=f<fin?.58333*(f-ini)/(fin-ini):.58333+.41667*(f-fin)/(b.inicio-fin)
    const w=suave((f-A+1)/4)*suave((B-f)/4)
    let p=ciclo(serie?.[k]??seq,t,inv)
    if(mm){
     p=pose(serie[k],t,inv)
     if(t<.18&&k>0)p=mezcla(p,pose(serie[k-1],1,!inv),.5*(1-suave(t/.18)))
     if(t>.82&&serie[k+1])p=mezcla(p,pose(serie[k+1],0,!inv),.5*suave((t-.82)/.18))
    }
    campos.set(f,{p,w})
   }
  }
 }
 for(const [f,{p,w}] of campos){
  const m=planes[f]
  transferir(m,rig,p,alto12*w,false)
  if(mm){
   // Recuperar el ángulo del húmero que se pierde al adaptar el ancho del pecho.
   resolverPoseNativa(rig,m)
   for(const [i,lado] of lados.entries()){
    const h=m.hands[i]
    if(h.pesoApoyo>0||h.anclaCarga)continue
    const [a,b]=rig.limbs[i].arm
    const real=b.p.clone().sub(a.p),objetivo=p(lado+'ForeArm').sub(p(lado+'Arm'))
    const giro=lim(Math.atan2(real.z,-real.y)-Math.atan2(objetivo.z,-objetivo.y),-.46,.46)*w*.90*alto12
    const eje=new Vector3(1,0,0).applyQuaternion(rig.bones[lado+'Shoulder'].parent.w.clone().invert())
    for(const k of ['pole','target'])h[k]=new Vector3(...h[k]).applyAxisAngle(eje,giro).toArray()
   }
  }
  const anticipo=w*(plan.ajuste.inclinar12??0)
  m.hips[0]+=.56*anticipo
  m.torso[0]+=.62*anticipo
  m.look[0]+=.18*anticipo
  m.root[1]+=w*largo*(plan.ajuste.apoyo12??0)
  m.root[1]+=lim(p('Hips').y,-.07,.08)*.21*largo*w
  m.aperturaRodilla=mezclar(m.aperturaRodilla,lim((p('LeftLeg').x-p('RightLeg').x)*.41,.03,.225),.46*w)
 }
 for(const [j,{A,B,lado}] of loc.cambios.entries()){
  const inv=lado==='Right',i=Number(inv),n=B-A
  const velocidad=(planes[B].root[2]-planes[A].root[2])*fps*escala/n
  const seq=emitir('carrera',n/fps/1.42,semilla11+3391*j,velocidad)
  const base=planes[A].feet[i].p,fin=planes[B].feet[i].p
  const fase=[...seleccion.values()].find(c=>c.lado===lado&&c.fin===A)
  let paso=fase?.actual,siguiente=fase?.siguiente
  if(mm&&!paso){
   const consulta={dt:n/fps/1.42,futuro:[[n/fps,velocidad*n/fps]],poses:seq,A,B}
   paso=casar('carrera',[consulta])[0]
  }
  const tob=u=>{
   const t=(14+34*u)/24
   if(!mm)return ciclo(seq,t,inv)
   if(!siguiente)return ciclo(paso,t,inv)
   const a=pose(paso,t,inv),b=pose(siguiente,t-1,!inv)
   return mezcla(a,b,suave((t-.91)/.18))
  }
  const y=p=>p(lado+'Foot').y+p('Hips').y
  const ori=tob(0),des=tob(1)
  const altura=u=>y(tob(u))-mezclar(y(ori),y(des),u)
  const pico=Math.max(...Array.from({length:25},(_,k)=>altura(k/24)))
  if(pico<.1)throw Error('La zancada no despeja el suelo')
  registro.push({tipo:'recobro',A,B,lado,altura:pico*largo})
  for(let f=A+1;f<B;f++){
   const u=(f-A)/n,p=tob(u),pie=planes[f].feet[i],onda=Math.sin(Math.PI*u)**2
   const ref=p(lado+'Foot')
   const cima=mm?(plan.ajuste.altura13??.50)*largo:.375
   const h=mezclar(base[1],fin[1],u)+Math.max(0,altura(u))*lim(largo,.24/pico,cima/pico)
   pie.p[1]=mezclar(pie.p[1],h,aporte11*(.25+.75*onda))
   const delta=ref.z-mezclar(ori(lado+'Foot').z,des(lado+'Foot').z,u)
   pie.p[2]=mezclar(pie.p[2],mezclar(base[2],fin[2],u)+lim(delta*largo,-.38,.38),aporte11*.72*onda)
   const punta=p(lado+'ToeBase').sub(ref)
   pie.pitch=mezclar(pie.pitch,lim(Math.atan2(-punta.y,punta.z)/rad-17,-10,79),aporte11*.70*onda)
   if(mm){
    // Interpolar velocidad cero en las dos anclas, conservar la curva del talón.
    const avance=mezclar(base[2],fin[2],suave(u))+lim(delta*largo,-.38,.38)*.48*onda
    pie.p[2]=mezclar(pie.p[2],avance,.36*peso)
    pie.p[1]=mezclar(pie.p[1],h,.55*peso)
   }
  }
 }
 // El vuelo aprendido se adapta al tiempo de la maniobra. Sólo orientar
 // las piernas dentro de la holgura libre. La altura la fija la barrera.
 for(const [i,contacto] of plan.recepciones.entries()){
  const tipo=i===0?'valla':i===3?'descenso':'salto'
  const vuelo=i===0?plan.receta.vuelo.primero:i===3?plan.receta.vuelo.cuarto:9
  const A=contacto-vuelo,B=contacto+8
  const vel=escala*(planes[contacto].root[2]-planes[A].root[2])*fps/vuelo
  const propuesta=emitir(tipo,vuelo/fps,semilla11+7001*(i+1),vel)
  const s=mm?casar(tipo,[{...consulta13(planes,plan,A,contacto,propuesta),A,B:contacto}])[0]:propuesta
  registro.push({tipo,A,B,contacto})
  for(let f=A;f<B;f++){
   const m=planes[f],k=f-contacto
   if(m.hands.some(h=>h.pesoApoyo>0))continue
   const u=(f-A)/vuelo,p=pose(s,(k<0?4+12*u:16+k)/24,false)
   if(i===0&&k<0){
    const w=Math.sin(Math.PI*u)**2*alto12
    transferir(m,rig,p,w*.65,true)
    for(const [l,lado] of lados.entries()){
     const z=p(lado+'Foot').z
     const pos=m.root[2]+(rig.bones.Hips.rest.z-rig.limbs[l].leg[2].rest.z)/escala+largo*z
     m.feet[l].p[2]+=lim(pos-m.feet[l].p[2],-.17,.17)*w*.41
    }
   }
   if(k>=0){
    const w=aporte11*Math.sin(Math.PI*k/8)**2
    m.root[1]+=w*largo*(plan.ajuste.apoyo12??0)
  m.root[1]+=lim(p('Hips').y-s[16].Hips[1],-.2,.04)*largo*w*(i===3?.24:.12)
    m.torso[0]+=lim(p('Neck').z-s[16].Neck[2],-.2,.2)*w*15
   }
  }
 }
 return {...(mm?{matching:{banco:firma13,peso,clips:usados}}:{}),modelo:modo==='media'?null:huella,semilla:semilla11,aporte:aporte11,alto12,variacion12,ventanas:registro,clavesDeCarrera:campos.size}
}
