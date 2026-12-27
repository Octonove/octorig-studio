// SPDX-License-Identifier: MIT
import {inicio13} from './tutor13.js'
import {generar12} from './generador12.js'
import {liberar12} from './liberar12.js'
import {giro12,frenar13} from './rotacion12.js'
import {generar11,controles11} from './generador11.js'
import {giro11} from './rotacion11.js'
import {liberar10} from './liberar10.js'
import {referencia10} from './modelo10.js'
import {actuadores10,pies10} from './resorte10.js'
import {estabilizarBrazos} from './brazos10.js'
import * as referencias from './referencias09.js'
import {dirigir09} from './direccion09.js'
import {ajustarReloj,anchoCarrera,animar09} from './impulso09.js'
import {dirigirEmocion} from './emocion08.js'
import {elegir,tiempo,marcarRitmo,elegirPostura} from './ruta08.js'
import {interpretar,enlazar} from './estilo07.js'
import {equilibrar,actualizarPoses} from './equilibrio06.js'
import {estabilizarRodillas} from './rodillas06.js'
import {Vector3,Quaternion} from 'three'
import {esqueletoNativo,resolverPoseNativa} from './motion.js'
import {makeWriter,unpack,check} from './motion-glb.js'
import {resolver,palma} from './parkour.js'
import {planificarCircuito} from './itinerario.js'
import {masaArticulada,segmentos} from './body-segments.js'
import {giroBalistico,proyectarDinamica} from './dinamica05.js'
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion()
const {PI,sin,cos}=Math
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const r=(t,a,b)=>{const u=limitar((t-a)/(b-a),0,1);return u*u*(3-2*u)}
const arco=(t,a,b,c,d)=>r(t,a,b)*(1-r(t,c,d))
const mezclar=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u)
const lados=['Left','Right']
function curva(t,claves){
 const idx=claves.findIndex(k=>k[0]>=t)
 if(idx<0)return claves.at(-1)[1]
 if(!idx)return claves[0][1]
 const [a,y,v]=claves[idx-1],[b,z,w]=claves[idx],u=(t-a)/(b-a)
 return y+(z-y)*u*u*(3-2*u)+(b-a)*u*(1-u)*((1-u)*v-u*w)
}
function cm(b){return masaArticulada(b).reduce((p,v,i)=>p.addScaledVector(v,segmentos[i>>1].masa/2),V())}
export function secuencia(bytes,rig,plan){
 const {frames,ruta}=plan,[a,b,c,d]=ruta,s=rig.scale
 const ultimo=resolver(bytes,rig,{muro:d,frames:138,habla:68,fin:126})
 const apoyo=[palma(bytes,rig,0),palma(bytes,rig,1)]
 const v=.112*s+.058*(d.fondo-.33)
 const z4=t=>d.z-.30*s+v*(t-247)
 const borde=c.min[2],tope=c.max[2],h=c.h
 const z=t=>curva(t,[[-12,a.z-4.95,.11],[33,a.z,.11],[86,b.z-.77*s,.084],[88.5,b.z-.592*s,.060],[91,b.z-.4*s,.085],[131,borde-1.11,.081],[139,borde-.37,.077],[151,borde+.55,.084],[164,tope-.36,.077],[189,tope+2.10,.098],[210,z4(210),v],[222,z4(222),v]])
 const x=t=>curva(t,[[0,a.x,0],[39,a.x,0],[79,b.x,0],[97,b.x,0],[131,c.x,0],[170,c.x,0],[207,d.x,0]])
 const suelo=apoyo[0].suelo
 const apoyos=[],contactos=[],planes=[]
 function ancla(i,inicio,fin,z0,altura=0,ancho=anchoCarrera(plan,inicio)){
  const t=(inicio+fin-1)/2,base=rig.limbs[i].leg[2].rest
  const p=[x(t)+(i?-1:1)*s*ancho,altura+base.y-suelo[i]+.0035,z0??z(t)-.017*s]
  const u={lado:lados[i],inicio,fin,ancla:p,altura}
  if(fin>0)apoyos.push({...u,inicio:Math.max(0,inicio)})
  return u
 }
 const pistas=[
  [[-2,4],[14,20],[44,50],[60,66],[76,81],[107,113],[123,129],[150,156,borde+.52,h],[161,165,tope-.40,h],[189,195,tope+2.29],[200,205]],
  [[-10,-4],[6,12],[22,25],[52,58],[68,74],[99,105],[115,121],[131,134,borde-1.02],[157,165,tope-.70,h],[189,193,tope+2.16],[204,206]]
 ].map((linea,i)=>linea.map(q=>ancla(i,...q)))
 for(const p of ultimo.apoyos){
  const i=lados.indexOf(p.lado)
  const n={...p,inicio:p.inicio+210,fin:p.fin+210,altura:0}
  if(n.inicio===210)n.inicio=208
  pistas[i].push(n);apoyos.push(n)
 }
 const dedos=[]
 for(const [etapa,muro,inicio,fin,centro] of [[1,b,87,91,b.z+.047],[2,c,137,142,borde+.044]]){
  for(const [i,lado] of lados.entries()){
   const {rotacion,vector,vertice}=apoyo[i],sign=i?-1:1
   const objetivo=[muro.x+sign*s*.331,muro.h,centro+sign*.012]
   const destino=V(...objetivo).sub(vector);destino.y+=.0031
   contactos.push({lado,inicio,fin,objetivo,vertice,etapa})
   dedos.push({destino,rotacion,inicio,fin,i,etapa})
  }
 }
 contactos.push({...ultimo.contacto,inicio:246,fin:250,etapa:3})
 const grupo=(t,a,b,c,d)=>arco(t,a,b,c,d)
 function pie(t,i,raiz){
  const lista=pistas[i],j=lista.findIndex(p=>p.fin>t),q=lista[j]
  let p=q.ancla.slice(),pitch=0
  if(t<q.inicio){
   const prev=lista[j-1],A=prev.fin-1,B=q.inicio,u=(t-A)/(B-A)
   const onda=sin(PI*u)**2
   p=mezclar(prev.ancla,q.ancla,r(t,A,B))
   p[1]+=.205*s*onda*(1+.2*cos(PI*u));pitch=onda*(28+34*cos(PI*u))*(q.altura?.13:A>=185&&A<202?.21:1)
   if(B-A>13){
    const vuelo1=B<60,vuelo2=B>=60&&B<116,trepa=B>=116&&B<160,giro=B>=180
    const fase=vuelo1?[27,31,37,41]:vuelo2?[81,86,94,99]:trepa?[134,141,146,153]:[166,171,182,188]
    const cierres=grupo(t,...fase)
    const entrada=grupo(t,A,A+Math.min(7,(B-A)*.35),B-7,B)
    const sign=i?-1:1,desfase=vuelo1?(i?-.36:.24):vuelo2?(i?-.46:-.42):trepa?(i?-.37:-.06):-.015
    const vv=vuelo1?(i?.37:.5):vuelo2?.31:trepa?.42:.30
    const abs=vuelo1?a.h+.18:vuelo2?b.h+.09:trepa?h+.12:-Infinity
    const nivel=prev.ancla[1]+(q.ancla[1]-prev.ancla[1])*r(t,A,B)
    const base=mezclar(prev.ancla,q.ancla,u)
    const meta=[raiz[0]+sign*s*(giro?.155:.196),Math.max(abs,raiz[1]-s*vv),raiz[2]+s*desfase]
    p[0]=p[0]+(meta[0]-p[0])*cierres
    p[1]=nivel+.295*s*entrada+.05*s*onda
    p[2]+=((base[2]*.25+raiz[2]*.75)-p[2])*entrada
    p[2]-=.15*s*entrada*(1-cierres)
    p[1]=p[1]+(meta[1]-p[1])*cierres
    p[2]=p[2]+(meta[2]-p[2])*cierres
    if(trepa){
     p[1]=Math.max(p[1],(h+.16)*arco(t,134,141,146,B))
     p[2]-=.34*s*arco(t,133,138,141,146)
    }
    if(vuelo2){
     p[1]=Math.max(p[1],(b.h+.14)*arco(t,80,85,94,99))
     const paso=r(t,91,97)
     const salida=r(t,i?96:97,B)
     p[2]=(1-salida)*(p[2]*(1-r(t,89,92))+(raiz[2]+s*(-.42+.693*paso))*r(t,89,92))+salida*q.ancla[2]
     p[1]=Math.max(p[1],(b.h+.206)*arco(t,87,91,96,i?99:102))
     p[1]+=.145*arco(t,80,81,82,85)
    }
    pitch=entrada*23-cierres*16
   }
  }
  const rest=rig.limbs[i].leg[2].rest
  return {p:p.map((u,k)=>(u-rest.getComponent(k))/s),pitch,yaw:0}
 }
 for(let t=0;t<210;t++){
  const fase=(t-.5)*PI/8
  const salto=grupo(t,22,30,36,46),manos=grupo(t,79,86,91,101),arriba=grupo(t,130,137,142,152),giro=grupo(t,162,171,181,190)
  const enCurso=Math.max(salto,manos,arriba,giro)
  const correr=1-enCurso,recibe=grupo(t,41,44,45,51)+grupo(t,96,99,100,106)+grupo(t,147,150,152,157)+grupo(t,184,190,191,198)
  const empuje=grupo(t,19,22,23,27)+grupo(t,74,78,79,83)+grupo(t,127,131,132,137)+grupo(t,156,161,162,167)
  const nivel=h*grupo(t,137,150,165,188)
  const elevacion=.53*salto+.38*manos+.53*arriba+.80*giro
  const raiz=[x(t)+.019*cos(fase)*correr,(.989-.036*cos(2*fase)*correr-.115*recibe-.1*empuje)*s+nivel+elevacion,z(t)]
  if(t>=81&&t<=97)raiz[1]+=(b.h+.64*s-raiz[1])*manos
  if(t>=131&&t<=149)raiz[1]+=(h+.43*s+.032*s*(t-139)-raiz[1])*arriba
  raiz[1]+=.053*s*arco(t,184,188,189,190)-.125*s*arco(t,189,192,193,198)
  raiz[1]-=s*(.092*arco(t,127,131,134,137)+.123*arco(t,160,163,165,170)+.108*arco(t,185,188,189,191))
  const root=raiz.map((v,k)=>(v-rig.bones.Hips.rest.getComponent(k))/s)
  const hips=[2+72*manos+28*arriba+12*giro,6*sin(fase)*correr,-1.6*cos(fase)*correr]
  const torso=[6+12*correr+20*manos+29*arriba+41*giro+12*salto+21*recibe,-15*sin(fase)*correr,3*cos(fase)*correr]
  const look=[4+16*manos+14*arriba+46*giro+8*recibe,-5+3*enCurso,0]
  const hands=[1,-1].map((sign,i)=>{
   const paso=.5+.5*sign*sin(fase-.48),ang=-.25+1.64*paso
   let target=[sign*(.375-.24*paso),-.745*cos(ang),.745*sin(ang)]
   const gesto=(v,a)=>{target=mezclar(target,a,v)}
   gesto(salto,[sign*.60,i?.14:-.25,i?.66:-.33])
   gesto(Math.max(manos,arriba),[sign*.26,-.77,.4])
   gesto(grupo(t,158,164,165,170),[sign*.4,.47,.70])
   gesto(giro,[sign*.32,-.69,.32])
   gesto(recibe,[sign*.64,-.46,.36])
   const hand={target,pole:[sign*.68,-.9,-1],lift:3,forward:3,curl:.54,open:0,tilt:0,reach:0,palma:0,muneca:0}
   const U=dedos.find(p=>p.i===i&&t>=p.inicio-9&&t<=p.fin+8)
   if(U){
    const {destino,rotacion,inicio,fin}=U,mezcla=grupo(t,inicio-9,inicio,fin-1,fin+8)
    const muñeca=destino.clone()
    muñeca.z+=.42*r(t,fin-1,fin+6)-.30*(1-r(t,inicio-6,inicio))
    muñeca.y+=.50*r(t,fin-1,fin+5)+.47*(1-r(t,inicio-6,inicio))
    Object.assign(hand,{pesoApoyo:mezcla,muñeca,rotacion,curl:.54*(1-mezcla),agarre:rotacion,cerrar:grupo(t,inicio-8,inicio-2,fin+1,fin+8)})
   }
   return hand
  })
  const feet=[pie(t,0,raiz),pie(t,1,raiz)]
  const m={root,hips,torso,look,hands,feet,enAire:!apoyos.some(p=>t>=p.inicio&&t<p.fin),aperturaRodilla:.34}
  if(t>=202){
   const fin=ultimo.planes[0],peso=r(t,202,210)
   for(const k of ['hips','torso','look'])m[k]=mezclar(m[k],fin[k],peso)
   for(let i=0;i<2;i++)hands[i].target=mezclar(hands[i].target,fin.hands[i].target,peso)
   m.feet[1].p=mezclar(m.feet[1].p,fin.feet[1].p,r(t,205,210))
  }
  planes.push(m)
 }
 planes.push(...ultimo.planes)
 // Ajuste de alcance bilateral en cada clave de carga.
 for(const ini of [87,137]){
  const n=ini===87?4:5
  let bajar=0
  for(let f=ini;f<ini+n;f++){
   const m=planes[f];resolverPoseNativa(rig,m)
   for(let i=0;i<2;i++){
    const [a,b,c]=rig.limbs[i].arm,d=a.p.clone().sub(m.hands[i].muñeca),L=(b.offset.length()+c.offset.length())*.945
    bajar=Math.max(bajar,d.y-Math.sqrt(Math.max(.002,L*L-d.x*d.x-d.z*d.z)))
   }
  }
  for(let f=ini-6;f<ini+n+6;f++)planes[f].root[1]-=bajar*grupo(f,ini-6,ini,ini+n-1,ini+n+5)/s
 }
 return {planes,apoyos,contactos}
}
export function acrobatica(bytes,plan,opciones={}){
 const fuente=unpack(bytes),rig=esqueletoNativo(fuente.doc)
 const {frames,fps,habla,fin}=plan
 check(Math.abs(plan.escala-rig.scale)<1e-5,'El plan pertenece a otra escala')
 const {planes,apoyos,contactos}=secuencia(bytes,rig,plan)
 const direccion=interpretar(planes,apoyos,plan,opciones.marcas)
 elegirPostura(planes,plan)
 marcarRitmo(planes,apoyos,contactos,plan)
 const F=tiempo(plan.receta)
 const generativo=plan.ajuste.semilla11!==undefined
 const perfil=generativo?referencias:referencia10(referencias,plan)
 const locomocion=animar09(planes,apoyos,plan,perfil)
 if(generativo){
  if(opciones.ablacion!=='sinRed')locomocion.generativo=plan.ajuste.red12?generar12(planes,locomocion,plan,rig,apoyos,opciones.ablacion):generar11(planes,locomocion,plan,opciones.ablacion==='media')
 }
 else locomocion.aprendizaje=perfil.aprendizaje
 locomocion.pies=pies10(planes,rig,apoyos,plan)
 locomocion.musculos=actuadores10(planes,rig,apoyos,contactos,plan)
 const emocion=dirigirEmocion(planes,plan,opciones.marcas,opciones.audio,direccion)
 const parametros={fps,apoyos,contactos,masaKg:plan.biomecanica.masaKg,friccion:.82}
 // Mantener un margen de flexión al recibir el salto. Al interpolar un segmento
 // casi recto, la suela puede cruzar el plano entre dos claves de apoyo.
 for(let f=0;f<F(210);f++){
  const m=planes[f]
  resolverPoseNativa(rig,m)
  const base=rig.bones.Hips
  let bajar=0
  for(const [k,l] of rig.limbs.entries()){
   if(!apoyos.some(p=>p.lado===lados[k]&&p.inicio<=f&&p.fin>f))continue
   const [u,v,w]=l.leg,limite=.947*(v.offset.length()+w.offset.length())
   const d=u.p.clone().sub(w.p)
   bajar=Math.max(bajar,d.y-Math.sqrt(Math.max(.0001,limite**2-d.x**2-d.z**2)))
  }
  if(bajar>0)m.root[1]=(base.p.y-bajar-base.rest.y)/rig.scale
 }
 const dinamica=proyectarDinamica(rig,planes,{...parametros,intensidad:1,limiteM:.90,frenada:1,equilibrio:.6,...opciones})
 
 // Barrido analítico del extremo de la pierna durante el paso de la segunda tabla.
 for(let f=F(85);f<=F(100);f++){
  const m=planes[f],tabla=plan.ruta[1]
  for(const [i,pie] of m.feet.entries()){
   const origen=rig.limbs[i].leg[2].rest,z=origen.z+rig.scale*pie.p[2]
   const peso=arco(z,tabla.min[2]-.51,tabla.min[2]-.27,tabla.max[2]+.16,tabla.max[2]+.49)
   const suelo=tabla.h+.292*rig.scale
   pie.p[1]+=peso*Math.max(0,(suelo-origen.y)/rig.scale-pie.p[1])
  }
 }
 // Reducir cambios de dirección al entrar en la postura agrupada.
 for(let i=0;i<2;i++)for(const [a,b] of [[26,42],[81,98],[135,148],[166,187]].map(p=>p.map(F))){
  const pasos=planes.map(p=>p.feet[i].p)
  for(let f=a;f<=b;f++){
   const peso=arco(f,a-1,a+2,b-2,b+1)
   const meta=pasos[f].map((p,k)=>(pasos[f-2][k]+4*pasos[f-1][k]+6*p+4*pasos[f+1][k]+pasos[f+2][k])/16)
   planes[f].feet[i].p=mezclar(pasos[f],meta,peso)
  }
 }
 // Fijar la traslación del centro de masa tras filtrar las curvas distales.
 dinamica.rodillas=estabilizarRodillas(rig,planes,apoyos,contactos,plan)
 dinamica.cierre=proyectarDinamica(rig,planes,{...parametros,limiteM:.9})
 const tipo=plan.receta.descenso.id
 let rotacionCM=tipo==='fondo'?{angulos:planes.map(()=>0),eje:'ninguno',maximoGrados:0}:(plan.ajuste.red12?giro12:generativo?giro11:giroBalistico)(rig,planes,F(164),F(189),fps,tipo==='pirueta'?'y':'x')
 if(plan.ajuste.match13)rotacionCM=frenar13(rig,planes,F(164),F(189),fps,tipo,rotacionCM)
 dinamica.giro=rotacionCM
 const giros=Array.from(rig.joints,([nombre,h])=>({nombre,h,node:h.node,path:'rotation',values:[]}))
 const raiz={node:rig.bones.Hips.node,path:'translation',values:[]}
 const flexion={},poses=[],maximos={},palancas={LeftHand:[],RightHand:[]}
 let maxAngulo=0,articulacion,frameAngulo,errorMunecaMax=0
 for(const [f,m] of planes.entries()){
  resolverPoseNativa(rig,m)
  const b=rig.bones,pivote=cm(b)
  // Una vuelta completa de la raíz en torno al CM, con mayor velocidad angular al agrupar las piernas.
  const giro=Q().setFromAxisAngle(rotacionCM.eje==="y"?V(0,1,0):V(1,0,0),rotacionCM.angulos[f])
  const mundo=p=>p.clone().sub(pivote).applyQuaternion(giro).add(pivote)
  for(const [i,l] of rig.limbs.entries()){
   for(const [a,c,d] of [l.leg,l.arm]){
    const ang=c.p.clone().sub(a.p).angleTo(d.p.clone().sub(c.p))*180/PI
    ;(flexion[fuente.doc.nodes[c.node].name]??=[]).push(ang)
   }
   if(m.hands[i].pesoApoyo===1)errorMunecaMax=Math.max(errorMunecaMax,l.arm[2].p.distanceTo(m.hands[i].muñeca))
  }
  const p={raiz:mundo(b.Hips.p).toArray(),cabeza:mundo(b.Head.p).toArray(),centro:pivote.toArray(),manoDerecha:mundo(b.RightHand.p).toArray(),manoIzquierda:mundo(b.LeftHand.p).toArray(),pieDerecho:mundo(b.RightFoot.p).toArray(),pieIzquierdo:mundo(b.LeftFoot.p).toArray()}
  poses.push(p);raiz.values.push(...p.raiz)
  for(const k of Object.keys(palancas)){
   const v=mundo(b[k+'Middle3'].p).sub(mundo(b[k].p))
   palancas[k].push({v,w:giro.clone().multiply(b[k].w)})
  }
  for(const g of giros){
   const q=g.h.q.clone().normalize()
   if(g.h===b.Hips)q.premultiply(giro)
   if(g.prev){
    if(g.prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w)
    const d=g.prev.angleTo(q)*180/PI
    if(!maximos[g.nombre]||maximos[g.nombre].grados<d)maximos[g.nombre]={grados:d,f}
    if(d>maxAngulo){maxAngulo=d;articulacion=g.nombre;frameAngulo=f}
   }
   g.values.push(...q.toArray());g.prev=q
  }
 }
 // Limitar la velocidad de las muñecas libres. Los fotogramas de contacto
  // y los de aproximación inmediata tienen prioridad sobre la suavidad.
 for(const g of giros)if(/^(Left|Right)Hand$/.test(g.nombre)){
  const q=f=>Q().fromArray(g.values,4*f)
  for(let f=2;f<frames-1;f++){
   if(contactos.some(p=>f>=p.inicio-2&&f<p.fin+2))continue
   if(q(f-1).angleTo(q(f))>.68||q(f).angleTo(q(f+1))>.68){
    const antes=q(f),despues=q(f).slerp(q(f-1).slerp(q(f+1),.5),.72).normalize()
    despues.toArray(g.values,4*f)
    // Compensar el desplazamiento del centro de masa por el cambio del hueso distal en vuelo.
    if(!apoyos.some(a=>a.inicio<=f&&a.fin>f)){
     const {v,w}=palancas[g.nombre][f],rot=w.clone().multiply(antes.invert()).multiply(despues).multiply(w.clone().invert())
     const cambio=v.clone().applyQuaternion(rot).sub(v).multiplyScalar(.006*.49).toArray()
     for(let j=0;j<3;j++){
      raiz.values[3*f+j]-=cambio[j]
      for(const [k,p] of Object.entries(poses[f]))if(k!=='centro')p[j]-=cambio[j]
     }
    }
   }
  }
 }
 direccion.enlace=enlazar(giros,contactos)
 if(plan.ajuste.liberar!==false)locomocion.libres=plan.ajuste.red12?liberar12(giros,locomocion.cambios,plan.ajuste.conservador,plan.ajuste.filtro11,{rig,raiz,plan,apoyos}):liberar10(giros,locomocion.cambios,plan.ajuste.conservador,plan.ajuste.filtro11)
 dinamica.equilibrio=equilibrar(bytes,rig,raiz,giros,{...parametros,plan,cambios:locomocion.cambios})
 dinamica.brazos=estabilizarBrazos(bytes,rig,raiz,giros,{...parametros,plan})
 actualizarPoses(rig,raiz,giros,poses,flexion)
 maxAngulo=0
 for(const g of giros){
  let pico=0,t=0
  for(let f=1;f<=frames;f++){
   const d=Q().fromArray(g.values,4*f-4).angleTo(Q().fromArray(g.values,4*f))*180/PI
   if(d>pico){pico=d;t=f}
  }
  maximos[g.nombre]={grados:pico,f:t}
  if(pico>maxAngulo){maxAngulo=pico;articulacion=g.nombre;frameAngulo=t}
 }
 const writer=makeWriter(fuente)
 fuente.doc.animations=[];writer.clip('parkour',planes.map((_,f)=>f/fps),[raiz,...giros])
 return {bytes:writer.finish(),informe:{locomocion,emocion,maniobras:plan.maniobras,direccion,fps,frames,habla,fin,poses,apoyos,contactos,maxAngulo,articulacion,frameAngulo,errorMunecaMax,maximos,flexion,dinamica,masaKg:parametros.masaKg,friccion:parametros.friccion}}
}
export function controles12(opciones){
 const a=controles11(opciones)
 if(!opciones.generativo||opciones.generativo.modelo===11){
  if(a?.red12&&!Number.isSafeInteger(a.semilla11))throw Error('Falta semilla para red12')
  return a
 }
 const {trenSuperior=.88,variacion=.42,inclinacion=8}=opciones.generativo
 return {...a,red12:true,apoyo12:.09,alto12:trenSuperior,variacion12:variacion,inclinar12:inclinacion,borde12:.008}
}
export function trazar(bytes,entorno,orden,estilo,opciones={}){
 const rig=esqueletoNativo(unpack(bytes).doc)
 const d=dirigir09(orden,estilo,rig,opciones)
 const g=opciones.generativo
 if(g!==undefined&&opciones.ajuste!==undefined)throw Error('Indica generativo o ajuste, nunca ambos')
 const ajuste=g===false?{}:opciones.ajuste!==undefined||[11,12].includes(g?.modelo)?controles12(opciones):inicio13(d,g)
 if(ajuste.match13&&!ajuste.red12)throw Error('Motion Matching necesita una propuesta generativa')
 return {...ajustarReloj(elegir(planificarCircuito(entorno,orden,rig.scale),d.estilo,d),d,ajuste),pisada10:true}
}
