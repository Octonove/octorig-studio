// SPDX-License-Identifier: MIT
// Salto lateral de mano derecha, coordenadas en metros, +Y arriba y +Z delante.
import {Vector3,Quaternion} from 'three'
import {esqueletoNativo,resolverPoseNativa} from './motion.js'
import {check,makeWriter,unpack} from './motion-glb.js'
import {abrirGLB} from './face-glb.js'
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion()
const {PI,cos,sin}=Math
const entre=(x,a,b)=>Math.max(a,Math.min(x,b))
function rampa(t,a,b){
 const u=entre((t-a)/(b-a),0,1)
 return u*u*(3-2*u)
}
const arco=(t,a,b,c,d)=>rampa(t,a,b)*(1-rampa(t,c,d))
const mezclar=(a,b,u)=>a.map((x,i)=>x+(b[i]-x)*u)
const lados=['Left','Right']
export function palma(bytes,rig,lado=1){
 const {doc,leer}=abrirGLB(bytes),attr=doc.meshes[0].primitives[0].attributes
 const nombres=doc.skins[0].joints.map(i=>doc.nodes[i].name)
 const P=leer(attr.POSITION,'VEC3'),W=leer(attr.WEIGHTS_0,'VEC4'),J=leer(attr.JOINTS_0,'VEC4',[5121,5123])
 const {along,palm,b}=rig.limbs[lado]
 const puntos=[],suelo=[Infinity,Infinity],origen=b('Hand').rest
 for(let i=0;i<P.length/3;i++){
  const j=P[i*3]<0?1:0
  suelo[j]=Math.min(suelo[j],P[i*3+1])
  let peso=0
  for(let k=i*4;k<i*4+4;k++)if(nombres[J[k]].startsWith(lados[lado]+'Hand'))peso+=W[k]
  if(peso>=.5)puntos.push({i,v:V().fromArray(P,i*3).sub(origen),peso})
 }
 check(puntos.length>20,'La mano no tiene superficie de apoyo')
 const abajo=V(0,-1,0),q=Q().setFromUnitVectors(palm,abajo)
 const dir=along.clone().applyQuaternion(q)
 q.premultiply(Q().setFromAxisAngle(abajo,Math.atan2(dir.x,dir.z)+(lado?.49:-.49)))
 // Orientar la superficie de la mano para maximizar el área de apoyo.
 let mejor=null
 const aux=V()
 for(let j=-5;j<=6;j++)for(let k=-4;k<=4;k++){
  const rotacion=q.clone().premultiply(Q().setFromAxisAngle(V(1,0,0),j*.048)).premultiply(Q().setFromAxisAngle(V(0,0,1),k*.063))
  let minimo=Infinity,elegido
  for(const p of puntos){
   const y=aux.copy(p.v).applyQuaternion(rotacion).y
   if(y<minimo){minimo=y;elegido=p}
  }
  let cerca=0
  for(const p of puntos)if(aux.copy(p.v).applyQuaternion(rotacion).y<minimo+.007*rig.scale)cerca++
  const calidad=cerca/puntos.length-.001*(j*j+k*k)-.1*(1-elegido.peso)
  if(!mejor||calidad>mejor.calidad)mejor={rotacion,calidad,vertice:elegido.i,vector:elegido.v.clone().applyQuaternion(rotacion)}
 }
 return {...mejor,suelo}
}
export function resolver(bytes,rig,{muro,frames,habla,fin}){
 const s=rig.scale,centro=(muro.min[2]+muro.max[2])/2,x=(muro.min[0]+muro.max[0])/2
 const alto=muro.max[1],fondo=muro.max[2]-muro.min[2]
 // La arista de salida del lado de los pies sube con la inclinación de la tapa.
 const realce=Math.max(0,Math.sin(muro.giro||0))*.49*s
 const apoyo=palma(bytes,rig),{rotacion,vector,vertice}=apoyo
 // Margen geométrico para la interpolación de los giros entre muestras de 24 Hz.
 const muñeca=V(x-.37*s,alto-vector.y+.0039,centro-.115*s)
 muñeca.z=entre(muñeca.z,muro.min[2]+.025-vector.z,muro.max[2]-.025-vector.z)
 const objetivo=muñeca.clone().add(vector).toArray();objetivo[1]=alto
 check(objetivo[0]>muro.min[0]&&objetivo[0]<muro.max[0],'Punto de apoyo fuera de la cornisa')
 if(muro.giro){
  const pivote=V(x,alto,centro),q=Q().setFromAxisAngle(V(0,0,1),muro.giro)
  muñeca.sub(pivote).applyQuaternion(q).add(pivote)
  rotacion.premultiply(q)
 }
 const contacto={inicio:36,fin:40,lado:'Right',vertice,objetivo}
 const v=.112*s+.058*(fondo-.33)
 // Avance constante hasta el primer apoyo de recepción y frenada uniforme.
 const z=t=>centro-.30*s+v*(t-37-Math.min(16,Math.max(0,t-48))**2/32-Math.max(0,t-64))
 const apoyos=[]
 function paso(i,a,b,pz,px){
  const pie=rig.limbs[i].leg[2].rest
  const ancla=[x+px*s,pie.y-apoyo.suelo[i]+(a>=56?.00035:.0039*s),pz]
  if(b>=0)apoyos.push({lado:lados[i],inicio:Math.max(a,0),fin:b+1,ancla})
  return {a,b,ancla}
 }
 const pistas=[[paso(0,-2,3,z(.5)-.032*s,.17),paso(0,14,19,z(16.5)-.025*s,.18),paso(0,48,53,z(50),.235),paso(0,63,frames,z(64)+.09*s,.27)],
  [paso(1,-10,-5,z(-7.5)-.03*s,-.17),paso(1,6,11,z(8.5)-.03*s,-.17),paso(1,22,27,z(24.5)+.005*s,-.16),paso(1,56,frames,z(64)-.125*s,-.26)]]
 const planes=[],vuelo=[]
 function pies(t,i){
  const j=pistas[i].findIndex(p=>t<=p.b),sig=pistas[i][j],pie=rig.limbs[i].leg[2].rest
  let p=sig.ancla.slice(),pitch=0
  if(t<sig.a){
   const ant=pistas[i][j-1],u=(t-ant.b)/(sig.a-ant.b)
   const onda=sin(PI*u)**2
   p=mezclar(ant.ancla,sig.ancla,rampa(u,0,1))
   p[1]+=.22*s*onda*(1+.22*cos(PI*u))
   pitch=onda*(27+34*cos(PI*u))
   if(sig.a-ant.b>14){
    const vuelo=arco(t,ant.b,ant.b+5,sig.a-5,sig.a)
    const paso=arco(t,i?28:25,i?37:36,41, i?53:48)
    const tuck=arco(t,i?28:26,i?36:35,i?42:40,i?52:48)
    const estirar=arco(t,22,27,28,34)
    const horizontal=mezclar(ant.ancla,sig.ancla,rampa(t,41,sig.a))[0]
    p[0]=horizontal*(1-paso)+(x+s*(i?.53:.82))*paso
    p[1]=sig.ancla[1]+s*(i?.24:.29)*vuelo*(1-tuck)+(alto+realce+s*(i?.100:.37))*tuck
    if(i)p[1]+=.082*s*arco(t,27,28.5,29,33)
    const arrastre=i?-.22:-.03
    const guia=z(t)+s*(arrastre-(i?0:.18)*estirar+(i?.255:.26)*rampa(t,37,44))
    const b=rampa(t,sig.a-6,sig.a)
    const salida=rampa(t,ant.b,ant.b+(i?3.5:5))
    p[2]=(1-b)*(ant.ancla[2]*(1-salida)+salida*guia)+b*sig.ancla[2]
    // La pierna de atrás pasa primero sobre el borde y se despliega retrasada.
    // Evita acercar el tobillo a la cadera al deshacer el giro de la pelvis,
    // que invertiría el plano de flexión de la rodilla durante la recepción.
    if(i){
     p[1]-=s*entre(.32*(alto/s-.55)+.09,.09,.27)*arco(t,42,46,48,53)
     p[2]-=.245*s*arco(t,42,47,48,54)
    }else{
     p[0]+=.076*s*arco(t,41,44,44,48)
     p[1]-=.06*s*arco(t,40,43,43,46)
    }
    pitch=vuelo*(25-27*tuck)
   }
  }
  return {p:p.map((a,k)=>(a-pie.getComponent(k))/s),pitch,yaw:0}
 }
 for(let t=0;t<=frames;t++){
  const k=arco(t,26,34,40,52),fase=(t-.5)*PI/8,correr=1-rampa(t,20,30)
  const soltar=arco(t,28,36,39,46),freno=arco(t,43,50,51,60)
  const habla1=(t-habla)/Math.max(1,fin-habla)
  const enfasis=arco(habla1,-.03,.22,.28,.59)+arco(habla1,.58,.72,.77,.94)
  const respira=sin(t*.124),atento=arco(t,54,62,64,76)
  const dy=1.023-.041*correr-.029*cos(2*fase)*correr-.114*arco(t,20,24,26,30)-.183*freno-.049*arco(t,45,48,48,50)+.008*respira
  const paso=arco(t,26.8,36,38,50)
  const yy=dy*s*(1-paso)+(alto+.61*s+.55*realce)*paso
  const root=[x/s+.022*cos(fase)*correr+.21*k+.089*freno-.033*enfasis,(yy-rig.bones.Hips.rest.y)/s,(z(t)-rig.bones.Hips.rest.z)/s+.023*enfasis]
  const hips=[2,6*sin(fase)*correr,64*k-1.6*cos(fase)*correr]
  const torso=[6+12*correr+41*k+23*freno+8*enfasis,-15*sin(fase)*correr-9*k+9*enfasis,3*cos(fase)*correr-5*k+2*enfasis]
  const look=[4+16*arco(t,18,29,33,45)+8*freno-4*atento+3*enfasis,-5+6*k+4*enfasis,15*k-1.8*atento+1.6*respira]
  const hands=[1,-1].map((sign,i)=>{
   const paso=.5+.5*sign*sin(fase-.48),ang=-.25+1.64*paso
   let target=[.35*sign,-.855,.195+.03*respira],pole=[sign*.66,-.42,-1],curl=.35
   const gesto=(f,v,p,c)=>{target=mezclar(target,v,f);pole=mezclar(pole,p,f);curl+=f*(c-curl)}
   gesto(correr,[sign*(.375-.24*paso),-.745*cos(ang),.745*sin(ang)],[sign*.67,-.94,-1],.68)
   gesto(arco(t,21,29,43,52),i?[-.43,-.71,.26]:[.86,.11,-.26],[sign*.65,-.48,-1],.24)
   gesto(arco(t,43,49,53,64),[sign*.68,-.46,.36],[sign*.64,-.52,-1],.26)
   gesto(enfasis,i?[-.19,-.23,.77]:[.44,-.73,.11],[sign*.77,-.94,-1],i?.57:.25)
   const h={target,pole,lift:3,forward:3,curl,open:0,tilt:0,reach:0,palma:0,muneca:0}
   if(i&&t>=28&&t<=51){
    const salida=rampa(t,39,44),entrada=1-rampa(t,32,36)
    const destino=muñeca.clone()
    if(muro.desplazamientos)destino.add(V(...muro.desplazamientos[t]))
    destino.y+=s*(.33*salida+.22*entrada)
    destino.z+=s*(.37*salida-.16*entrada)
    Object.assign(h,{pesoApoyo:soltar,muñeca:destino,rotacion,curl:curl*(1-soltar),
     agarre:rotacion,cerrar:arco(t,28,33,42,51)})
   }
   return h
  })
  const feet=[pies(t,0),pies(t,1)],enAire=!apoyos.some(a=>t>=a.inicio&&t<a.fin)
  if(enAire)vuelo.push(t)
  const m={root,hips,torso,look,hands,feet,enAire,aperturaRodilla:.34}
  planes.push(m)
 }
 // Adaptar la trayectoria a la envergadura real, sin escalar las extremidades.
 const brazo=rig.limbs[1].arm,alcance=(brazo[1].offset.length()+brazo[2].offset.length())*.929
 let descenso=0
 for(let f=contacto.inicio;f<contacto.fin;f++){
  resolverPoseNativa(rig,planes[f])
  const d=brazo[0].p.clone().sub(planes[f].hands[1].muñeca)
  descenso=Math.max(descenso,d.y-Math.sqrt(Math.max(.0001,alcance**2-d.x**2-d.z**2)))
 }
 for(let f=29;f<47;f++)planes[f].root[1]-=descenso*arco(f,29,36,39,47)/s
 return {planes,apoyos,contacto,vuelo}
}
export function parkour(bytes,plan){
 const {muro,frames,habla,fin,fps=24}=plan
 check(fps===24&&[frames,habla,fin].every(Number.isInteger)&&frames>=fin&&fin>habla&&habla>=62&&frames<=720,'Reloj incompatible con el salto')
 if(muro?.desplazamientos)check(muro.desplazamientos.length===frames+1&&muro.desplazamientos.every(v=>v.length===3&&v.every(Number.isFinite)),'Trayectoria incompleta')
 const fuente=unpack(bytes),rig=esqueletoNativo(fuente.doc)
 check(muro?.min?.length===3&&muro?.max?.length===3&&muro.min.every((x,k)=>Number.isFinite(x)&&Number.isFinite(muro.max[k])&&x<muro.max[k]),'Muro inválido')
 check(muro.max[1]>0&&muro.max[1]/rig.scale<1.38&&muro.max[2]-muro.min[2]<.66&&muro.max[2]-muro.min[2]>.05,'Obstáculo fuera del alcance')
  check(Math.abs(muro.giro??0)<=Math.PI/18+.00001,'Inclinación excesiva')
  const {planes,apoyos,contacto,vuelo}=resolver(bytes,rig,plan)
  const tiempos=planes.map((_,f)=>f/fps)
  const raiz={node:rig.bones.Hips.node,path:'translation',values:[]}
  const giros=Array.from(rig.joints,([nombre,h])=>({nombre,h,node:h.node,path:'rotation',values:[]}))
  let maxAngulo=0,articulacion,frameAngulo,errorIKMax=0,errorMunecaMax=0
  const maximos={}
  const poses=[],rango={},flexion={}
  for(const [f,m] of planes.entries()){
    const metas=resolverPoseNativa(rig,m),b=rig.bones
    if(f>=contacto.inicio&&f<contacto.fin)errorMunecaMax=Math.max(errorMunecaMax,b.RightHand.p.distanceTo(m.hands[1].muñeca))
    for(const [i,l] of rig.limbs.entries()){
      errorIKMax=Math.max(errorIKMax,l.leg[2].p.distanceTo(metas[i]))
      for(const [a,c,d] of [l.leg,l.arm]){
        const ang=c.p.clone().sub(a.p).angleTo(d.p.clone().sub(c.p))*180/PI
        const nombre=fuente.doc.nodes[c.node].name
        ;(flexion[nombre]??=[]).push(ang)
        const valores=rango[nombre]??=[180,0]
        valores[0]=Math.min(valores[0],ang);valores[1]=Math.max(valores[1],ang)
      }
    }
    const p={raiz:b.Hips.p.toArray(),cabeza:b.Head.p.toArray(),mirada:m.look,
      manoDerecha:b.RightHand.p.toArray(),manoIzquierda:b.LeftHand.p.toArray(),
      pieDerecho:b.RightFoot.p.toArray(),pieIzquierdo:b.LeftFoot.p.toArray(),
      indiceDerecho:b.RightHandIndex3.p.toArray(),nudilloDerecho:b.RightHandIndex1.p.toArray()}
    poses.push(p)
    raiz.values.push(...p.raiz)
    for(const g of giros){
      const q=g.h.q.clone().normalize()
      if(g.prev){
        if(g.prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
        const d=g.prev.angleTo(q)*180/PI
        if(!maximos[g.nombre]||maximos[g.nombre].grados<d)maximos[g.nombre]={grados:d,f}
        if(d>maxAngulo){maxAngulo=d;articulacion=g.nombre;frameAngulo=f}
      }
      g.values.push(...q.toArray());g.prev=q
    }
  }
  const writer=makeWriter(fuente)
  fuente.doc.animations=[];writer.clip('parkour',tiempos,[raiz,...giros])
  return {bytes:writer.finish(),informe:{fps,frames,habla,fin,poses,apoyos,contacto,vuelo,maxAngulo,articulacion,frameAngulo,errorIKMax,errorMunecaMax,maximos,rango,flexion}}
}
