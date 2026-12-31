import {Vector3,Quaternion,Euler,MathUtils} from 'three'
import {validarGrupos,flexionConjunta} from './dedos-control.js'
import {unpack,check,makeWriter} from './motion-glb.js'
import {durations,choreography} from './motion-curves.js'
import {planificar} from './motion-walk.js'
import {transferirPeso,ajustarAsiento} from './motion-apoyos.js'
import {cajas,volumenes,medirChoques,resumenChoques,auditarClip,equilibrar,centroMasa} from './motion-contact.js'
import {planDeCarga} from './body-locomotion.js'
import {compensarInercia} from './body-balance.js'
import {escenificar,suavizarBrazos} from './bipedo-accion.js'
import {cerrarBalance} from './bipedo-fisica.js'
import {reservarHolgura} from './mano.js'
import {despejarPalma} from './bipedo-roce.js'
import {regularCarga,suavizarCarga} from './bipedo-carga.js'
import {resumenFisico} from './body-coupled.js'
import {prepararContacto,registrarContacto,resolverVuelo} from './bipedo-contacto.js'
export {accionesBipedo,seleccionarReferencia} from './bipedo-accion.js'
export {animateProfile,retargetBody} from './motion-extras.js'

export const actionNames=Object.keys(durations)
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion()
const rad=Math.PI/180
const rot=([x,y,z],factor=1)=>Q().setFromEuler(new Euler(x*rad*factor,y*rad*factor,z*rad*factor,'YXZ'))
const sides=['Left','Right']
const fingers=['Thumb','Index','Middle','Ring','Pinky']
const between=(a,b)=>Q().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())

