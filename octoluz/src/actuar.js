// SPDX-License-Identifier: MIT
// Taberna. Coreografía 3D para el bípedo nativo del orco en metros, +Y arriba y +Z delante.
import {Vector3,Quaternion} from 'three'
import {esqueletoNativo,resolverPoseNativa} from './motion.js'
import {check,makeWriter,unpack} from './motion-glb.js'
import {volumenes,auditarClip} from './motion-contact.js'
import {acoplar} from './body-coupled.js'
import {masaArticulada,segmentos} from './body-segments.js'
import {huella,resolverVuelo} from './bipedo-contacto.js'

const {sin,cos,PI}=Math
const clip01=t=>Math.max(0,Math.min(1,t))
function rampa(t,a,b){
  const u=clip01((t-a)/(b-a))
  return u*u*(3-2*u)
}
const arco=(t,a,b,c,d)=>rampa(t,a,b)*(1-rampa(t,c,d))
const mezclar=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
const V=(...a)=>new Vector3(...a)
const lados=['Left','Right']

// Centro de la pelvis. Tramo primero uniforme y segundo a deceleración constante.
function avance(t){
  const u=Math.max(0,t-19)
  return -3+3*(t-u*u/38)/28.5
}
function pisadas(rig,modelo,fps,frames){
  const f=t=>Math.round(t*fps/24)
  const suelo=modelo.suelas.map(lista=>Math.min(...lista.map(k=>modelo.puntos[3*k+1])))
  // Fases de la zancada, incluyendo el contacto que precede a la toma.
  const secuencia=[
    [[-1,4,.162,avance(1.5)-.044,-4],[15,20,.17,avance(17.5)-.006,-3],[31,Infinity,.276,.119,3]],
    [[-9,-4,-.17,avance(-6.5)-.044,3],[7,12,-.164,avance(9.5)-.043,3],
      [23,28,-.19,avance(25.5)+.086,1],[39,Infinity,-.293,-.128,-5]]
  ]
  const apoyos=[]
  const pistas=secuencia.map((filas,i)=>filas.map(([a,b,x,z,yaw])=>{
    const pie=rig.limbs[i].leg[2].rest
    const ancla=[x,pie.y-suelo[i],z]
    const inicio=f(a),fin=Math.min(f(b)+1,frames+1)
    if(fin>0)apoyos.push({lado:lados[i],inicio:Math.max(0,inicio),fin,ancla})
    return {inicio,fin,p:ancla.map((c,k)=>(c-pie.getComponent(k))/rig.scale),yaw}
  }))
  const vuelo=[]
  function pies(f){
    let contactos=0
    const feet=pistas.map((pista,i)=>{
      const j=pista.findIndex(p=>f<p.fin),b=pista[j]
      if(f>=b.inicio){
        contactos++
        return {p:b.p.slice(),pitch:0,yaw:b.yaw}
      }
      const a=pista[j-1],u=(f-a.fin+1)/(b.inicio-a.fin+1)
      // Recogida de talón en la primera mitad, extensión y frenada antes del apoyo.
      const k=rampa(u-.18*u*(1-u),0,1)
      const p=mezclar(a.p,b.p,k)
      const cierre=j===pista.length-1
      const alto=cierre?(i ? .113 : .19):.223
      const onda=sin(PI*u)**2
      p[0]+=(i?-1:1)*.025*onda
      p[1]+=alto*onda*(1+.29*cos(PI*u))
      return {p,pitch:(alto/.284)*onda*(33+40*cos(PI*u)),yaw:a.yaw+(b.yaw-a.yaw)*k}
    })
    if(!contactos)vuelo.push(f)
    return {feet,enAire:!contactos}
  }
  return {pies,apoyos,vuelo}
}

