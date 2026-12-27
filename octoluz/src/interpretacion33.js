// SPDX-License-Identifier: MIT
import {Quaternion,Vector3,Euler} from 'three'
import {abrirGLB} from './face-glb.js'
const clamp=(a,b,c)=>Math.max(a,Math.min(c,b))
function suavizar(a,b,t){
 const x=clamp(0,(t-a)/(b-a),1)
 return x*x*(3-2*x)
}
// Relajar el plano de los brazos en A sin tocar el agarre, los apoyos ni las poses soldadas.
export function naturalizar(bytes,r,turno,plan,indice){
 if(!r.cara||r.falloCorporal)return bytes
 const b=Buffer.from(bytes),{doc,leer}=abrirGLB(b),clip=doc.animations[0],m=doc.meshes[0]
 const animal=r.perfil==='cuadrupedo'
 const inversa=new Quaternion(),g=new Quaternion(),q=new Quaternion()
 const pista=(nombre,tipo='rotation')=>{
   const c=clip.channels.find(c=>c.target.path===tipo&&(!nombre||doc.nodes[c.target.node].name===nombre))
   return c?leer(clip.samplers[c.sampler].output,tipo==='rotation'?'VEC4':'SCALAR'):null
 }
 const w=pista(null,'weights'),nombres=m.extras?.targetNames??[],n=nombres.length
 const cabeza=pista('Head'),cuello=pista('Neck')
 const poseA=r.rig.pose==='A'&&!r.movimiento.interaccion?.disponible&&!m.extras?.prendas?.manosJuntas
 const brazos=poseA?['Left','Right'].map((lado,i)=>{
   const nombre=lado+'Arm',codo=lado+'ForeArm',muñeca=lado+'Hand'
   const vector=k=>new Vector3().fromArray(doc.nodes.find(x=>x.name===k).translation)
   return {signo:i?-1:1,arm:pista(nombre),ante:pista(codo),mano:pista(muñeca),a:vector(codo),d:vector(muñeca)}
 }):[]
 const t=turno
 // Frenar el último tramo de la mandíbula cuando salta desde una vocal a
 // un cierre en un solo cuadro. Se conservan las claves de contacto exacto.
 if(w&&m.extras?.labios34){
  const canal=nombres.indexOf('Apertura1')
  const arco=nombres.indexOf('ArcoMandibula1')
  if(canal>=0)for(let f=1;f<plan.frames;f++){
   const j=f*n+canal,ant=w[j-n],actual=w[j]
   if(actual<=0||ant-actual<.48||w[j+n]>.01)continue
   const proporcion=Math.min(.46,(ant-actual-.27)/(ant-actual))
   for(const c of [canal,arco])if(c>=0){
    const l=f*n+c
    w[l]+=proporcion*(w[l-n]-w[l])
   }
  }
 }
 for(let f=0;f<=plan.frames;f++){
  const k=4*f
  const lejos=suavizar(12,46,f)*suavizar(plan.turnos[1].fin+12,plan.turnos[1].habla-3,f)
  const reposo=suavizar(24,52,f)*suavizar(t.salida+21,t.salida-5,f)
  const voz=suavizar(t.habla-10,t.habla+8,f)*suavizar(t.fin+10,t.fin-4,f)
  const pulso=Math.sin((f-t.habla)*.124)*voz
  if(cabeza){
   const mirar=.084*lejos+.022*Math.sin(f*.095+indice)*reposo
   q.fromArray(cabeza,k).multiply(g.setFromEuler(new Euler(-.058*lejos+.034*pulso,mirar,.042*voz*(indice%2?1:-1),'YXZ'))).normalize().toArray(cabeza,k)
  }
  if(cuello)q.fromArray(cuello,k).multiply(g.setFromEuler(new Euler(.014*Math.sin(f*.087+indice),0,.017*pulso))).normalize().toArray(cuello,k)
  for(const {signo,arm,ante,mano,a,d}of brazos){
    if(!arm||!ante||!mano)continue
    const u=q.fromArray(arm,k),v=g.fromArray(ante,k),orig=u.clone().multiply(v)
    const sup=a.clone().applyQuaternion(u),inf=d.clone().applyQuaternion(orig)
    const elevar=suavizar(-.8,-.25,(sup.y+inf.y)/(a.length()+d.length()))
    const relajacion=(1-elevar)*(.73+.15*reposo)
    const ideal=new Vector3(signo*(.21+.023*Math.sin(.08*f+signo)),-.971,clamp(-.65,.55*sup.z/a.length(),.37)).normalize()
    const destino=sup.clone().normalize().lerp(ideal,relajacion).normalize()
    const acento=new Vector3(signo*.032,-.965,clamp(-.28,.88*inf.z/d.length()+.07,.75)).normalize()
    const fin=inf.clone().normalize().lerp(acento,relajacion*.83).normalize()
    const nuevo=new Quaternion().setFromUnitVectors(sup.normalize(),destino).multiply(u).normalize()
    const conCodo=new Quaternion().setFromUnitVectors(inf.normalize(),fin).multiply(orig).normalize()
    nuevo.toArray(arm,k)
    inversa.copy(nuevo).invert().multiply(conCodo).normalize().toArray(ante,k)
  }
  if(!w||!n||animal)continue
  for(let i=0;i<n;i++){
   const j=f*n+i,nombre=nombres[i]
   if(/^Apertura/.test(nombre))w[j]*=m.extras?.labios34?.metodo ? .8 : .67
   if(/^ArcoMandibula/.test(nombre))w[j]*=.71
   if(/^Lengua/.test(nombre))w[j]*=.61
   if(/^Sonrisa/.test(nombre))w[j]*=.66
  }
 }
 return b
}
