// SPDX-License-Identifier: MIT
// Una entrada de pie, una réplica y una espera. Sin indicaciones anatómicas por personaje.
import {adaptar} from './adaptacion.js'
import {abrirGLB,verificar} from './face-glb.js'
import {voiceEnvelope,actuacion} from './face-voice.js'
import {pulsos,auditarHabla} from './sincronia.js'
import {rostro34,describir34} from './remodelado34.js'
import {soporte34} from './soporte34.js'
import {naturalizar} from './interpretacion33.js'
import {coral,foco as centro,local} from './reparto.js'
import {medirActuacion} from './motion.js'
import {medirCuadrupedo} from './quad.js'

// Conservar el reloj nativo de 24 fps. La pista de formas incluye una clave terminal.
function comprobar(bytes,frames,cues){
 const {doc,leer}=abrirGLB(bytes),clip=doc.animations[0],nombres=doc.meshes[0].extras?.targetNames??[]
 const c=clip.channels.find(x=>x.target.path==='weights'),s=c&&clip.samplers[c.sampler]
 verificar(clip.name==='actuacion'&&clip.channels.every(({sampler})=>doc.accessors[clip.samplers[sampler].input].count===frames+1),'Duraciones de actuación distintas')
 if(!s)return null
 const valores=leer(s.output,'SCALAR'),n=nombres.length
 const indices=re=>nombres.flatMap((k,i)=>re.test(k)?[i]:[])
 const labios=indices(/^Apertura/),ojos=indices(/^Parpadeo/)
 verificar(n>0&&valores.length===n*(frames+1)&&valores.every(Number.isFinite),'Curva de actuación no válida')
 const maximo=(f,lista)=>Math.max(0,...lista.map(i=>valores[f*n+i]))
 const curva=Array.from({length:frames+1},(_,f)=>[maximo(f,labios),maximo(f,ojos)])
 const pico=k=>curva.reduce((a,x,i)=>x[k]>curva[a][k]?i:a,0)
 const frameCierre=pico(1),frameBoca=pico(0)
 return {canales:nombres,frameCierre,frameBoca,apertura:curva[frameBoca][0],picoCierre:curva[frameCierre][1],
  curva,sincronia:auditarHabla(curva,cues,24)}
}

function apoyosEnPlano(apoyos,indices){
 const lista=[]
 for(const a of apoyos){
  const inicio=indices.findIndex(k=>k>=a.inicio&&k<a.fin)
  if(inicio<0)continue
  const fin=indices.findLastIndex(k=>k>=a.inicio&&k<a.fin)+1
  lista.push({...a,inicio,fin})
 }
 return lista
}

// Retirar metadatos de contenedor (p. ej. LIST). Las muestras no se remuestrean.
function canonico(wav){
 verificar(wav.length>=44&&wav.toString('ascii',0,4)==='RIFF'&&wav.toString('ascii',8,12)==='WAVE'&&
  wav.readUInt32LE(4)===wav.length-8&&wav.toString('ascii',12,16)==='fmt '&&wav.readUInt32LE(16)===16&&
  wav.readUInt16LE(20)===1&&wav.readUInt16LE(22)===1&&wav.readUInt32LE(24)===24000&&wav.readUInt16LE(34)===16,
  'Se requiere WAV mono PCM16 a 24 kHz')
 for(let i=36;i+8<=wav.length;){
  const n=wav.readUInt32LE(i+4)
  verificar(i+8+n<=wav.length,'Bloque WAV truncado')
  if(wav.toString('ascii',i,i+4)==='data'){
   verificar(n>0&&n%2===0&&n<=26*48000,'Longitud de audio inválida')
   const salida=Buffer.concat([wav.subarray(0,36),wav.subarray(i,i+8+n)])
   salida.writeUInt32LE(salida.length-8,4)
   return salida
  }
  i+=8+n+n%2
 }
 throw Error('WAV sin muestras')
}

