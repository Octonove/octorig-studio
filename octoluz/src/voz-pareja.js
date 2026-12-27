// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {z} from 'zod'
import {assets,voicePath} from './files.js'
import {cotejarVoces} from './timbre.js'
import {validarFrase} from './asistente.js'
import {escuchar} from './tomas-voz.js'
import {nivelar} from './doblaje.js'
import {alinear} from './articulacion-local.js'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const hex=z.string().regex(/^[0-9a-f]{64}$/)
const toma=z.object({archivo:z.string(),hash:hex,referencia:hex,primera:z.number().int().positive(),ultima:z.number().int().positive(),lectura:z.string().max(400),diccion:z.enum(['clara','dudosa','defectuosa'])})
const idioma=z.object({texto:z.string().min(1).max(400),opciones:z.array(toma).min(1).max(5)})
export const pareja={es:idioma,en:idioma,referencia:hex,escucha:z.enum(['compatible','distinta','pendiente'])}
export function evaluarPareja(a,b,referencia,escucha){
 const registro=cotejarVoces(a.firma,b.firma),causas=[]
 if(a.referencia!==referencia||b.referencia!==referencia)causas.push('Cambia la referencia vocal')
 if(a.wav===b.wav)causas.push('La locución se repite entre idiomas')
 if(registro.estado!=='registro próximo')causas.push('Revisar el registro')
 if(escucha!=='compatible')causas.push('El cliente no confirma el timbre')
 return {registro,causas,estado:causas.length?'revisar':'compatible'}
}
export function elegirPareja(args,ruta=voicePath){
 const o=z.object(pareja).parse(args),descartes=[],cache=new Map()
 const generar=lang=>o[lang].opciones.flatMap((t,i)=>{
  try{
   if(t.referencia!==o.referencia)throw Error('Otra referencia')
   if(t.diccion!=='clara'||validarFrase(o[lang].texto,t.lectura).errores.length)throw Error('Revisar la dicción o el texto')
   if(!cache.has(t.archivo))cache.set(t.archivo,escuchar(ruta(t.archivo)))
   const {pcm,grupos,hash}=cache.get(t.archivo)
   if(hash!==t.hash)throw Error('El audio ha cambiado')
   if(t.primera>t.ultima||!grupos[t.ultima-1])throw Error('Frase fuera del audio')
   const inicio=grupos[t.primera-1].inicio,fin=grupos[t.ultima-1].fin
   const {wav,detalle}=nivelar(pcm.subarray(480*inicio,480*fin))
   const {mouthCues,costePorVentana}=alinear(wav.subarray(44),o[lang].texto,lang)
   const ficha={i,hash,inicio,fin,referencia:t.referencia,wav:sha(wav),firma:detalle.firma,costePorVentana}
   return [{ficha,wav,cues:{duration:detalle.duracion,mouthCues}}]
  }catch(e){descartes.push({lang,i,motivo:e.message});return []}
 })
 const es=generar('es'),en=generar('en')
 let elegida=null
 for(const a of es)for(const b of en){
   const control=evaluarPareja(a.ficha,b.ficha,o.referencia,o.escucha)
   const coste=a.ficha.costePorVentana+b.ficha.costePorVentana+.07*(control.registro.diferenciaSemitonos??24)+(control.causas.length?50:0)
   if(!elegida||coste<elegida.coste)elegida={es:a,en:b,control,coste}
 }
 if(!elegida)return {informe:{estado:'sin pareja',descartes}}
 const {control,es:a,en:b}=elegida
 return {informe:{...control,descartes,es:a.ficha,en:b.ficha,alcance:'La referencia es declarada por el cliente. No se identifica a una persona.'},es:a,en:b}
}
export function instalarPareja(tool){
 tool('octoluz_par_bilingue','Comprueba una misma referencia de personaje y sus dos lecturas independientes. Huellas de audio de octoluz_segmentar_voz. primera y ultima cuentan grupos desde 1. No aprueba automáticamente por parecido de tono.',pareja,o=>{
   const datos=elegirPareja(o)
   if(datos.informe.estado!=='compatible')return datos.informe
   const salida={}
   for(const k of ['es','en']){
     const voice=randomUUID()+'.wav'
     fs.writeFileSync(path.join(assets,voice),datos[k].wav,{flag:'wx'})
     salida[k]={voice,cues:datos[k].cues}
   }
   return {informe:datos.informe,salida}
 })
}
