// SPDX-License-Identifier: MIT
// Recepción por recepción, sin tomar ni las curvas de flexión ni las
// posiciones del informe del animador. Y vertical y +Z de avance, en metros.
import {Matrix4,Quaternion,Vector3} from 'three'
import {prepararPielParkour} from './auditar-parkour.js'
import {segmentos} from './body-segments.js'

const lados=['Left','Right']
const acciones=['salto libre','doble apoyo','subida a plataforma','voltereta','lateral']
const grados=180/Math.PI
const exigir=(ok,msg)=>{if(!ok)throw Error('Recepciones · '+msg)}
const intervalo=(a,b)=>Array.from({length:b-a},(_,i)=>a+i)
const mayor=(datos,campo)=>datos.reduce((a,b)=>a[campo]>=b[campo]?a:b)
const diferencia=(a,b,factor)=>a.map((v,k)=>(v-b[k])*factor)
const cerca=(a,b)=>Math.abs(a-b)<1e-6

// La matriz de piel es mundo × inversa del enlace. Retirar dicha inversa
// recupera los transformados mundiales incluso durante el giro completo.
function medirTrayectoria(bytes,frames,fps,vertices){
 const m=prepararPielParkour(bytes,frames,fps)
 exigir(m.total===vertices,'La malla y el control no tienen el mismo número de vértices')
 const nombres=new Set(segmentos.flatMap(p=>[p.a,p.b]))
 const huesos=Array.from(nombres,n=>{
  const k=m.nombres.indexOf(n)
  exigir(k>=0&&m.nombres.lastIndexOf(n)===k,'Hueso ausente o ambiguo '+n)
  return {n,k,enlace:m.huesos[k].inv.clone().invert()}
 })
 const matriz=new Matrix4()
 return intervalo(0,frames+1).map(f=>{
  m.clave(f,f,0)
  const p={},q={}
  for(const {n,k,enlace} of huesos){
   matriz.fromArray(m.matrices,16*k).multiply(enlace)
   p[n]=new Vector3().setFromMatrixPosition(matriz)
   if(n.endsWith('Leg'))q[n]=new Quaternion().setFromRotationMatrix(matriz).normalize()
  }
  const cm=new Vector3()
  for(const s of segmentos)cm.addScaledVector(p[s.a].clone().lerp(p[s.b],s.centro),s.masa)
  const muestra={centro:cm.toArray()}
  for(const lado of lados){
   const muslo=lado+'UpLeg',pierna=lado+'Leg'
   const u=p[pierna].clone().sub(p[muslo]),v=p[lado+'Foot'].clone().sub(p[pierna])
   exigir(u.lengthSq()>0&&v.lengthSq()>0,'Tramo de pierna degenerado')
   muestra[lado]={flexion:u.angleTo(v)*grados,q:q[muslo].clone().invert().multiply(q[pierna]).normalize()}
  }
  return muestra
 })
}

function rodilla(trayectoria,lado,inicio,fin,previo){
 const muestra=f=>trayectoria[f][lado]
 const claves=intervalo(previo,fin).map(f=>{
  const a=muestra(f-1),b=muestra(f)
  return {f,flexion:b.flexion,giro:a.q.angleTo(b.q)*grados,cambio:Math.abs(a.flexion-b.flexion)}
 })
 const carga=claves.filter(t=>t.f>=inicio)
 const maxima=mayor(carga,'flexion'),giro=mayor(claves,'giro')
 return {lado,flexionInicial:carga[0].flexion,flexionFinal:carga.at(-1).flexion,flexionMaxima:maxima.flexion,
  frameMaxima:maxima.f,compresionGrados:maxima.flexion-carga[0].flexion,
  extensionGrados:maxima.flexion-carga.at(-1).flexion,giroMaxGrados:giro.giro,frameGiro:giro.f,
  giroMaxEnApoyoGrados:mayor(carga,'giro').giro,cambioFlexionMaxGrados:mayor(claves,'cambio').cambio}
}