// El pulso de la carrera gobierna pelvis, escápulas y braceo opuesto.
// Los tiempos del texto se expresan como fracción de la frase.
function dirigir(f,{fps,habla,fin,frames},rig){
  const t=f*24/fps,s=f/fps,v=(f-habla)/(fin-habla)
  const fase=(t-1.5)*PI/8,correr=1-rampa(t,23,41)
  const freno=arco(t,24,32,35,45),caida=arco(t,29,39,39,53)
  const busca=rampa(t,34,41),reconoce=arco(t,39,45,47,56)
  const sonrisa=arco(t,47,57,62,73)
  const pausa=rampa(v,.95,1.18)
  const compas=sin(s*3.1-.4)+.24*sin(s*5.7)
  const toma=arco(v,-.14,.095,.17,.42)
  const aparta=arco(v,.18,.33,.365,.54)
  const carga=arco(v,.37,.49,.5,.61)
  const amenaza=arco(v,.455,.608,.758,.989)
  const marca=arco(v,.55,.612,.62,.714)
  const cierre=arco(v,.753,.846,.872,1.061)
  const reta=arco(v,.12,.27,.325,.44)
  const acento=arco(v,.024,.094,.1,.218)+.6*arco(v,.265,.334,.35,.425)+marca+1.12*cierre
  const brazo=sin(fase-.44),paso=sin(fase)
  const descarga=arco(t,27,37,42,61)
  const respira=(1-correr)*compas
  const dx=.018*cos(fase)*correr+.042*descarga-.032*sonrisa+.018*toma-.028*carga+.051*amenaza-.021*pausa+.006*respira
  const dy=-.069-.05*correr-.021*cos(2*fase)*correr-.053*caida+.015*sonrisa+.005*respira-.022*amenaza-.008*acento
  const dz=t<=38?avance(t):.034*arco(t,38,43,43,54)-.012*sonrisa+.012*toma-.026*carga+.026*amenaza
  const root=[dx,dy,(dz-rig.bones.Hips.rest.z)/rig.scale]
  const hips=[1.1*correr,7.8*paso*correr-7*descarga+3*toma-4*carga+7*amenaza,-2.5*cos(fase)*correr+1.6*descarga]
  const torso=[4+11*correr-10*freno+11*caida-5*sonrisa+2*toma-4*carga+6.6*amenaza+2*acento-1.5*respira,
    -17*paso*correr+5*busca-10*descarga+6*toma-11*aparta-8*carga+13*amenaza+1.6*respira,
    5*cos(fase-.41)*correr+3*descarga-3*sonrisa+2*toma-3*amenaza+respira]
  const look=[4.4+1.9*sin(2*fase)*correr+5*caida-8*reconoce-7*sonrisa-2.7*aparta+4.4*acento+1.9*amenaza-.57*respira-3*pausa,
    -6+1.8*paso*correr+16*busca+3*reconoce-1.7*sonrisa+1.8*toma-2*carga-1.9*amenaza+.56*respira,
    -1.6*brazo*correr-2.6*reconoce+6.9*sonrisa+2.7*toma-4*aparta+2.1*amenaza-2*cierre+.65*respira]
  if(f>fin&&frames-fin>72){
    const u=(f-fin)/(frames-fin)
    const atiende=rampa(u,.04,.16),baja=rampa(u,.414,.552)
    look[0]+=5*atiende+12*baja-4*rampa(u,.87,.94)
    look[1]+=5*atiende-31*baja
    look[2]-=6*atiende-9*baja
    torso[1]-=10*baja
    torso[0]-=4*rampa(u,.79,.96)
  }
  const hands=[1,-1].map((sign,i)=>{
    const balance=.5+.5*sign*brazo
    let meta=[.35*sign,-.855,.195+.023*respira]
    let polo=[sign*.66,-.42,-1],lift=1.2+respira,forward=2,curl=.39+.041*respira,palma=0
    const gesto=(t,obj,p,l,a,c,g)=>{
      meta=mezclar(meta,obj,t);polo=mezclar(polo,p,t)
      lift+=(l-lift)*t;forward+=(a-forward)*t;curl+=(c-curl)*t;palma+=(g-palma)*t
    }
    // Interpolar el arco del braceo alrededor del hombro mantiene el codo
    // flexionado al cruzar el torso sin acelerar la muñeca en el centro.
    const angulo=-.155+1.57*balance
    gesto(correr,[sign*(.363-.277*balance),-.732*cos(angulo),.732*sin(angulo)],
      [sign*.67,-.94,-1],2+5*balance,8*balance,.67,0)
    gesto(arco(t,28,37,39,54),[sign*(i?.354:.56),i?-.37:-.55,i?.57:.33],[sign*.8,-1,-1],6,5,.25,8)
    if(i){
      gesto(toma,[.127,-.22,.656],[-.82,-.81,-.71],6,8,.74,12)
      gesto(carga,[-.29,-.48,.291],[-.92,-.88,-1],4,-4,.71,6)
      gesto(amenaza,[-.09,.088+.085*marca,.841+.082*marca],[-.76,-.88,-.65],8,13,.83,33)
      gesto(cierre,[-.014,-.238,.57],[-.96,-1,-.8],6,7,.81,4)
    }else{
      gesto(reta,[.38,-.288,.631],[.85,-.95,-.74],6,4,.136,51)
      gesto(amenaza,[.44,-.76,-.033],[.79,-.67,-1],1,-3,.72,0)
    }
    const h={target:meta,pole:polo,lift,forward,curl,open:0,tilt:0,reach:0,palma,muneca:0}
    // Contrapunto al puño cerrado. El índice se extiende antes del golpe de voz.
    if(i){
      const ext=arco(v,.47,.556,.791,.885)
      h.falanges={Index:[58,73,43].map(x=>x*curl*(1-ext))}
    }
    return h
  })
  return {root,hips,torso,look,hands,aperturaRodilla:.235,apuntar:arco(v,.47,.605,.765,.898)}
}

