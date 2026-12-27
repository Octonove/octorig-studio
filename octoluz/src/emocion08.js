// SPDX-License-Identifier: MIT
// Dirección explícita. El audio controla intensidad y ritmo, no clasifica emociones.
import {abrirGLB,verificar} from './face-glb.js'
import {voiceEnvelope,suave} from './face-voice.js'
import {partitura} from './estilo07.js'

export const emociones=Object.freeze(['desafio','ironia','cansancio'])
const limites=x=>Math.min(1,Math.max(0,x))
const impulso=(x,c,a,b)=>suave(c-a,c,x)*suave(c+b,c,x)
const filtrar=(v,i)=>((v[i-2]||0)+4*(v[i-1]||0)+6*(v[i]||0)+4*(v[i+1]||0)+(v[i+2]||0))/16

// Curva suave de exhalación al hablar e inhalación durante las pausas.
// Las cumbres de energía próximas a los visemas guían los acentos corporales.
export function dirigirEmocion(planes,plan,marcas,audio,direccion){
 const {fps,habla,fin}=plan
 const emocion=plan.emocion??({potencia:'desafio',precision:'ironia',impulso:'cansancio'}[plan.estilo]??'ironia')
 const e=emociones.indexOf(emocion)
 verificar(e>=0,'Emoción desconocida')
 verificar(fps===24&&habla>=12&&fin>habla&&planes.length===plan.frames+1&&fin<planes.length,'Reloj incompatible con la emoción')
 const {a,b,acentos}=direccion?.voz??partitura(plan,marcas)
 const energia=audio?voiceEnvelope(audio,fps):[]
 verificar(!audio||Math.abs(energia.length-(fin-habla))<=2,'Longitud de audio incompatible con la réplica')
 const respiracion=[.72,.55,1][e]
 const picos=acentos.map(f=>{
  let pico=f,mejor=0
  for(let t=Math.ceil(Math.max(a,f-4));t<=Math.min(b,f+4);t++){
   const peso=filtrar(energia,t-habla)*Math.exp(-((t-f)**2)/22)
   if(peso>mejor){mejor=peso;pico=t}
  }
  return pico
 })
 const inicio=habla-11,serie=[]
 let aire=.42
 for(let f=inicio;f<planes.length;f++){
  const m=planes[f],k=f-habla
  const entrada=suave(inicio-1,a-2,f)
  const volumen=filtrar(energia,k)
  const nivel=energia.length?volumen:suave(a-2,a+3,f)*suave(b+2,b-3,f)*.48
  const primer=impulso(f,picos[0]-.7,6,9),finGesto=impulso(f,picos[1],7,10)
  const parte=suave(a-7,a+2,f)*suave(b+13,b+2,f)
  // Costillas y hombros se elevan antes de hablar. En la frase, dos
  // constantes de tiempo evitan llevar las oscilaciones del habla al tórax.
  const objetivo=f<a?.91:f>b?.62+.30*Math.sin((f-b)*.19):.77-.70*nivel
  aire+=(objetivo-aire)*(objetivo>aire?.105:.16)
  const torax=(aire-.51)*respiracion*entrada
  const acento=primer*.41+finGesto*.59
  const mirada=impulso(f,a-4,6,7),aparta=impulso(f,picos[1]-7,4,8)
  const horizontal=entrada*([-.34,.68,-.59][e]*mirada+[.23,-.33,.46][e]*aparta-.11*finGesto)
  const vertical=entrada*([.20,.32,-.35][e]*primer+[.04,-.16,-.57][e]*aparta+.10*finGesto)
  const ceja=limites(.10+[.28,.57,.44][e]*primer+[.18,.49,.13][e]*finGesto+.27*nivel)
  const duda=limites([.08,.42,.29][e]*primer+[.07,.32,.18][e]*finGesto)
  // La mirada anticipa al giro de cabeza dos fotogramas. No se toca la raíz.
  const antes=serie.at(-2)??{horizontal:0,vertical:0}
  m.look[0]+=entrada*([1.5,-1.4,2.1][e]*parte+2.35*acento-3.1*antes.vertical+.8*nivel)
  m.look[1]+=entrada*(5.3*antes.horizontal+[1.4,-1.9,1.3][e]*primer)
  m.look[2]+=entrada*[-1.2,2.1,-1.55][e]*(primer-finGesto)
  m.torso[0]+=entrada*([1.4,-.78,2.8][e]*parte+[1.8,1.4,-.75][e]*acento)-torax*3.1
  m.torso[1]+=entrada*[1.65,-2.1,1.26][e]*(primer-.7*finGesto)
  for(const [j,h] of m.hands.entries()){
   if(h.pesoApoyo)continue
   const signo=j?-1:1,gesto=entrada*(.36*nivel+.64*(j?primer:finGesto))
   h.lift+=torax*6.8+gesto*[2.4,1.45,3.8][e]
   h.forward+=gesto*[2.1,1.6,.6][e]
   h.target[0]+=signo*gesto*[.036,-.018,.044][e]
   h.target[1]+=gesto*[.051,.045,.055][e]+torax*.022
   h.target[2]+=gesto*[.042,.031,-.017][e]
   h.curl=limites(h.curl+gesto*[.11,-.08,-.09][e])
  }
  serie.push({entrada,nivel,aire,horizontal,vertical,ceja,duda})
 }
 return {metodo:'intencion-voz/1',emocion,inicio,fuente:audio?'WAV y marcas':'solo marcas',
  acentos,picos,serie,limite:'El perfil se elige al dirigir. Energía de voz normalizada y respiración procedural.'}
}