function medirRecepcion(trayectoria,r,control,fisica,{despegue,inicio,fin},accion){
 const {masaKg,gravedad:g,fps}=fisica
 const avisos=new Set(),previo=Math.max(despegue+1,inicio-5)
 const rodillas=lados.map(l=>rodilla(trayectoria,l,inicio,fin,previo))
 if(rodillas.some(k=>k.giroMaxGrados>48))avisos.add('Giro de rodilla superior a 48° por clave')
 const centro=f=>trayectoria[f].centro
 const velocidad=f=>diferencia(centro(f+1),centro(f),fps)
 const vEntrada=velocidad(inicio-1),vSalida=velocidad(fin-1)
 const reparto=new Map()
 const serie=intervalo(inicio,fin).map(f=>{
  const d=fisica.serie[f-1]
  exigir(d?.f===f&&centro(f).every((x,i)=>cerca(x,d.centro[i])),'El centro de masa no coincide con el GLB en F'+f)
  const fuerza=diferencia(velocidad(f),velocidad(f-1),fps)
  fuerza[1]+=g
  exigir(fuerza.every((x,i)=>cerca(x*masaKg,d.fuerzaN[i])),'Fuerza incompatible con el GLB en F'+f)
  const ids=r.apoyos.flatMap((p,id)=>p.inicio<=f&&p.fin>f?[id]:[])
  exigir(ids.length===d.ventanas.length&&ids.every(id=>d.ventanas.includes(id)),'Apoyos incoherentes en F'+f)
  const normal=d.normalPorApoyoN
  const friccion=fuerza[1]>0?Math.hypot(fuerza[0],fuerza[2])/fuerza[1]:null
  if(friccion!==null)exigir(Number.isFinite(d.friccion)&&Math.abs(d.friccion-friccion)<1e-6*Math.max(1,friccion),
   'Fricción incompatible con el GLB en F'+f)
  if(d.fuerzaN[1]<=0)avisos.add('Carga normal no positiva')
  if(d.friccion>fisica.friccion)avisos.add('Demanda de fricción excesiva')
  if(normal==null){
   avisos.add('Reparto de carga indeterminado')
   if(d.fuerzaN[1]>0&&d.friccion<=fisica.friccion)avisos.add('Presión fuera de huella o huella insuficiente')
  }
  else exigir(d.fuerzaN[1]>0&&d.friccion<=fisica.friccion&&normal.length===ids.length&&normal.every(x=>Number.isFinite(x)&&x>=0)&&
    cerca(normal.reduce((a,x)=>a+x,0),d.fuerzaN[1]),'Reparto incoherente en F'+f)
  for(const [j,id] of d.ventanas.entries()){
   if(!reparto.has(id)){
    const p=r.apoyos[id],c=control.apoyos[id]
    exigir(c?.inicio===p.inicio&&c.fin===p.fin&&c.lado===p.lado&&c.muestras===2*(p.fin-p.inicio)-1,
     'Faltan muestras de contacto para la ventana '+id)
    exigir([c.derivaMm,c.penetracionMm,c.separacionMm].every(Number.isFinite),'Contacto inválido')
    if(c.derivaMm>5)avisos.add('Deriva de pie superior a 5 mm')
    if(c.penetracionMm>2)avisos.add('Penetración de pie superior a 2 mm')
    if(c.separacionMm>5||c.fuera5mm||!c.minContactos)avisos.add('Apoyo fuera de 5 mm')
    reparto.set(id,{id,lado:p.lado,inicio:p.inicio,fin:p.fin,alturaM:p.altura??0,
     derivaMm:c.derivaMm,penetracionMm:c.penetracionMm,separacionMm:c.separacionMm,minContactos:c.minContactos,
     normalesN:[]})
   }
   reparto.get(id).normalesN.push({f,normalN:normal?.[j]??null})
  }
  return {f,alturaM:centro(f)[1],normalN:d.fuerzaN[1],friccion:d.friccion??null,
   desvioPresionM:d.desvioPresionM??null,repartoValido:normal!=null}
 })
 const apoyos=Array.from(reparto.values(),p=>{
  const validas=p.normalesN.filter(q=>q.normalN!==null),n=p.normalesN.length-validas.length
  const impulso=validas.reduce((s,q)=>s+q.normalN/fps,0)
  return {...p,indeterminadas:n,picoObservadoN:validas.length?mayor(validas,'normalN').normalN:null,
   impulsoParcialNs:validas.length?impulso:null,impulsoNormalNs:n?null:impulso}
 })
 const bajo=serie.reduce((a,b)=>a.alturaM<=b.alturaM?a:b),pico=mayor(serie,'normalN')
 const inversion=serie.find(q=>velocidad(q.f)[1]>=0)
 const impulso=serie.reduce((s,q)=>s+q.normalN/fps,0)
 const esperable=masaKg*(vSalida[1]-vEntrada[1]+g*serie.length/fps)
 exigir(cerca(impulso,esperable),'Impulso incompatible con el frenado')
 return {accion,despegue,inicio,fin,previo,rodillas,apoyos,serie,avisos:[...avisos],
  descensoMm:1000*(serie[0].alturaM-bajo.alturaM),frameMinimo:bajo.f,
  recuperacionMm:1000*(serie.at(-1).alturaM-bajo.alturaM),
  velocidadEntradaMps:vEntrada,velocidadSalidaMps:vSalida,frenadaZMps:vEntrada[2]-vSalida[2],
  cambioVerticalMps:vSalida[1]-vEntrada[1],primeraSalidaNoDescendente:inversion?.f??null,
  picoEnPesos:pico.normalN/(g*masaKg),framePico:pico.f,impulsoRequeridoNs:impulso,
  sinReparto:serie.filter(q=>!q.repartoValido).length}
}