// Orientar el índice extendido hacia el mismo contraplano que la mirada.
// Usamos la dirección de reposo para no compensar la flexión de la falange.
function pose(rig,m){
  const metas=resolverPoseNativa(rig,m)
  if(m.apuntar){
    const b=rig.bones,h=b.RightHand
    const indice=b.RightHandIndex3.rest.clone().sub(b.RightHandIndex1.rest).normalize().applyQuaternion(h.w)
    const giro=new Quaternion().setFromUnitVectors(indice,V(.21,.02,1).normalize())
    giro.slerp(new Quaternion(),1-m.apuntar*Math.min(1,.82/Math.max(1e-8,giro.angleTo(new Quaternion()))))
    h.w.premultiply(giro)
    h.q.copy(h.parent.w).invert().multiply(h.w)
    for(const [nombre,j] of rig.joints)if(nombre.startsWith('RightHand')&&j!==h){
      j.p.copy(j.offset).applyQuaternion(j.parent.w).add(j.parent.p)
      j.w.copy(j.parent.w).multiply(j.q)
    }
  }
  return metas
}

// El optimizador emplea los 16 segmentos materiales, con dos masas por segmento.
// Mantener las dos posiciones longitudinales de la entrada como restricciones.
function estabilizar(rig,modelo,planes,pisada,{fps,habla}){
  const n=planes.length
  const controles=[['root',0,.012],['root',2,.016],['root',1,.006],
    ['hips',0,.45],['hips',2,.5],['torso',0,.93],['torso',2,.91],['torso',1,.44]]
  const pesos=segmentos.flatMap(a=>[a.masa*.5,a.masa*.5])
  const soportes=planes.map((m,f)=>{
    const pts=[]
    for(const [i,lado] of lados.entries()){
      if(!pisada.apoyos.some(a=>a.lado===lado&&a.inicio<=f&&a.fin>f))continue
      const pie=m.feet[i],d=V(...pie.p).multiplyScalar(rig.scale)
      for(const k of modelo.suelas[i])pts.push(huella(V().fromArray(modelo.puntos,3*k),rig,pie,i).add(d))
    }
    return pts
  })
  // Reserva angular previa al despegue y al primer contacto.
  const techos=planes.map(m=>{
    pose(rig,m)
    return (rig.bones.Hips.p.y-rig.bones.Hips.rest.y)/rig.scale
  })
  for(const [f,m] of planes.entries()){
    for(let i=Math.max(0,f-5);i<=Math.min(n-1,f+5);i++)
      m.root[1]=Math.min(m.root[1],techos[i]-.011+5*((i-f)/fps)**2)
  }
  const vuelos=[]
  for(const i of pisada.vuelo){
    let a=i-1,b=i+1
    while(planes[a].enAire)a--
    while(planes[b].enAire)b++
    vuelos[i]={a,b,u:(i-a)/(b-a),pesos}
  }
  const leer=i=>{
    const m=planes[i]
    pose(rig,m)
    const limites=rig.limbs.map(({leg:[a,b,c]})=>
      b.offset.length()+c.offset.length()-.008-c.p.distanceTo(a.p))
    return {p:masaArticulada(rig.bones),modelos:[pesos],limites}
  }
  const mover=(i,j,dt)=>{
    if(vuelos[i])return
    const [campo,k,d]=controles[j]
    if(j===1&&(i===0||i===Math.round(38*fps/24)||i===n-1))return
    planes[i][campo][k]+=d*dt
  }
  const ajuste=acoplar({n,fps,D:controles.length,leer,mover,soportes,escala:rig.scale,vuelos,maxPasos:12})
  const plan={direccion:{vuelo:pisada.vuelo}}
  resolverVuelo({rig,planes,plan,fps},pose)
  return {ajuste,balistica:plan.direccion.balistica}
}

