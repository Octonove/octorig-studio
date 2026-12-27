// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {check} from './motion-glb.js'
const V=(...v)=>new Vector3(...v),vertical=V(0,1,0),rad=Math.PI/180
const pulso=(x,a,b)=>Math.exp(-((x-a)**2)/(b*b))
// Huellas absolutas en dos arcos. Cada pie gira únicamente durante el vuelo.
// Se limita el cambio de rumbo por la longitud de paso y la batalla.
export function direccionQ(rig,{animo='atento',giro=9,energia,inicioVoz,finVoz,fps},paso,separacion){
  check(Number.isFinite(giro)&&Math.abs(giro)<=25,'Giro fuera del límite de 25 grados')
  const rumbo=Math.sign(giro)*Math.min(Math.abs(giro),.29*paso/(rad*separacion))
  const pivote=rig.todos[1].rest
  const anclas=[0,1,2].map(n=>({yaw:[0,rumbo,-.48*rumbo][n],
    delta:V([0,.43,.69][n]*paso*Math.sin(rumbo*rad),0,n*paso)}))
  function huella(p,n){
    const a=anclas[n]
    return p.clone().sub(pivote).applyAxisAngle(vertical,a.yaw*rad).add(pivote).add(a.delta)
  }
  let acento=inicioVoz+Math.round(.42*(finVoz-inicioVoz)),max=0
  for(let i=inicioVoz+4;i<finVoz-4;i++){
    const e=(energia?.[i]??0)+.5*((energia?.[i-1]??0)+(energia?.[i+1]??0))
    if(e>max){max=e;acento=i}
  }
  const guion={animo,rumbo,acento,accion:animo==='alegre'?'invitar':animo==='sereno'?'olfatear':'escuchar',
    eventos:[{frame:Math.round(.21*inicioVoz),accion:'orientar el hocico'},{frame:inicioVoz-7,accion:'recibir el peso'},
    {frame:acento,accion:'acentuar'},{frame:finVoz-1,accion:'preparar salida'}]}
  function actuar(i,raiz,salida,u,marcha){
    const k=salida?1:0
    const yaw=anclas[k].yaw*(1-u)+anclas[k+1].yaw*u
    const p=huella(rig.todos[0].rest,k).lerp(huella(rig.todos[0].rest,k+1),u)
    raiz.x=p.x;raiz.z=p.z
    const t=(i-inicioVoz)/fps,s=(i-finVoz)/fps,r=(i-acento)/fps
    const interes=pulso(t,-1.03,.44),partir=pulso(s,.46,.39),recibir=pulso(t,-.42,.23)
    const golpe=pulso(r,.07,.19)-.68*pulso(r,-.19,.17)
    const vuelta=(rumbo>=0?1:-1)*(interes-partir)
    const saludo=animo==='alegre'?1.25:animo==='atento'?.52:1
    const bajar=(animo==='sereno'?11:6)*interes+4.2*saludo*golpe-4.3*partir
    const ladear=saludo*(6.8*recibir-4.4*pulso(r,.31,.33)+2.8*partir)
    const mirar=8*vuelta-4.8*golpe-yaw*.8
    const carga=recibir+.7*pulso(s,.16,.23)
    raiz.y-=rig.h*(.011*carga+.003*marcha)
    return {yaw,bajar,ladear,mirar,carga}
  }
  return {guion,actuar,huella,anclas}
}

// Masa normalizada por longitud dentro de cada grupo. El centro segmentario
// emplea el punto medio de cada barra y una cabeza con brazo de palanca real.
export function segmentosQ(rig){
  const b=rig.todos,l=[]
  const mitad=(a,c)=>a.pos.clone().lerp(c.pos,.5)
  const fila=(masa,p)=>l.push({masa,p})
  fila(.284,mitad(b[0],b[1]));fila(.304,mitad(b[1],b[2]))
  fila(.066,mitad(b[3],b[4]))
  fila(.106,V(0,.01*rig.h,.058*rig.h).applyQuaternion(b[4].w).add(b[4].pos))
  for(const {cadena:a} of rig.patas){
    const largo=a.slice(1).map(d=>d.local.length()),s=largo[0]+largo[1]*.6+largo[2]*.26
    for(const [j,w] of [1,.6,.26].entries())fila(.053*w*largo[j]/s,mitad(a[j],a[j+1]))
    fila(.005,a[3].pos.clone())
  }
  if(rig.cola.length)for(const d of rig.cola)fila(.008/rig.cola.length,d.pos.clone())
  else fila(.008,b[0].pos.clone())
  return l
}
// Σ m r × a en el plano de contacto. La componente horizontal del momento
// de reacción fija el centro de presión incluso al rotar el tronco.
export function presionQ(a,b,c,fps){
  const f=V(),momento=V()
  for(const [i,{masa,p}] of b.entries()){
    const acc=a[i].p.clone().add(c[i].p).addScaledVector(p,-2).multiplyScalar(fps**2)
    acc.y+=9.81
    acc.multiplyScalar(masa)
    f.add(acc);momento.add(p.clone().cross(acc))
  }
  return {f,x:momento.z/f.y,z:-momento.x/f.y}
}

// Cambio continuo de rasante, eje longitudinal en metros.
export function relieveQ(rampa){
  if(rampa==null)return ()=>({y:0,pitch:0})
  const {inicio,fin,altura}=rampa
  check([inicio,fin,altura].every(Number.isFinite)&&fin>inicio&&Math.abs(altura)/(fin-inicio)<.14,'Rampa de pendiente no válida')
  return z=>{
    const t=Math.max(0,Math.min(1,(z-inicio)/(fin-inicio)))
    return {y:altura*t*t*(3-2*t),pitch:-Math.atan(6*t*(1-t)*altura/(fin-inicio))/rad}
  }
}