// Se distingue el primer aterrizaje sobre los pies de los apoyos intermedios
// de las manos. En este circuito los pasos de carrera tienen vuelos de hasta
// seis intervalos. Si cambia el patrón, el informe exige nueva segmentación.
export function resumirRecepciones(trayectoria,r,control,fisica){
 exigir(fisica.fps===r.fps&&r.fps===24&&fisica.masaKg>0&&fisica.gravedad>0&&trayectoria.length===r.frames+1&&
  control.muestras===r.frames*2+1&&fisica.serie.length===r.frames-1,'Relojes, masa o gravedad incompatibles')
 const ventanas=fisica.vuelos.flatMap(({despegue,recepcion:inicio})=>{
  const pies=r.apoyos.filter(p=>p.inicio===inicio)
  if(!pies.length||inicio-despegue<7)return []
  const fin=Math.max(...pies.map(p=>p.fin))
  exigir(despegue>=0&&inicio<fin&&fin<=r.frames,'Recepción fuera del clip')
  return [{despegue,inicio,fin}]
 })
 exigir(ventanas.length===5&&ventanas.every((v,i)=>!i||v.despegue>=ventanas[i-1].fin-1),
  'Se requieren cinco recepciones de pie tras vuelo largo')
 const recepciones=ventanas.map((v,i)=>medirRecepcion(trayectoria,r,control,fisica,v,r.maniobras?.[i]??acciones[i]))
 const avisos=recepciones.flatMap(q=>q.avisos.map(m=>'F'+q.inicio+' · '+m))
 const pico=mayor(recepciones,'picoEnPesos'),serie=recepciones.flatMap(q=>q.serie)
 const rodillas=recepciones.flatMap(q=>q.rodillas),pies=recepciones.flatMap(q=>q.apoyos)
 const resumen={cantidad:recepciones.length,conAvisos:recepciones.filter(q=>q.avisos.length).length,
  claves:serie.length,sinReparto:serie.filter(q=>!q.repartoValido).length,
  sinCompresion:serie.filter(q=>q.normalN<=0).length,
  excesosFriccion:serie.filter(q=>q.friccion>fisica.friccion).length,
  picoEnPesos:pico.picoEnPesos,framePico:pico.framePico,giroMaxGrados:mayor(rodillas,'giroMaxGrados').giroMaxGrados,
  derivaMm:mayor(pies,'derivaMm').derivaMm,penetracionMm:mayor(pies,'penetracionMm').penetracionMm}
 return {metodo:'recepciones/1',estado:avisos.length?'revisar':'sin avisos en las recepciones',avisos,resumen,recepciones,
  limites:['Se mide desde el primer contacto de pie hasta soltar el último pie inicial, fin excluido. El máximo de giro incluye hasta cinco claves de aproximación.',
   'La flexión vale cero con la pierna recta. La compresión indica cuánto aumenta hasta su máximo y la extensión cuánto disminuye después.',
   'Las velocidades se miden entre claves consecutivas. La frenada Z positiva indica pérdida de velocidad hacia delante. El descenso se mide desde el primer apoyo.',
   'Fuerza requerida según masa y apoyos estimados. Una normal nula en JSON indica reparto indeterminado. El impulso parcial solo suma claves resolubles.',
   'La deriva y el contacto de la suela proceden de cada ventana completa a media clave. El control de todo el recorrido se conserva por separado.']}
}

export function auditarRecepciones(bytes,r,control,fisica){
 exigir(Number.isInteger(r.frames)&&r.frames>0&&r.frames<=3000&&r.fps===24,'Reloj incompatible')
 return resumirRecepciones(medirTrayectoria(bytes,r.frames,r.fps,control.vertices),r,control,fisica)
}