export function actuar(bytes,{fps=24,frames,habla=65,fin}={}){
  check([fps,frames,habla,fin].every(Number.isInteger)&&fps>=24&&fps<=60&&habla>=2.4*fps&&
    fin-habla>=2*fps&&frames>fin&&frames<=fps*30,'Tiempo inválido para la entrada y el diálogo')
  const fuente=unpack(bytes),rig=esqueletoNativo(fuente.doc)
  check(Math.abs(rig.scale-1)<.01,'Esta coreografía requiere el orco nativo de 2,10 m')
  const modelo=volumenes(bytes,rig)
  const reloj={fps,frames,habla,fin}
  const marcha=pisadas(rig,modelo,fps,frames)
  const tiempos=Array.from({length:frames+1},(_,f)=>f/fps)
  const planes=tiempos.map((_,f)=>({...dirigir(f,reloj,rig),...marcha.pies(f)}))
  const {ajuste,balistica}=estabilizar(rig,modelo,planes,marcha,reloj)
  const raiz={node:rig.bones.Hips.node,path:'translation',values:[]}
  const giros=Array.from(rig.joints,([nombre,h])=>({nombre,h,node:h.node,path:'rotation',values:[]}))
  let maxAngulo=0,articulacion,frameAngulo,errorIKMax=0
  const maximos={}
  const poses=[],rango={},flexion={}
  for(const [f,m] of planes.entries()){
    const metas=pose(rig,m),b=rig.bones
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
  fuente.doc.animations=[]
  writer.clip('taberna',tiempos,[raiz,...giros])
  const salida=writer.finish()
  // El auditor histórico espera el identificador «actuacion». La vista de lectura
  // recibe un alias en memoria. El fichero de salida conserva siempre «taberna».
  const lectura=volumenes(salida,rig)
  lectura.doc.animations[0].name='actuacion'
  const med=auditarClip(lectura,rig,{name:'actuacion',frames:frames+1,fps,inicioVoz:habla,finVoz:fin,
    apoyos:marcha.apoyos,colisiones:{obstaculos:[]},dinamico:true,direccion:{vuelo:marcha.vuelo}})
  const {serie,...fisica}=med.fisica
  const informe={...reloj,clip:'taberna',claves:tiempos.length,huesos:giros.length,unidades:'metros, grados, fotogramas',
    apoyos:med.ventanas,vuelo:marcha.vuelo,verticesSuela:med.verticesSuela,deslizamientoMax:med.deslizamientoMax,
    alturaSuelaMax:med.alturaSuelaMax,penetracionSuelo:med.penetracionSuelo,errorAnclaMax:med.errorAnclaMax,
    errorIKMax,maxAngulo,articulacion,frameAngulo,rango,choques:med.envolventes,muslos:med.muslos,tejido:med.continuo.tejido,
    equilibrioEstatico:med.equilibrio,balistica,ajuste:ajuste.final,fisica,serie,poses,maximos,flexion}
  return {bytes:salida,informe}
}
