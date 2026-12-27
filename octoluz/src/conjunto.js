// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {z} from 'zod'
import {huella} from './personaje.js'
import {interpretar} from './capas.js'
import {resolverContactos,aplicarIdentidad} from './contacto-3d.js'
import {revisarArcadas} from './arcadas03.js'
import {revisarHuecos} from './huecos.js'
import {invitado} from './invitados.js'
import {verificar} from './face-glb.js'
import {assetPath,assets,putAsset,montar,read} from './files.js'
import {sala} from './sala.js'
import {taberna} from './taberna.js'
import {planificar} from './posada.js'
export function mezclar(voces,frames,pasos){
 const n=frames*1000
 const seco=Buffer.alloc(44+2*n)
 seco.write('RIFF');seco.writeUInt32LE(seco.length-8,4);seco.write('WAVEfmt ',8);seco.writeUInt32LE(16,16)
 seco.writeUInt16LE(1,20);seco.writeUInt16LE(1,22);seco.writeUInt32LE(24000,24);seco.writeUInt32LE(48000,28)
 seco.writeUInt16LE(2,32);seco.writeUInt16LE(16,34);seco.write('data',36);seco.writeUInt32LE(2*n,40)
 let fin=0
 const tramos=[]
 for(const {audio,habla} of voces){
  verificar(Number.isSafeInteger(habla)&&habla>=0&&audio.length>=44&&audio.toString('ascii',0,4)==='RIFF'&&audio.readUInt32LE(4)===audio.length-8&&audio.toString('ascii',8,12)==='WAVE','Contenedor de voz inválido')
  let pcm,formato
  for(let i=12;i+8<=audio.length;){
   const tipo=audio.toString('ascii',i,i+4),z=audio.readUInt32LE(i+4);i+=8
   verificar(i+z<=audio.length,'WAV truncado')
   if(tipo==='fmt ')formato=z>=16&&audio.readUInt16LE(i)===1&&audio.readUInt16LE(i+2)===1&&audio.readUInt32LE(i+4)===24000&&audio.readUInt16LE(i+14)===16
   if(tipo==='data')pcm=audio.subarray(i,i+z)
   i+=z+z%2
  }
  verificar(pcm&&formato&&pcm.length%2===0&&habla*1000>=fin&&habla*1000+pcm.length/2<=n,'Las voces deben ser PCM16 a 24 kHz, sin solapes')
  let max=0,energia=0
  for(let i=0;i<pcm.length;i+=2){
   const x=pcm.readInt16LE(i);max=Math.max(max,Math.abs(x));energia+=x*x
  }
  verificar(max>128,'Toma en silencio')
  const ganancia=Math.min(25900/max,3200/Math.sqrt(energia*2/pcm.length))
  for(let i=0;i<pcm.length;i+=2)seco.writeInt16LE(Math.round(pcm.readInt16LE(i)*ganancia),44+2000*habla+i)
  fin=habla*1000+pcm.length/2
  tramos.push({habla,fin:fin/1000,ganancia,sha256:huella(audio)})
 }
 return {bytes:sala(seco,{fps:24,frames,habla:0,apoyos:pasos},frames/24),tramos}
}
export function conjunto(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas,revision}){
 const voz=z.object({voice:pista,marcas})
 const total=z.number().int().min(120).max(720)
 const origen=a=>{
  const b=fs.readFileSync(assetPath(a.file))
  verificar(huella(b)===a.sha256,'La identidad no coincide')
  return b
 }
 tool('octorig_dialogo','Resuelve el encuentro con uno a cuatro doblajes. Calcula un solo ajuste bucal para todos y una identidad corregida.',{
  file:nombre,sha256:hash,tomas:z.array(voz).min(1).max(4),frames:total
 },a=>launch(async progress=>{
  const b=origen(a)
  const tomas=a.tomas.map(({voice,marcas},i)=>{
   progress(i,2*a.tomas.length,'Movimiento y expresión')
   return interpretar(b,wav(voice),marcas,a.frames)
  })
  const resultados=resolverContactos(tomas.map(t=>t.bytes),'taberna')
  const base=activo(aplicarIdentidad(b,resultados[0].informe),'identidad')
  const actores=resultados.map(({bytes,informe},i)=>{
   progress(a.tomas.length+i,2*a.tomas.length,'Tejidos y control final')
   const r=tomas[i].informe
   r.contacto=informe;r.identidad=base.sha256
   const actor=tejido(bytes,r)
   const {fps,frames,habla,fin}=r
   return {...actor,clip:'taberna',reloj:{fps,frames,habla,fin},apoyos:r.apoyos,estado:informe.estado,informe:guardar(r,'orco')}
  })
  return {base,actores}
 }))
 tool('octorig_invitado','Análisis de una malla estática sin perfil. Propone y verifica un rig bípedo o cuadrúpedo, actuación con voz y ajuste anatómico.',{
  file:nombre,sha256:hash,voice:pista,marcas,texto:z.string().min(1).max(800),frames:total,
  entrada:z.number().int().min(0),habla:z.number().int().min(48),animo:z.enum(['atento','alegre','sereno']).default('atento')
 },a=>launch(async progress=>{
  const {bytes,report,marca,foco,clip,tiempo}=await invitado(origen(a),{...a,wav:wav(a.voice),cues:a.marcas},progress)
  if(!report.cara||!foco||!marca||report.falloCorporal)return {estado:'rechazo',informe:guardar(report,'rechazo')}
  const contacto=revisarArcadas(bytes,clip)
  if(report.rig.anatomia?.volumen?.fuera?.length){
   try{report.alojamiento=revisarHuecos(bytes,report.rig)}
   catch(error){report.alojamiento={omitido:error.message}}
  }
  const actor=activo(bytes,'invitado')
  const avisos=[...report.control?.causas||[]]
  if(report.alojamiento?.recuento?.exterior)avisos.push('Articulaciones con salida al exterior')
  if(report.alojamiento?.omitido)avisos.push('Comprobación de huecos incompleta')
  if(contacto.estado!=='sin_cruces_muestreados')avisos.push(contacto.estado)
  if(!report.cara.anatomy?.eyes?.length||!report.cara.anatomy?.mouths?.length)avisos.push('Anatomía insuficiente')
  return {...actor,clip,marca,foco,tiempo,perfil:report.perfil,estado:avisos.length?'revisar':'candidato',avisos,informe:guardar({...report,contacto,fuente:a.sha256,final:actor.sha256},'invitado')}
 }))
 const punto=z.tuple([z.number(),z.number(),z.number()])
 const papel=z.object({file:nombre,voice:pista,habla:z.number().int().nonnegative(),marca:punto,foco:punto,perfil:z.enum(['bipedo','cuadrupedo'])})
 tool('octorig_posada','Dispone al orco y sus dos interlocutores en una escena editable. Programa contraplanos a partir de los focos de las caras y mezcla las réplicas.',{
  revision,frames:total,orco:z.object({file:nombre,voice:pista,habla:z.number().int().nonnegative()}),invitados:z.array(papel).length(2),
  pasos:z.array(z.object({lado:z.enum(['Left','Right']),nivel:z.number().min(0).max(1).optional(),inicio:z.number().int().nonnegative().max(720)})).max(32)
 },a=>launch(async()=>{
  if(a.revision!==read().revision)throw Error('Revisión obsoleta')
  const {bytes,tramos}=mezclar([a.orco,...a.invitados].map(t=>({audio:wav(t.voice),habla:t.habla})),a.frames,a.pasos)
  const voice='taberna-'+huella(bytes).slice(0,20)+'.wav',destino=path.join(assets,voice)
  if(!fs.existsSync(destino))fs.writeFileSync(destino,bytes,{flag:'wx'})
  else verificar(wav(voice).equals(bytes),'Conflicto de mezcla')
  const decorado=putAsset(taberna(true),'posada')
  const scene=planificar(a.orco,a.invitados,decorado.file,voice,a.frames)
  const rev=montar(a.revision,scene)
  return {revision:rev.revision,voice,decorado:decorado.file,tramos,escena:guardar(scene,'posada')}
 }))
}