// No todos los perfiles que anuncian mirada contienen desplazamientos.
// No inventar movilidad ni contar como gesto un canal de ceros.
export function expresar(bytes,r,plan){
 const {serie,inicio}=r.emocion
 const io=abrirGLB(bytes),{doc}=io
 const clip=doc.animations?.find(c=>c.name==='parkour')
 const canal=clip?.channels.find(c=>c.target.path==='weights'&&doc.nodes[c.target.node].mesh===0)
 verificar(canal&&inicio+serie.length===plan.frames+1,'No coincide la duración de la capa expresiva')
 const s=clip.samplers[canal.sampler]
 const t=io.leer(s.input,'SCALAR'),valores=io.leer(s.output,'SCALAR'),v=valores.slice()
 const m=doc.meshes[0],nombres=m.extras.targetNames,n=nombres.length
 verificar(t.length===plan.frames+1&&t.every((q,i)=>Math.abs(q*plan.fps-i)<.0001)&&v.length===n*t.length,'Reloj de expresión incoherente')
 const parpadeos=nombres.flatMap((k,j)=>/^Parpadeo\d*$/.test(k)?[j]:[])
 const canales={},sinMovimiento=[]
 for(const [i,nombre] of nombres.entries()){
  if(!['Ceja','Duda','MiradaI','MiradaD','AtencionI','AtencionD','AtencionBaja','AtencionAlta','Respiracion'].includes(nombre))continue
  const formas=m.primitives.map(p=>doc.accessors[p.targets[i].POSITION])
  if(!formas.some(a=>[...a.min??[],...a.max??[]].some(x=>Math.abs(x)>1e-8))){
   sinMovimiento.push(nombre);continue
  }
  // La izquierda del personaje y la del observador tienen signo opuesto.
  // Medir la dirección del desplazamiento incluso en ojos de otra primitiva.
  const extremo=formas.flatMap(a=>[a.min?.[0]??0,a.max?.[0]??0])
   .reduce((a,b)=>Math.abs(a)>Math.abs(b)?a:b,0)
  const signo=Math.sign(extremo)
  let diferencias=0,maximo=0,minimo=1
  for(const [k,q] of serie.entries()){
   const base=(inicio+k)*n
   const cerrado=Math.max(0,...parpadeos.map(j=>v[base+j]))
   const mirada=1-cerrado
   const meta={
    Ceja:q.ceja*(1-.65*cerrado),Duda:q.duda*mirada,Respiracion:q.aire,
    AtencionAlta:q.vertical*mirada,AtencionBaja:-q.vertical*mirada,
    AtencionI:signo*q.horizontal*mirada,AtencionD:signo*q.horizontal*mirada,
    MiradaI:signo*q.horizontal*mirada,MiradaD:signo*q.horizontal*mirada
   }[nombre]
   const j=base+i
   v[j]+=q.entrada*(limites(meta)-v[j])
   if(Math.abs(valores[j]-v[j])>1e-6)diferencias++
   maximo=Math.max(maximo,v[j]);minimo=Math.min(minimo,v[j])
  }
  canales[nombre]={minimo,maximo,diferencias,signoX:signo}
 }
 const protegidos=nombres.filter(n=>!Object.hasOwn(canales,n))
 verificar(v.every((x,j)=>Number.isFinite(x)&&(Object.hasOwn(canales,nombres[j%n])||x===valores[j])),'Cambio de un control protegido')
 const salida=io.atributo(v,'SCALAR')
 if(clip.channels.filter(c=>c.sampler===canal.sampler).length===1)s.output=salida
 else canal.sampler=clip.samplers.push({...s,output:salida})-1
 const ojos=Object.keys(canales).some(k=>k.startsWith('Mirada')||k.startsWith('Atencion'))
 return {bytes:io.cerrar(),informe:{canales,protegidos,sinMovimiento,mirada:ojos?'ocular y cabeza':'solo cabeza',inicio,claves:serie.length}}
}