export {skeleton as esqueletoNativo, pose as resolverPoseNativa}
function skeleton(doc){
  const skin=doc.skins[0],joints=new Map(),nodes=doc.nodes
  check(skin.joints?.length>=52&&skin.joints.length<=256,'Se necesita un humanoide de 52 huesos')
  for(const node of skin.joints){
    const n=nodes[node]
    check(n?.name&&!joints.has(n.name)&&!n.matrix&&(!n.rotation||Math.abs(n.rotation[3])>.999999)&&(!n.scale||n.scale.every(s=>Math.abs(s-1)<.00001)),'El rig debe tener nombres únicos, sin giro ni escala de reposo')
    const offset=V(...(n.translation||[0,0,0]))
    check(offset.toArray().every(Number.isFinite),'Traslación inválida')
    joints.set(n.name,{node,offset,rest:V(),w:Q(),p:V(),q:Q()})
  }
  const bones=Object.fromEntries(joints)
  function load(name,parent){
    const j=joints.get(name),up=joints.get(parent)
    check(j&&(!parent||nodes[up.node].children?.includes(j.node)),'Falta '+name+' en la jerarquía nativa')
    j.parent=up
    j.rest.copy(j.offset)
    if(up)j.rest.add(up.rest)
    return j
  }
  const chain=(parent,list)=>{for(const name of list){load(name,parent);parent=name}}
  chain(null,['Hips','Spine','Spine1','Spine2','Neck','Head'])
  const limbs=sides.map((s,i)=>{
    const seq=(parent,list)=>chain(parent,list.map(x=>s+x))
    seq('Spine2',['Shoulder','Arm','ForeArm','Hand'])
    seq('Hips',['UpLeg','Leg','Foot','ToeBase'])
    for(const f of fingers)seq(s+'Hand',[1,2,3].map(k=>'Hand'+f+k))
    const b=suffix=>bones[s+suffix]
    const arm=[b('Arm'),b('ForeArm'),b('Hand')],leg=[b('UpLeg'),b('Leg'),b('Foot')]
    for(const [,mid,end] of [arm,leg])check(mid.offset.length()>1e-5&&end.offset.length()>1e-5,'Segmento de longitud nula')
    const along=b('HandMiddle3').rest.clone().sub(b('Hand').rest).normalize()
    const across=b('HandIndex1').rest.clone().sub(b('HandPinky1').rest)
    const sign=i?-1:1
    const palm=V().crossVectors(along,across).normalize().multiplyScalar(sign)
    check(palm.lengthSq()>.9,'Dedos sin plano de palma')
    const grupos=validarGrupos(doc.meshes?.[0]?.extras?.gruposDedos?.[s])
    const bloqueo=doc.meshes?.[0]?.extras?.munecasFijas
    const limitados=doc.meshes?.[0]?.extras?.prendas?.brazosLimitados
    return {b,arm,leg,sign,along,palm,grupos,munecaFija:Array.isArray(bloqueo)&&bloqueo.includes(s),
      mangaFija:Array.isArray(limitados)&&limitados.includes(s)}
  })
  const cola=[]
  for(let i=1;i<=16&&bones['Cola'+i];i++)cola.push(load('Cola'+i,i>1?'Cola'+(i-1):'Hips'))
  const scale=bones.Hips.offset.y/1.113
  check(scale>.01&&scale<50,'Se necesita un rig erguido con Y arriba y el suelo en 0')
  const unidas=doc.meshes?.[0]?.extras?.mangasUnidas
  const mangasUnidas=sides.filter(lado=>Array.isArray(unidas)&&unidas.includes(lado))
  const prendas=doc.meshes?.[0]?.extras?.prendas
  return {bones,limbs,scale,joints,cola,mangasUnidas,prendas}
}
function place(j,q=Q()){
  j.q.copy(q).normalize()
  j.w.copy(j.parent.w).multiply(j.q).normalize()
  j.p.copy(j.offset).applyQuaternion(j.parent.w).add(j.parent.p)
}
function world(j,q){
  place(j,j.parent.w.clone().invert().multiply(q))
}
function twoBone([base,mid,end],goal,pole){
  const a=mid.offset.length(),b=end.offset.length()
  const distance=MathUtils.clamp(goal.length(),Math.abs(a-b)+1e-5,a+b-1e-6)
  const dir=goal.clone().normalize()
  const normal=pole.clone().addScaledVector(dir,-pole.dot(dir)).normalize()
  const along=(a*a-b*b+distance*distance)/(2*distance)
  const bend=dir.clone().multiplyScalar(along).addScaledVector(normal,Math.sqrt(Math.max(0,a*a-along*along)))
  const aim=dir.multiplyScalar(distance).sub(bend)
  place(base,between(mid.offset,bend.applyQuaternion(base.parent.w.clone().invert())))
  place(mid,between(end.offset,aim.applyQuaternion(base.w.clone().invert())))
  place(end)
}
function poseArm(l,h){
  const {sign:s,b,arm,along,palm}=l
  const shoulder=b('Shoulder')
  place(shoulder,rot([0,-s*h.forward,s*h.lift]))
  const chest=shoulder.parent.w
  const reach=arm[1].offset.length()+arm[2].offset.length()
  const goal=V(...h.target).multiplyScalar(reach).applyQuaternion(chest)
  if(h.anclaCarga){
    const origen=arm[0].offset.clone().applyQuaternion(shoulder.w).add(shoulder.p)
    goal.copy(h.anclaCarga).sub(origen)
    goal.clampLength(Math.abs(arm[1].offset.length()-arm[2].offset.length())+.001*reach,.978*reach)
  }else if(h.pesoApoyo){
    const origen=arm[0].offset.clone().applyQuaternion(shoulder.w).add(shoulder.p)
    goal.lerp(h.muñeca.clone().sub(origen),h.pesoApoyo)
    goal.clampLength(Math.abs(arm[1].offset.length()-arm[2].offset.length())+.001*reach,.978*reach)
  }
  twoBone(arm,goal,V(...h.pole).applyQuaternion(chest))
  const fore=arm[1],hand=arm[2]
  if(l.mangaFija){
    // Una pieza soldada al costado no admite el recorrido de un brazo libre.
    // Limitar en espacio local, antes de calcular los contactos y la carga.
    for(const j of [shoulder,arm[0],fore]){
      const limite=j===fore?.085:.043
      const angulo=j.q.angleTo(Q())
      place(j,Q().slerp(j.q,Math.min(1,limite/Math.max(angulo,1e-8))))
    }
    place(hand)
    for(const dedo of fingers)for(let k=1;k<=3;k++)place(b('Hand'+dedo+k))
    return
  }
  if(l.munecaFija){
    // Dejar que el antebrazo guíe la manga. El controlador de contacto
    // continúa midiendo la pinza real, incluido un agarre que no sea viable.
    place(hand)
    for(const dedo of fingers)for(let k=1;k<=3;k++)place(b('Hand'+dedo+k))
    return
  }
  // Primero alineamos la mano con el antebrazo. En el saludo la normal de
  // la palma gira hacia la cámara. Parte del giro se reparte en el radio.
  const axis=hand.p.clone().sub(fore.p).normalize()
  const raised=V(Math.sin(h.tilt*rad),Math.cos(h.tilt*rad),.055).normalize()
  const aim=axis.clone().lerp(raised,h.open).normalize()
  const q=between(along.clone().applyQuaternion(fore.w),aim).multiply(fore.w)
  if(h.open>0||h.reach>0){
    const target=h.open?V(0,0,1):V(0,s,0)
    target.addScaledVector(aim,-target.dot(aim)).normalize()
    const curr=palm.clone().applyQuaternion(q)
    const twist=Math.atan2(aim.dot(V().crossVectors(curr,target)),curr.dot(target))*Math.max(h.open,h.reach)
    world(fore,Q().setFromAxisAngle(axis,twist*.42).multiply(fore.w))
    q.premultiply(Q().setFromAxisAngle(aim,twist))
  }
  if(h.muneca!==undefined){
    // Supinación compartida entre radio y muñeca. El signo se refleja
    // según el lado para que ambas palmas puedan ofrecer hacia arriba.
    const giro=-s*h.palma*rad
    world(fore,Q().setFromAxisAngle(axis,giro*.55).multiply(fore.w))
    q.premultiply(Q().setFromAxisAngle(aim,giro))
    const flexion=V().crossVectors(along,palm).normalize()
    q.multiply(Q().setFromAxisAngle(flexion,h.muneca*rad))
  }
  if(h.pesoApoyo)q.slerp(h.rotacion,h.pesoApoyo)
  if(h.agarre)q.slerp(h.agarre,h.cerrar)
  world(hand,q)
  const curlAxis=V().crossVectors(along,palm).normalize()
  const flexiones={}
  fingers.forEach((finger,i)=>{
    const angles=i===0?[31,46,29]:[67,84,48]
    const strength=Math.min(1,h.curl*(.9+i*.05))
    flexiones[finger]=angles.map((v,k)=>h.falanges?.[finger]?.[k]??v*strength)
  })
  flexionConjunta(l.grupos,flexiones)
  fingers.forEach(finger=>{
    const eje=h.ejes?.[finger]?V(...h.ejes[finger]).normalize():curlAxis
    flexiones[finger].forEach((grados,k)=>{
      check(Number.isFinite(grados)&&Math.abs(eje.lengthSq()-1)<1e-5,'Articulación de dedo no válida')
      const local=Q().setFromAxisAngle(eje,grados*rad)
      if(finger==='Thumb'&&k===0&&h.oponer)local.premultiply(h.oponer)
      place(b('Hand'+finger+(k+1)),local)
    })
  })
}
function pose(rig,m){
  const {bones:b,limbs,scale}=rig
  const hips=b.Hips
  hips.p.copy(hips.rest).addScaledVector(V(...m.root),scale)
  hips.w.copy(rot(m.hips));hips.q.copy(hips.w)
  const targets=limbs.map(({leg:[base,mid,end]},i)=>{
    const foot=end.rest.clone().addScaledVector(V(...m.feet[i].p),scale)
    const start=base.offset.clone().applyQuaternion(hips.w)
    const dx=foot.x-start.x-hips.p.x,dz=foot.z-start.z-hips.p.z
    const maxLength=(mid.offset.length()+end.offset.length())*.9999
    hips.p.y=Math.min(hips.p.y,foot.y-start.y+Math.sqrt(Math.max(.0001,maxLength**2-dx**2-dz**2)))
    return foot
  })
  place(b.Spine,rot(m.torso,.31));place(b.Spine1,rot(m.torso,.38));place(b.Spine2,rot(m.torso,.31))
  const head=rot(m.look)
  world(b.Neck,b.Spine2.w.clone().slerp(head,.46))
  world(b.Head,head)
  rig.cola.forEach((j,i)=>place(j,rot([1.2*Math.cos((m.cola??0)-i*.34),2.6*Math.sin((m.cola??0)-i*.41),0])))
  limbs.forEach((l,i)=>{
    const [base,,foot]=l.leg
    const start=base.offset.clone().applyQuaternion(hips.w).add(hips.p)
    const orientacion=m.feet[i].yaw??0
    const polo=V((m.aperturaRodilla??.23)*l.sign,0,1)
    if(orientacion)polo.applyAxisAngle(V(0,1,0),orientacion*rad)
    twoBone(l.leg,targets[i].clone().sub(start),polo)
    world(foot,rot([m.feet[i].pitch,orientacion,0]))
    place(l.b('ToeBase'),rot([m.feet[i].dedo??0,0,0]))
    if(rig.prendas?.manosJuntas&&m.hands[i].muneca!==undefined){
      for(const nombre of ['Shoulder','Arm','ForeArm','Hand'])place(l.b(nombre))
      for(const dedo of fingers)for(let k=1;k<=3;k++)place(l.b('Hand'+dedo+k))
    }else poseArm(l,m.hands[i])
  })
  return targets
}
export function bake(rig,name,fps,writer,duration=durations[name],sample=t=>choreography(name,t),extra=()=>[]){
  const steps=Math.round(duration*fps)
  const times=Array.from({length:steps+1},(_,i)=>i/fps)
  const root=rig.bones.Hips
  const rootTrack={node:root.node,path:'translation',values:[]}
  const tracks=Array.from(rig.joints.values(),joint=>({joint,node:joint.node,path:'rotation',values:[]}))
  let maxFootError=0,maxAngle=0,peakJoint,peakFrame
  for(const [frame,time] of times.entries()){
    const targets=pose(rig,sample(time*duration/times.at(-1)))
    rig.limbs.forEach((l,i)=>{maxFootError=Math.max(maxFootError,l.leg[2].p.distanceTo(targets[i]))})
    rootTrack.values.push(...root.p.toArray())
    for(const tr of tracks){
      const q=tr.joint.q.clone().normalize()
      if(tr.prev){
        if(tr.prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
        const angle=tr.prev.angleTo(q)/rad
        if(angle>maxAngle){maxAngle=angle;peakJoint=tr.node;peakFrame=frame}
      }
      tr.values.push(...q.toArray());tr.prev=q
    }
  }
  writer.clip(name,times,[rootTrack,...tracks,...extra(times)])
  return {name,duration:times.at(-1),samples:times.length,maxFootError,maxAngle,peakJoint,peakFrame}
}
export function animateBody(inputBuffer,{actions=actionNames,fps=30}={}){
  check(Number.isInteger(fps)&&fps>=12&&fps<=120,'Usa entre 12 y 120 fps')
  check(Array.isArray(actions)&&actions.length>0&&actions.length<=6&&new Set(actions).size===actions.length&&actions.every(x=>actionNames.includes(x)),'Elige entre una y seis acciones distintas de '+actionNames.join(', '))
  const asset=unpack(inputBuffer)
  const rig=skeleton(asset.doc)
  const writer=makeWriter(asset)
  const clips=actions.map(name=>bake(rig,name,fps,writer))
  return {bytes:writer.finish(),report:{fps,bones:rig.joints.size,clips}}
}

// La modificación del gesto se elige sobre la toma entera. Así el brazo
// no salta de una solución a otra al tocar o abandonar una envolvente.
function despejar(rig,planes,modelo,objetos,fps,dinamico,llevar=false){
  const medir=()=>planes.map((m,f)=>{
    if(!f)for(const forma of modelo.formas)delete forma.prev
    pose(rig,m)
    return medirChoques(modelo,objetos,dinamico)
  })
  const antes=medir(),ajustes=[]
  let actual=antes
  for(let i=0;i<2;i++){
    if(dinamico&&rig.prendas?.manosJuntas)continue
    const coste=filas=>filas.reduce((s,f)=>s+f.brazo[i]**2,0)+
      5*filas.reduce((m,f)=>Math.max(m,f.brazo[i]),0)**2
    let mejor=coste(actual)
    if(mejor===0)continue
    const originales=planes.map(m=>m.hands[i].target.slice())
    const polos=planes.map(m=>m.hands[i].pole[0])
    // Corregir sólo las ventanas en conflicto, con anticipación y retorno.
    const efecto=actual.map(f=>f.brazo[i]>0?1:0)
    for(let f=1;f<efecto.length;f++)efecto[f]=Math.max(efecto[f],efecto[f-1]-2/fps)
    for(let f=efecto.length-2;f>=0;f--)efecto[f]=Math.max(efecto[f],efecto[f+1]-2/fps)
    const cambiar=([dx,dy,dz,polo=0,radio=.968])=>{
      for(const [f,m] of planes.entries()){
        const [x,y,z]=originales[f]
        const u=Math.min(1,efecto[f]*1.45),t=u*u*(3-2*u)
        const v=V(x+(i?-1:1)*dx*t,y+dy*t,z+dz*t)
        // Evitar la extensión total del codo y el cambio de polo.
        const alcance=.968+t*(radio-.968)
        if(v.length()>alcance)v.setLength(alcance)
        m.hands[i].target=v.toArray()
        m.hands[i].pole[0]=polos[f]+(i?-1:1)*polo*t
      }
    }
    let elegido=[0,0,0]
    // Con la muñeca ya fijada, ensayar primero el giro del codo.
    // Un desplazamiento de la meta libre no llega al húmero durante el apoyo.
    const apoyo=!llevar&&planes.some(m=>m.hands[i].pesoApoyo>0)
    const giros=apoyo?[.04,.10,.22,.46,.88].map(g=>[0,0,0,g]):[]
    for(const delta of [...giros,[.09 ,0,0],[-.1,0,0],[0,0,.13],[0,0,-.13],[.2,0,0],[-.2,0,0],
      [-.23,0,0],[-.26,0,0],[-.2,0,0,-.22],[-.23,.04,.05,-.28],[-.19,.04,.18,-.34],
      [-.17,.04,.12],[-.18,.1,-.12],[.09,.18,.18],[.2,.22,-.16],[.34,0,.06],
      [-.3,.15,.16],[.45,.24,0],[0,.54,.27],[.56,.38,.09],[.35,.76,.14]]){
      if(dinamico&&Math.hypot(...delta.slice(0,3))>.36)continue
      cambiar(delta)
      const prueba=medir(),valor=coste(prueba)
      if(valor<mejor){mejor=valor;elegido=delta;actual=prueba}
      if(!mejor)break
    }
    // Al llevar una carga la muñeca puede estar fuera del tronco y el
    // húmero aún rozar la ropa. Reservar flexión y girar el plano del
    // codo hacia el exterior. Se evalúa toda la toma con las mismas
    // envolventes. Las anclas de muñeca siguen teniendo prioridad.
    if(llevar&&mejor>0){
      for(const giro of [.55,1.3,2.4,4.2]){
        for(const [x,y,z,radio] of [[0,0,0,.92],[.12,.06,0,.88],[.21,.09,.04,.84],
          [.24,.12,.08,.77],[.31,.15,0,.78],[.16,.19,0,.71],[.3,.16,.08,.69]]){
          const delta=[x,y,z,giro,radio]
          cambiar(delta)
          const prueba=medir(),valor=coste(prueba)
          if(valor<mejor){mejor=valor;elegido=delta;actual=prueba}
          if(!mejor)break
        }
        if(!mejor)break
      }
    }
    if(elegido.some(Boolean)){
      cambiar(elegido)
      ajustes.push({lado:sides[i],deltaRelativo:elegido})
    }else planes.forEach((m,f)=>{
      m.hands[i].target=originales[f]
      m.hands[i].pole[0]=polos[f]
    })
  }
  return {antes:resumenChoques(antes),despues:resumenChoques(actual),ajustes,obstaculos:objetos}
}

export function medirActuacion(bytes,report){
  const rig=skeleton(unpack(bytes).doc)
  return auditarClip(volumenes(bytes,rig),rig,report)
}

export function interpretarCuerpo(bytes,{fps=24,frames,inicioVoz,finVoz,obstaculos=[],energia,dinamico=false,animo='sereno',accion,intensidad,giro,referencia,rescate=false}={}){
  if(accion!==undefined)dinamico=true
  const asset=unpack(bytes)
  check(!asset.doc.animations?.length,'Entrega la salida de rigBody sin clips previos')
  const objetos=cajas(obstaculos)
  const rig=skeleton(asset.doc),writer=makeWriter(asset)
  const plan=planificar(rig,{frames,fps,inicioVoz,finVoz,energia,animo,dinamico})
  const modelo=volumenes(bytes,rig)
  const perfil=accion===undefined?null:escenificar(rig,plan,{accion,intensidad,giro,referencia,fps,inicioVoz,finVoz,modelo})
  const {planes,apoyos,paso,direccion}=plan
  if(rescate&&perfil){
    if(perfil.silla){
      const asiento=ajustarAsiento(perfil)
      if(asiento)direccion.asiento=asiento
    }
    const transferencia=transferirPeso(perfil)
    if(transferencia)direccion.transferencia=transferencia
  }
  if(rescate&&perfil?.carga){
    // Separar la mano libre del muslo antes de compensar el peso del objeto.
    for(const m of planes){
      const h=m.hands[0]
      h.target=h.target.slice()
      h.target[0]+=.046
    }
  }
  const correccionEquilibrioMax=dinamico?0:equilibrar(modelo,rig,planes,apoyos,fps,pose)
  const carga=dinamico?planDeCarga(modelo,rig,planes,apoyos,fps,pose,centroMasa,inicioVoz,finVoz):null
  if(carga)carga.ajustar(4)
  // Reserva de flexión en la rodilla. La pelvis anticipa el alcance
  // máximo de ambas piernas antes de que el talón vuelva al suelo.
  if(!carga){
    const alturas=planes.map(m=>{
      pose(rig,m)
      return (rig.bones.Hips.p.y-rig.bones.Hips.rest.y)/rig.scale
    })
    const radio=Math.ceil(.18*fps)
    for(const [f,m] of planes.entries()){
      let techo=alturas[f]
      for(let k=Math.max(0,f-radio);k<=Math.min(planes.length-1,f+radio);k++){
        techo=Math.min(techo,alturas[k]+1.6*((k-f)/fps)**2)
      }
      m.root[1]=techo-.007
    }
  }
  const colisiones=despejar(rig,planes,modelo,objetos,fps,dinamico,perfil?.carga)
  const ajusteZMP=carga?.ajustar(8)
  if(perfil?.silla)for(const m of planes)m.root[2]+=m.anticiparAsiento
  const interaccion=perfil?prepararContacto(perfil,pose,bytes):null
  if(accion==='saltar')suavizarBrazos(planes,fps)
  if(perfil)resolverVuelo(perfil,pose)
  if(carga){
    const corregir=()=>compensarInercia(modelo,rig,planes,apoyos,fps,pose,centroMasa,inicioVoz,finVoz)
    ajusteZMP.inercia=corregir()
    // El equilibrio modifica la altura relativa de mano y cadera.
    // Rehacer un único despeje sobre la pose compensada si es necesario.
    const final=despejar(rig,planes,modelo,objetos,fps,true,perfil?.carga)
    if(final.ajustes.length){
      colisiones.ajustes.push(...final.ajustes)
      ajusteZMP.inercia=corregir()
    }
    for(const f of modelo.formas)delete f.prev
    colisiones.despues=resumenChoques(planes.map(m=>{
      pose(rig,m)
      return medirChoques(modelo,objetos,true)
    }))
  }
  if(perfil){
    resolverVuelo(perfil,pose)
    if(interaccion?.pinza)interaccion.regulacion=regularCarga(perfil,pose,interaccion.pinza)
    const acoplar=()=>cerrarBalance({modelo,rig,planes,apoyos,fps,pose,centroMasa,interaccion,inicioVoz,finVoz})
    ajusteZMP.acoplado=acoplar()
    resolverVuelo(perfil,pose)
    if(interaccion?.pinza)reservarHolgura(perfil,pose,interaccion)
    if(interaccion?.pinza)despejarPalma(perfil,pose,interaccion)
    if(interaccion?.pinza?.barrido?.despues&&interaccion.regulacion?.suficiente){
      const manos=planes.slice(perfil.A).map(m=>m.hands[1])
      const ruta=manos.map(h=>h.anclaCarga)
      const alternativa=suavizarCarga(ruta,fps,interaccion.regulacion.disponible)
      if(alternativa&&alternativa.desvio<.065*rig.scale){
        const {pinza}=interaccion,anterior=pinza.barrido
        const copia=planes.map(m=>[m.root.slice(),m.hips.slice(),m.torso.slice()])
        manos.forEach((h,i)=>h.anclaCarga=alternativa.nueva[i])
        const equilibrio=acoplar()
        reservarHolgura(perfil,pose,interaccion)
        const filtrado={...alternativa.medida,desvio:alternativa.desvio,anterior}
        if(!pinza.barrido.despues){
          ajusteZMP.acoplado=equilibrio
          filtrado.aceptado=true
        }else{
          filtrado.aceptado=false
          filtrado.residuo=pinza.barrido
          pinza.barrido=anterior
          manos.forEach((h,i)=>h.anclaCarga=ruta[i])
          planes.forEach((m,i)=>{[m.root,m.hips,m.torso]=copia[i]})
        }
        interaccion.regulacion.filtrado=filtrado
      }
    }
    for(const f of modelo.formas)delete f.prev
    colisiones.despues=resumenChoques(planes.map(m=>{
      pose(rig,m)
      return medirChoques(modelo,objetos,true)
    }))
  }
  const raiz=[],tiempos=[]
  const root=rig.bones.Hips
  const tracks=Array.from(rig.joints.values(),joint=>({joint,node:joint.node,path:'rotation',values:[]}))
  let errorIKMax=0,maxAngulo=0,articulacion,frameAngulo
  const amplitudes={}
  const muestraCMU={muestras:0,flexionCodoGrados:0,alcanceFrontalRelativo:0}
  for(const [f,m] of planes.entries()){
    const targets=pose(rig,m)
    if(interaccion)registrarContacto(interaccion,rig,f,m)
    tiempos.push(f/fps)
    raiz.push(root.p.toArray())
    rig.limbs.forEach((l,i)=>{
      if(m.captura){
        const [hombro,codo,mano]=l.arm
        const u=codo.p.clone().sub(hombro.p),v=mano.p.clone().sub(codo.p)
        const z=mano.p.clone().sub(hombro.p).applyQuaternion(rig.bones.Spine2.w.clone().invert()).z
        muestraCMU.flexionCodoGrados+=Math.abs(u.angleTo(v)-m.captura[3+2*i])/rad
        muestraCMU.alcanceFrontalRelativo+=Math.abs(z/(u.length()+v.length())-m.captura[2+2*i])
        muestraCMU.muestras++
      }
      errorIKMax=Math.max(errorIKMax,l.leg[2].p.distanceTo(targets[i]))
      for(const cadena of [l.arm,l.leg]){
        const [a,b,c]=cadena
        const angulo=b.p.clone().sub(a.p).angleTo(c.p.clone().sub(b.p))/rad
        const nombre=asset.doc.nodes[b.node].name
        const rango=amplitudes[nombre]??={min:180,max:0}
        rango.min=Math.min(rango.min,angulo);rango.max=Math.max(rango.max,angulo)
      }
    })
    for(const tr of tracks){
      const q=tr.joint.q.clone().normalize()
      if(tr.prev){
        if(tr.prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
        const a=tr.prev.angleTo(q)/rad
        if(a>maxAngulo){maxAngulo=a;articulacion=asset.doc.nodes[tr.node].name;frameAngulo=f}
      }
      tr.values.push(...q.toArray())
      tr.prev=q
    }
  }
  const name='actuacion',avance=raiz.at(-1)[2]-raiz[0][2]
  writer.clip(name,tiempos,[{node:root.node,path:'translation',values:raiz.flat()},...tracks])
  const salida=writer.finish()
  const report={name,fps,frames,inicioVoz,finVoz,apoyos,raiz,paso,avance,errorIKMax,colisiones,
    maxAngulo,articulacion,frameAngulo,amplitudes,correccionEquilibrioMax,ajusteZMP,dinamico,animo,direccion}
  if(interaccion)report.interaccion=interaccion
  if(muestraCMU.muestras){
    muestraCMU.flexionCodoGrados/=muestraCMU.muestras
    muestraCMU.alcanceFrontalRelativo/=muestraCMU.muestras
    report.seguimientoCMU=muestraCMU
  }
  if(perfil){
    // Contrastar los límites con la trayectoria resuelta. No se cuenta
    // como válida una cadena simplemente porque el destino era factible.
    report.limites=Object.entries(amplitudes).map(([nombre,{min,max}])=>{
      const tope=nombre.endsWith('Leg')?145:150
      return {nombre,min,max,tope,cumple:max<=tope}
    })
  }
  const medicion=medirActuacion(salida,report)
  report.deslizamientoMax=medicion.deslizamientoMax
  report.alturaSuelaMax=medicion.alturaSuelaMax
  report.medicion=medicion
  if(medicion.fisica)report.fisica=resumenFisico(medicion.fisica,report,ajusteZMP?.acoplado)
  return {bytes:salida,report}
}
