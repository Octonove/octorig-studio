// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {acoplar,auditarFisica} from './body-coupled.js'
import {masaArticulada,segmentos} from './body-segments.js'
import * as contacto from './bipedo-contacto.js'

const pesos=segmentos.flatMap(a=>[a.masa*.5,a.masa*.5])
const v=(...p)=>new Vector3(...p)
const grado=Math.PI/180
const cuerpo=[0,...pesos]
const puntual=[1]
const controles=[['root',0,.007],['root',2,.007],['root',1,.0032],['hips',0,.68],['hips',2,.68],
  ['torso',0,1.33],['torso',2,1.33],['torso',1,.71],['hips',1,.52]]

// Reacción de la mesa antes del despegue, y transferencia a la palma.
function transferencia(interaccion,f,fps,escala){
  if(interaccion?.tipo!=='llevar'||!interaccion.disponible)return 0
  const t=Math.max(0,Math.min(1,(f-interaccion.inicio)/(.17*fps)))
  return t*t*(3-2*t)*(interaccion.masaKg??.9)/(70*escala**3)
}
export function centroCarga(rig,interaccion){
  if(interaccion?.tipo!=='llevar'||!interaccion.disponible)return null
  const c=interaccion.pinza?.solucion?.centro
  if(c)return v(...c).add(rig.limbs[1].arm[2].p).add(v(0,-.16,0))
  return contacto.centroCarga(rig)
}
export function auditarBipedo(filas,report,scale){
  const {fps,interaccion}=report
  const datos=filas.map(({soporte,masas,carga},i)=>({
    soporte,p:carga?[...masas,carga]:masas,
    pesos:carga?[...pesos,transferencia(interaccion,i,fps,scale)]:pesos
  }))
  return auditarFisica(datos,{fps,patas:interaccion?.apoyo?3:2,
    vuelo:report.direccion?.vuelo,masaKg:interaccion?.tipo==='llevar'&&interaccion.disponible?interaccion.masaKg??.9:0})
}

export function cerrarBalance({modelo,rig,planes,apoyos,fps,pose,centroMasa,interaccion,inicioVoz:A,finVoz:B}){
  const {scale}=rig,{suelas,puntos}=modelo
  const soportes=planes.map((m,f)=>{
    const pts=[]
    for(let i=0;i<2;i++){
      if(!apoyos.some(v=>v.lado===(i?'Right':'Left')&&v.inicio<=f&&f<v.fin))continue
      const d=v(...m.feet[i].p).multiplyScalar(scale)
      for(const k of suelas[i])pts.push(contacto.huella(v().fromArray(puntos,3*k),rig,m.feet[i],i).add(d))
    }
    if(m.asiento)for(const [x,z] of m.asiento)pts.push(v(x,0,z))
    return pts
  })
  const habla=i=>i>=A&&i<B&&!planes[i].transferirAsiento&&!planes[i].transferirSalto
  const leer=i=>{
    const m=planes[i]
    pose(rig,m)
    const p=[centroMasa(rig.bones),...masaArticulada(rig.bones)]
    const carga=centroCarga(rig,interaccion)
    const modelos=[puntual,cuerpo],limites=[]
    if(carga){
      p.push(carga)
      const w=transferencia(interaccion,i,fps,scale)
      if(w>0)modelos.push([...cuerpo,w])
    }
    for(const l of rig.limbs){
      for(const [a,b,c] of [l.leg,l.arm]){
        const ang=b.p.clone().sub(a.p).angleTo(c.p.clone().sub(b.p))
        limites.push(.18*(grado*(b===l.leg[1]?144:149)-ang))
      }
    }
    return {p,modelos,quieto:habla(i),limites}
  }
  const vuelos=[]
  for(let i=1;i<planes.length-1;i++){
    if(!planes[i].enAire||planes[i].transferirSalto)continue
    const a=i-1
    while(i<planes.length&&planes[i].enAire)i++
    const b=i
    if(b<planes.length)for(let j=a+1;j<b;j++)vuelos[j]={a,b,u:(j-a)/(b-a),pesos:cuerpo}
  }
  const mover=(i,j,dt)=>{
    const m=planes[i],[campo,eje,paso]=controles[j]
    if(m.enAire||j===1&&habla(i))return
    if(!vuelos.length&&(planes[i-1]?.enAire||planes[i+1]?.enAire))return
    m[campo][eje]+=paso*dt
  }
  return acoplar({n:planes.length,fps,D:controles.length,leer,mover,soportes,escala:scale,vuelos,
    transferencia:interaccion?.tipo==='llevar'&&interaccion.disponible})
}
