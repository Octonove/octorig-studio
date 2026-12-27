// SPDX-License-Identifier: MIT
import {prepararPinza,auditarPinza} from './mano.js'
import {Vector3} from 'three'
import {masaArticulada,segmentos} from './body-segments.js'
const limitar01=x=>Math.min(1,Math.max(0,x))
const suave=x=>{const t=Math.min(1,Math.max(0,x));return t**3*(10+t*(6*t-15))}
const v=(...x)=>new Vector3(...x)
const distancia=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
// Giro alrededor del tobillo, no del centro global de la escena.
export function huella(q,rig,pie,i){
  if(pie.yaw){
    const c=rig.limbs[i].leg[2].rest
    q.sub(c).applyAxisAngle(v(0,1,0),pie.yaw*Math.PI/180).add(c)
  }
  return q
}
// Contacto cinemático con una superficie de apoyo calculada a partir
// del alcance. La posición fijada es la muñeca, no la mano entera.
export function prepararContacto(ctx,pose,bytes){
  const {rig,planes,A,B,carga,contacto,silla,accion,fps,long,intensidad,plan}=ctx
  const mano=rig.limbs[1]
  const interaccion=carga||contacto||silla?{tipo:accion,disponible:silla||!rig.prendas?.manosJuntas,
    mano:[],inicio:A,fin:carga?planes.length-1:B-1}:null
  if((contacto||carga)&&interaccion.disponible){
    const f=carga?A:Math.floor((A+B)/2)
    pose(rig,planes[f])
    const muñeca=mano.arm[2].p.clone()
    const rotacion=mano.arm[2].w.clone()
    // Proyección de la muñeca en la intersección de las esferas de
    // alcance. Se reserva una pequeña holgura para el equilibrio posterior.
    const radio=.936*(mano.arm[1].offset.length()+mano.arm[2].offset.length())
    const hombros=planes.filter(m=>m.fijar===1).map(m=>{pose(rig,m);return mano.arm[0].p.clone()})
    for(let i=0;i<2;i++)for(const p of hombros){
      const linea=muñeca.clone().sub(p)
      if(linea.length()>radio)muñeca.copy(p).add(linea.setLength(radio))
    }
    for(const m of planes){
      if(m.fijar>0)Object.assign(m.hands[1],{pesoApoyo:m.fijar,muñeca,rotacion})
    }
  }
  if(carga&&interaccion.disponible&&bytes){
    interaccion.pinza=prepararPinza(ctx,pose,bytes)
    interaccion.masaKg=interaccion.pinza?.masaKg??.9
  }
  // La carga es previsible hasta el despegue, y a continuación se
  // liberan todos los contactos. La auditoría conserva los instantes
  // de vuelo sin reparto de fuerza por falta de un polígono de apoyo.
  const vuelos=new Set()
  const centro=Math.floor((A+B)/2)
  const mitad=Math.max(2,Math.round(.173*fps*Math.sqrt(intensidad*rig.scale)))
  const objetivo=Math.max(.2,Math.min(.35,.34*rig.scale))
  const subir=Math.min(.38*long,4.905*(mitad/fps)**2/rig.scale)
  for(const [f,m] of planes.entries()){
    if(silla){
      const frac=m.sentado
      const retorno=Math.sin(Math.PI*frac)
      m.root[1]-=.409*long*frac
      m.root[2]-=.398*long*frac
      m.torso[0]+=retorno*19
      m.look[0]+=retorno*6
      for(const [i,h] of m.hands.entries())h.target[0]+=(i?-1:1)*.134*frac
    }
    if(accion==='saltar'){
      const d=(f-centro)/fps
      const vuelo=Math.max(0,1-((f-centro)/mitad)**2)
      const dt=Math.abs(d)-mitad/fps
      const carga=suave((objetivo+.21-dt)/objetivo)*suave(dt/.213)
      const brazos=suave((.66+d)/.55)*suave((.66-d)/.55)
      // Continuidad de velocidad con la parábola de vuelo. El impulso
      // se amortigua tras alcanzar la profundidad de flexión.
      const k=limitar01(dt/.213)
      const rampa=.213*(2*subir*fps/mitad)*k*(1-k)**2
      m.root[1]+=subir*vuelo-.169*long*carga-rampa
      m.root[2]-=.055*long*carga
      m.torso[0]+=14*carga-5*brazos
      m.look[0]+=8*carga-6*brazos
      for(const [i,h] of m.hands.entries()){
        const s=i?-1:1
        const ajuste=suave((.82-Math.abs(d))/.25)
        h.target=h.target.map((x,k)=>x+([s*(.34+.20*brazos),-.814+1.058*brazos,.18-.256*carga+.365*brazos][k]-x)*ajuste)
        h.pole=h.pole.map((x,k)=>x+([s*.49,-.62,-.955][k]-x)*ajuste)
        if(vuelo>0){
          const p=m.feet[i]
          p.p[1]+=(subir+.049*long)*vuelo
          p.p[2]-=.025*long*vuelo
          p.pitch+=11*vuelo
        }
      }
      if(vuelo>0)vuelos.add(f)
    }else if(m.brincar>0){
      vuelos.add(f)
      const h=m.brincar*.018*long
      m.root[1]+=h
      for(const p of m.feet)p.p[1]+=h
    }
  }
  if(vuelos.size){
    for(const f of vuelos)planes[f].enAire=true
    for(const m of planes)m.transferirSalto=accion==='saltar'
    const nuevas=[]
    for(const v of plan.apoyos){
      let contacto=null
      for(let f=v.inicio;f<v.fin;f++){
        if(vuelos.has(f)){contacto=null;continue}
        if(!contacto){contacto={...v,inicio:f};nuevas.push(contacto)}
        contacto.fin=f+1
      }
    }
    plan.apoyos.splice(0,plan.apoyos.length,...nuevas)
    plan.direccion.vuelo=Array.from(vuelos)
  }
  if(silla){
    const estables=planes.map((m,i)=>m.sentado>.98?i:-1).filter(i=>i>=0)
    if(estables.length){
      interaccion.inicio=estables[0]
      interaccion.fin=estables.at(-1)
      const c=planes[Math.floor((interaccion.inicio+interaccion.fin)/2)]
      const x=rig.bones.Hips.rest.x+c.root[0]*rig.scale
      const z=rig.bones.Hips.rest.z+c.root[2]*rig.scale
      interaccion.apoyo=[]
      for(const u of [-.135,.135])for(const w of [-.089,.089])
        interaccion.apoyo.push([x+u*rig.scale,z+w*rig.scale])
      for(const f of estables)planes[f].asiento=interaccion.apoyo
      for(const m of planes)m.transferirAsiento=true
    }else interaccion.disponible=false
  }
  return interaccion
}
// En el aire no hay un punto de apoyo. La masa articulada sigue el arco
// balístico entre el último apoyo y el primero tras el aterrizaje.
export function resolverVuelo(ctx,pose){
  const {rig,planes,plan,fps}=ctx
  const indices=plan.direccion.vuelo
  if(!indices)return
  const centro=m=>{
    pose(rig,m)
    return masaArticulada(rig.bones).reduce((c,p,i)=>c.addScaledVector(p,segmentos[i>>1].masa/2),v())
  }
  const peso=1/rig.scale
  let desplazamiento=0,alturaMin=Infinity
  for(let i=0;i<indices.length;){
    const a=indices[i]-1
    while(i+1<indices.length&&indices[i+1]===indices[i]+1)i++
    const b=indices[i++]+1
    const inicio=centro(planes[a]),fin=centro(planes[b])
    for(let j=a+1;j<b;j++){
      const m=planes[j]
      const objetivo=inicio.clone().lerp(fin,(j-a)/(b-a))
      objetivo.y+=4.905*(j-a)*(b-j)/(fps*fps)
      const q=objetivo.sub(centro(m))
      desplazamiento=Math.max(desplazamiento,q.length())
      m.root=m.root.map((x,k)=>x+q.getComponent(k)*peso)
      for(const pie of m.feet){
        pie.p=pie.p.map((x,k)=>x+q.getComponent(k)*peso)
        alturaMin=Math.min(alturaMin,pie.p[1]*rig.scale)
      }
    }
  }
  plan.direccion.balistica={desplazamiento,alturaMin,
    previo:plan.direccion.balistica?.desplazamiento??null}
}
export function centroCarga(rig){
  const m=rig.limbs[1].arm[2]
  return m.p.clone().add(rig.pinza?.centro??v(0,-.045,.075)).add(v(0,-.16,0))
}
export function registrarContacto(datos,rig,f){
  const {arm,along,palm,b}=rig.limbs[1]
  const mano=arm[2]
  const h=b('HandMiddle1').rest.distanceTo(mano.rest)
  const radio=Math.max(.038*rig.scale,Math.min(.117*rig.scale,h*.89))
  const centro=along.clone().multiplyScalar(radio).addScaledVector(palm,.021*rig.scale)
    .applyQuaternion(mano.w).add(mano.p)
  if(datos.pinza&&f>=datos.inicio)centro.copy(mano.p).add(rig.pinza.centro)
  datos.mano.push(centro.toArray())
  auditarPinza(datos,rig,f)
  if(datos.tipo==='sentarse'){
    const cadera=rig.bones.Hips.p.toArray()
    if(!datos.superficie||datos.superficie[1]>cadera[1]-.10*rig.scale)
      datos.superficie=[cadera[0],cadera[1]-.10*rig.scale,cadera[2]]
  }
  if(f===datos.fin){
    const toma=datos.mano.slice(datos.inicio,datos.fin+1)
    if(datos.tipo==='apoyar')datos.superficie=toma[0]
    datos.excursion=Math.max(...toma.map(p=>distancia(p,toma[0])))
    datos.alzada=Math.max(...toma.map(p=>p[1]-toma[0][1]))
    datos.picoEntreClaves=Math.max(0,...toma.slice(1).map((p,i)=>distancia(p,toma[i])))
  }
}