export async function invitado(buffer,{wav,cues,texto='',animo,giro=0,accion='caminar',habla=48,entrada=0,frames,rondas=1}={},avisar=()=>{}){
 const fps=24,clip='actuacion',duration=cues?.duration??cues?.metadata?.duration
 verificar(Buffer.isBuffer(wav)&&Buffer.isBuffer(buffer)&&Number.isFinite(duration)&&duration>0,'Faltan GLB, WAV o duración de Rhubarb')
 wav=canonico(wav)
 const voz={duration,mouthCues:cues.mouthCues}
 const fin=habla+Math.ceil(fps*duration)
 frames??=fin+24
 verificar(Number.isInteger(habla)&&habla>=48&&Number.isInteger(entrada)&&entrada>=0&&entrada<=habla-48&&
   Number.isInteger(frames)&&frames>fin&&frames<=720&&
   (wav.length-44)<=2000*(frames-habla),'Reloj incompatible con la entrada y el diálogo')
 const doc=abrirGLB(buffer).doc
 verificar(!doc.skins?.length&&!doc.animations?.length&&!doc.meshes?.some(m=>m.primitives.some(p=>p.targets?.length)),'El invitado debe ser un GLB estático')
 verificar(Math.abs(duration-(wav.length-44)/48000)<=1/fps,'La duración no coincide con las muestras')
 actuacion(voz,fps)
 const pista=Buffer.alloc(44+frames*2000)
 wav.copy(pista,0,0,44)
 wav.copy(pista,44+habla*2000,44)
 pista.writeUInt32LE(pista.length-8,4)
 pista.writeUInt32LE(pista.length-44,40)
 const marcas={duration:frames/fps,pulso:pulsos(pista),energy:voiceEnvelope(pista,fps),
  mouthCues:voz.mouthCues.map(c=>({start:c.start+habla/fps,end:c.end+habla/fps,value:c.value}))}
 // Incorporar la espera al cálculo de los apoyos. Congelar la penúltima
 // muestra de marcha puede dejar al personaje de pie sobre una sola pierna.
 const inicio=entrada+48
 const n=frames-inicio
 verificar(n<=624,'La espera y la réplica no pueden exceder 26 segundos tras la marcha')
 const interno=Buffer.concat([pista.subarray(0,44),pista.subarray(44+inicio*2000)])
 interno.writeUInt32LE(interno.length-8,4)
 interno.writeUInt32LE(interno.length-44,40)
 const margen=(habla-inicio)/fps
 const tramos=voz.mouthCues.map(c=>({start:c.start+margen,end:c.end+margen,value:c.value}))
 if(tramos[0].start>0)tramos.unshift({value:'X',start:0,end:tramos[0].start})
 if(tramos.at(-1).end<n/fps)tramos.push({value:'X',start:tramos.at(-1).end,end:n/fps})
 const toma=await adaptar(buffer,interno,{duration:n/fps,mouthCues:tramos},{accion,animo,giro,texto,rondas},avisar)
 const r=toma.report,tiempo={fps,frames,inicioVoz:habla,finVoz:fin,habla,fin,entrada}
 const turno={id:1,x:0,entrada,habla:inicio,fin:frames,salida:frames+24}
 const replica={...turno,habla,fin}
 const plan={turnos:[turno,replica],frames,fps}
 const copia={...toma,bytes:rostro34(toma.bytes,r,true,true)}
 const ensamblado=coral(copia,plan,0,marcas.energy)
 // La actuación coral reserva la segunda ventana para el fin de la mirada lejana.
 // En un solo turno esa ventana coincide con el arranque de la propia frase.
 const ajustado=naturalizar(ensamblado,r,replica,plan,0)
 const io=abrirGLB(ajustado)
 // Los gestos faciales no deben sustituir las posturas de brazo que ya
 // separó el solver corporal de la ropa y los muslos en su propia prueba.
 if(r.perfil==='bipedo'){
  const original=abrirGLB(ensamblado),clipBase=original.doc.animations[0]
  for(const {target,sampler} of clipBase.channels){
   if(target.path!=='rotation'||!/^(Left|Right)(Fore)?Arm$/.test(io.doc.nodes[target.node].name))continue
   const id=clipBase.samplers[sampler].output
   io.leer(id,'VEC4').set(original.leer(id,'VEC4'))
  }
 }
 io.doc.animations[0].name=clip
 const bytes=soporte34(io.cerrar(),r)
 const remodelado=describir34(bytes)
 const final=comprobar(bytes,frames,marcas)
 const indices=Array.from({length:frames+1},(_,i)=>local(turno,i))
 const movimiento={...r.movimiento,frames:frames+1,inicioVoz:habla,finVoz:fin,
  raiz:indices.map(k=>r.movimiento.raiz[k]),apoyos:apoyosEnPlano(r.movimiento.apoyos,indices)}
 const medir=r.perfil==='cuadrupedo'?medirCuadrupedo:medirActuacion
 const medicion=await medir(bytes,movimiento)
 const causas=new Set(r.control?.causas??[])
 if(medicion.fisica?.viable===false)causas.add('Presión, fricción o límites tras el montaje')
 if(medicion.envolventes?.propio?.frames)causas.add('Choque de envolventes tras el montaje')
 if(final?.sincronia?.fallos)causas.add('Fallo de sincronía tras el montaje')
 const control={...r.control,causas:[...causas],estado:causas.size?'revisar':'candidato'}
 const report={...r,tiempo,clip,remodelado,control,movimiento:{...movimiento,medicion,fisica:medicion.fisica},medicion,
  origen:{tiempo:r.tiempo,control:r.control,observacion:'Control, adaptación y física de la toma nativa antes del montaje.'},
  cara:r.cara&&final?{...r.cara,...final,bytes:bytes.length}:null}
 const foco=centro({bytes,report})
 const apoyos=movimiento.apoyos.filter(a=>a.inicio<=habla&&a.fin>habla)
 const marca=apoyos.length?[0,1,2].map(k=>k===1?0:apoyos.reduce((s,a)=>s+a.ancla[k],0)/apoyos.length):null
 return {bytes,report,wav:pista,cues:marcas,foco,marca,clip,tiempo,remodelado}
}
