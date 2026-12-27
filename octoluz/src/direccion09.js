// SPDX-License-Identifier: MIT
// Dirección reproducible del circuito. Reglas de vocabulario, sin red ni ejecución del texto.
import {segmentos} from './body-segments.js'

const exigir=(x,m)=>{if(!x)throw Error('Dirección · '+m)}
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const media=(a,b)=>(a+b)*.5
const redondear=n=>Number(n.toFixed(6))
const limpiar=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .replace(/[’']/g,'').replace(/(\d),(\d)/g,'$1.$2').replace(/[-‑–](?=[a-z])/g,' ').replace(/\s+/g,' ').trim()
const negacion=/\b(?:no|nunca|jamas|sin|evita\w*|prohib\w*|not|dont|never|skip|avoid\w*|without|cannot|cant)\b/
const accion=/\b(?:recorre|recorrer|recorra|recorras|corre|correr|corra|corras|supera|superar|superes|completa|completar|complete|completes|termina|terminar|termines|haz|hacer|hagas|repit(?:e|as)|repetir|repeat|run|running|finish|finishing|completing|traverse)\b/
const circuito=/\b(circuito|course|parkour)\b/
const omision=/\b(?:saltar|saltes|saltos?|trepar|trepes|aterrizar|apoyar|apoyos?|manos|obstaculos?|valla|plataforma|jump(?:s|ing)?|climb(?:s|ing)?|vault(?:s|ing)?|land(?:ing)?|hands?|platform|obstacles?|hurdle)\b/
const invertir=/\b(?:atras|invers[oa]|al reves|retroced\w*|backwards?|in reverse|reverse)\b/
const sinGiro=/\b(?:sin|evita|no hagas|without|avoid|skip|no|do not do)\s+(?:(?:hacer|dar|una?|el|los|las|a|the|any|doing|front|ningun[oa]?)\s+){0,3}(?:giros?|piruetas?|mortales|mortal|volteretas?|flips?|spins?|twists?|somersaults?)\b/
const negCorta=s=>s.split(/\b(?:y|pero|con|and|but|with)\b|[,;.!?]/).at(-1)

export function ordenCircuito09(orden){
 if(typeof orden!=='string'||orden.length>500)return false
 const s=limpiar(orden)
 if(!circuito.test(s)||invertir.test(s))return false
 // Una cláusula negativa de ejecución o de los obstáculos invalida incluso
 // una orden contradictoria. «Sin brusquedad» y «sin giro» siguen disponibles.
 let afirmativa=false
 for(const frase of s.split(/[,;.!?]|\b(?:pero|but|and|y)\b/)){
  if(accion.test(frase)&&circuito.test(frase))afirmativa=true
  const i=frase.search(negacion)
  if(i<0)continue
  const resto=frase.slice(i).replace(sinGiro,'')
  if(accion.test(resto)||circuito.test(resto)||omision.test(resto))return false
 }
 return afirmativa
}

// El perfil usa el rig en reposo y las fracciones de masa del solucionador.
// No se usa la imagen, el nombre del archivo ni el identificador de actor.
export function perfil09(rig,solicitada,origen='opcion'){
 const b=rig?.bones,s=rig?.scale
 exigir(Number.isFinite(s)&&s>=.72&&s<=1.28,'Escala de bípedo no calibrada')
 function punto(n){
  const v=b?.[n]?.rest
  exigir(v&&[v.x,v.y,v.z].every(Number.isFinite),'Falta la posición de reposo de '+n)
  return [v.x,v.y,v.z]
 }
 const distancia=(a,b)=>{
  const p=punto(a),q=punto(b)
  const l=Math.hypot(...p.map((x,k)=>x-q[k]))
  exigir(l>1e-5,'Segmento degenerado '+a+' → '+b)
  return l
 }
 const lados=['Left','Right'].map(l=>{
  const medir=(a,b)=>distancia(l+a,l+b)
  const muslo=medir('UpLeg','Leg'),tibia=medir('Leg','Foot')
  const brazo=medir('Arm','ForeArm'),antebrazo=medir('ForeArm','Hand')
  return {lado:l,musloM:muslo,tibiaM:tibia,pieM:medir('Foot','ToeBase'),
   brazoM:brazo,antebrazoM:antebrazo,piernaM:muslo+tibia,alcanceBrazoM:brazo+antebrazo,
   alcanceTobilloM:[Math.abs(muslo-tibia),muslo+tibia]}
 })
 const piernaM=media(...lados.map(l=>l.piernaM)),hombrosM=distancia('LeftArm','RightArm')
 const pelvisM=distancia('LeftUpLeg','RightUpLeg'),troncoM=distancia('Hips','Neck')
 const equilibrio=Math.min(...lados.map(l=>Math.min(l.musloM,l.tibiaM)/Math.max(l.musloM,l.tibiaM)))
 // Convención artística. Escala cúbica y un ajuste moderado de anchura.
 const factorAnchura=limitar((.65*hombrosM/.5+.35*pelvisM/.26)/s,.78,1.35)
 const masaBaseKg=redondear(limitar(75*s**3*factorAnchura,20,250))
 const masaKg=solicitada===undefined?masaBaseKg:solicitada
 exigir(Number.isFinite(masaKg)&&masaKg>=20&&masaKg<=250,'La masa debe estar entre 20 y 250 kg')
 const centro=[0,0,0]
 const distribucion=segmentos.map(({a,b,masa,centro:u})=>{
  const x=punto(a),y=punto(b)
  for(let k=0;k<3;k++)centro[k]+=masa*(x[k]+u*(y[k]-x[k]))
  return {de:a,a:b,fraccion:masa,masaKg:masaKg*masa}
 })
 // Rangos de alcance de una cadena de dos eslabones, no límites articulares medidos.
 return {metodo:'proporciones-bipedo/1',escala:s,masaKg,masaBaseKg,origenMasa:solicitada===undefined?'estimada':origen,
  lados,piernaM,hombrosM,pelvisM,troncoM,factorAnchura,equilibrioSegmentos:equilibrio,
  centroReposoM:centro,distribucion,pesoN:9.81*masaKg,
  asimetriaPierna:Math.abs(lados[0].piernaM-lados[1].piernaM)/piernaM,
  limite:'Masa y reparto estimativos. El alcance mide geometría, sin medir fuerza, movilidad real o tolerancia al impacto.'}
}

const opcionesTexto={
 estilo:{
  potencia:/\b((?<!poca )potencia|potente|poderos[oa]|contundente|powerful|(?<!low )power|brute strength)\b/,
  precision:/\b(precision|precis[oa]|precise|controlled|controlad[oa])\b/,
  impulso:/\b((?<!poco )impulso|explosiv[oa]|explosive|momentum|impulse)\b/
 },
 ritmo:{
  pesado:/\b(pesad[oa]|lento|lenta|despacio|pausad[oa]|sensacion de peso|heavy|slow(?:ly)?|ponderous)\b/,
  regular:/\b(ritmo (?:regular|constante)|steady(?: pace)?|regular pace)\b/,
  agil:/\b(agil|rapid[oa]|deprisa|agile|fast|quick(?:ly)?)\b/
 },
 valla:{
  batida:/\b(batida|salto abierto|open jump|power vault)\b/,
  agrupado:/\b(agrupad[oa]|encogid[oa]|tuck(?:ed)? jump|tuck vault)\b/,
  tijera:/\b(tijera|scissor(?:s)?(?: jump)?)\b/
 },
 descenso:{
  fondo:/\b(salto de fondo|salto recto|salto simple|bajada directa|straight (?:drop|jump)|drop jump)\b/,
  pirueta:/\b(pirueta|giro vertical|vertical spin|pirouette|twist)\b/,
  mortal:/\b(mortal|voltereta|front ?flip|somersault)\b/
 },
 emocion:{
  desafio:/\b(desafio|desafiante|defian(?:t|ce)|challenging)\b/,
  ironia:/\b(ironia|ironic[oa]?|wry|sarcastic[oa]?)\b/,
  cansancio:/\b(cansancio|cansad[oa]|agotad[oa]|fatigad[oa]|tired|exhausted|fatigue)\b/
 }
}
const acentos=[
 ['zancada',.22,/\b((?:pasos?|zancadas?) cort[oa]s?|short (?:steps?|strides?))\b/],
 ['zancada',.8,/\b((?:pasos?|zancadas?) (?:larg[oa]s?|ampli[oa]s?)|long (?:steps?|strides?))\b/],
 ['talon',.24,/\b(talon(?:es)? baj[oa]s?|baja (?:los |el )?talon(?:es)?|low heels?)\b/],
 ['talon',.8,/\b(talon(?:es)? alt[oa]s?|(?:eleva|sube|levanta) (?:los |el )?talon(?:es)?|high heels?|(?:lift|raise) (?:the |your )?heels?)\b/],
 ['amortiguacion',.86,/\b(amortigua\w*|absorb\w*|flexiona\w* (?:las )?rodillas|suave(?:mente)?|suavidad|soft(?:ly)?|cushion\w*|bend (?:your |the )?knees|gently)\b/],
 ['amortiguacion',.32,/\b(cae firme|aterrizaje firme|firm landing|land firmly)\b/],
 ['potencia',.8,/\b(mucha fuerza|mucha potencia|gran impulso|strong push|powerful (?:push|takeoff)|explosiv[oa]|explosive)\b/],
 ['potencia',.26,/\b(poca fuerza|poca potencia|poco impulso|gentle push|weak push|low power)\b/],
 ['altura',.19,/\b(salta bajo|salto(?:s)? bajo(?:s)?|poca altura|jump low|low jumps?|low arc)\b/],
 ['altura',.81,/\b(salta alto|salto(?:s)? alto(?:s)?|gran altura|jump high|high jumps?|high arc)\b/],
 ['inclinacion',.2,/\b(erguid[oa]|verticaliza|torso recto|upright|straight torso)\b/],
 ['inclinacion',.8,/\b(inclina\w* (?:el |la )?(?:torso|tronco|cuerpo|hacia delante)|hacia adelante|lean(?:ing)? forward|forward lean)\b/]
]
function afirmacion(s,regex){
 for(const m of s.matchAll(new RegExp(regex.source,'g'))){
  if(!negacion.test(negCorta(s.slice(0,m.index))))return true
 }
 return false
}
function interpretarMasa(s){
 const valores=[]
 for(const m of s.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(kg|kilogramos?|kilograms?|kilos?|libras?|pounds?|lbs?)\b/g)){
  const antes=s.slice(0,m.index)
  exigir(!/[.\d+-]$/.test(antes),'Masa ambigua')
  if(negacion.test(negCorta(antes)))continue
  const lb=/^(?:lb|libra|pound)/.test(m[2])
  valores.push(redondear(Number(m[1])*(lb ? .45359237 : 1)))
 }
 exigir(new Set(valores).size<=1,'Indica una sola masa para el personaje')
 return valores[0]
}
const nombres=['zancada','talon','amortiguacion','potencia','altura','inclinacion']
const bases={
 potencia:[.5,.4,.62,.68,.38,.63],
 precision:[.46,.51,.6,.48,.48,.46],
 impulso:[.56,.64,.47,.63,.61,.54]
}
const emociones={potencia:'desafio',precision:'ironia',impulso:'cansancio'}

export function dirigir09(orden,estilo,rig,opciones={}){
 exigir(ordenCircuito09(orden),'Se requiere una orden afirmativa de completar el circuito')
 const s=limpiar(orden),avisos=[],seleccion={}
 for(const [k,reglas] of Object.entries(opcionesTexto)){
  const pedida=k==='estilo'?estilo??opciones.estilo:opciones[k]
  const explicita=pedida!==undefined&&pedida!=='auto'
  if(explicita)exigir(Object.hasOwn(reglas,pedida),'Valor desconocido de '+k)
  let ids=Object.keys(reglas).filter(id=>afirmacion(s,reglas[id]))
  if(k==='descenso'&&!ids.length&&sinGiro.test(s))ids=['fondo']
  if(ids.length>1&&!explicita)throw Error('Dirección · Peticiones contradictorias de '+k)
  if(explicita&&ids.some(id=>id!==pedida))avisos.push('Se aplica la opción explícita de '+k)
  seleccion[k]=explicita?pedida:ids[0]
 }
 seleccion.estilo??='precision'
 seleccion.emocion??=emociones[seleccion.estilo]
 for(const k of ['ritmo','valla','descenso'])seleccion[k]??='auto'
 const indicada=interpretarMasa(s)
 if(opciones.masaKg!==undefined&&indicada!==undefined&&opciones.masaKg!==indicada)avisos.push('Se aplica la masa explícita en kg')
 const perfil=perfil09(rig,opciones.masaKg===undefined?indicada:opciones.masaKg,opciones.masaKg!==undefined?'opcion':'texto')
 const relativo=limitar(perfil.masaKg/(75*perfil.escala**3)-1,-.6,.8)
 const piernas=limitar(perfil.piernaM/perfil.escala-.89,-.15,.15)
 const ajustes=[.42*piernas,-.1*relativo,.14*relativo,-.07*relativo,-.14*relativo,.065*relativo]
 const controles={},origen={}
 nombres.forEach((k,i)=>{
  controles[k]=redondear(limitar(bases[seleccion.estilo][i]+ajustes[i],0,1))
  origen[k]='perfil'
 })
 const pedidos=opciones.controles===undefined?{}:opciones.controles
 exigir(pedidos&&typeof pedidos==='object'&&!Array.isArray(pedidos),'Controles inválidos')
 const ordenes=acentos.filter(([,,r])=>afirmacion(s,r))
 if(/\b(sin brusquedad|sin golpes secos|sin rebotes?|without (?:a )?(?:jolt|bounce)|no bouncing)\b/.test(s))ordenes.push(['amortiguacion',.86])
 for(const [k,v] of ordenes){
  if(origen[k]==='texto'&&v!==controles[k]&&!Object.hasOwn(pedidos,k))throw Error('Dirección · Peticiones contradictorias de '+k)
  controles[k]=v
  origen[k]='texto'
 }
 for(const [k,v] of Object.entries(pedidos)){
  exigir(nombres.includes(k)&&Number.isFinite(v)&&v>=0&&v<=1,'Control no válido o fuera de [0,1] · '+k)
  if(origen[k]==='texto'&&v!==controles[k])avisos.push('Se aplica el control explícito de '+k)
  controles[k]=v
  origen[k]='opcion'
 }
 return {...seleccion,masaKg:perfil.masaKg,perfil,controles,origen,avisos}
}
