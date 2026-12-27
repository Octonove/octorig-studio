// SPDX-License-Identifier: MIT
import {spawnSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {z} from 'zod'
import {assets,voicePath} from './files.js'
import {validarFrase} from './asistente.js'
import {nivelar} from './doblaje.js'
import {alinear} from './articulacion-local.js'

const huella=x=>createHash('sha256').update(x).digest('hex')
export function separarFrases(pcm){
 const muestras=Math.floor(pcm.length/480)
 if(muestras<12||muestras>2600)throw Error('Grabación fuera del intervalo')
 const rms=Array.from({length:muestras},(_,i)=>{
  let e=0
  for(let k=0;k<240;k++)e+=pcm.readInt16LE(480*i+2*k)**2
  return Math.sqrt(e/240)
 })
 const umbral=Math.max(16,Math.max(...rms)*.013)
 const grupos=[]
 for(const [i,n] of rms.entries())if(n>umbral){
   if(!grupos.length||i-grupos.at(-1).fin>36)grupos.push({inicio:i,fin:i})
   grupos.at(-1).fin=i
 }
 return grupos.filter(f=>f.fin-f.inicio>=9).map(f=>({inicio:Math.max(f.inicio-14,0),fin:Math.min(muestras,f.fin+17)}))
}
export function escuchar(archivo){
 const r=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-nostdin','-f','wav','-i',archivo,'-t','27','-ar','24000','-ac','1','-af','highpass=f=68','-f','s16le','pipe:1'],{windowsHide:true,timeout:18000,maxBuffer:1900000})
 if(r.status!==0)throw Error('No se puede leer el WAV')
 const pcm=r.stdout
 return {pcm,hash:huella(pcm),grupos:separarFrases(pcm)}
}
export function seleccionarVoz({lang,guion,tomas},ruta=voicePath){
 const evaluacion=[],candidatas=[]
 for(const [i,t] of tomas.entries()){
  const revision={i,archivo:t.archivo,lectura:t.lectura,diccion:t.diccion,causas:[]}
  evaluacion.push(revision)
  try{
   const {pcm,grupos,hash}=escuchar(ruta(t.archivo))
   Object.assign(revision,{grupos,hash})
   if(t.hash&&t.hash!==hash)throw Error('La voz cambió después de la escucha')
   const intervalo=t.frase==null?{inicio:0,fin:Math.floor(pcm.length/480)}:grupos[t.frase-1]
   if(!intervalo)throw Error('No existe una frase aislable con ese índice')
   const transcripcion=validarFrase(guion,t.lectura)
   if(transcripcion.errores.length)revision.causas.push('Texto distinto')
   if(t.diccion!=='clara')revision.causas.push('Dicción pendiente')
   const {wav,detalle}=nivelar(pcm.subarray(480*intervalo.inicio,480*intervalo.fin))
   const {mouthCues,costePorVentana}=alinear(wav.subarray(44),guion,lang)
   const pausas=mouthCues.slice(1,-1).filter(c=>c.value==='X'&&c.end-c.start>.25).length
   const coste=costePorVentana+pausas*.15
   Object.assign(revision,{intervalo,transcripcion,coste,pausas,detalle,visemas:mouthCues.length})
   if(!revision.causas.length)candidatas.push({i,coste,wav,cues:{duration:detalle.duracion,mouthCues}})
  }catch(e){revision.causas.push(e.message)}
 }
 const elegida=candidatas.sort((a,b)=>a.coste-b.coste)[0]
 return {informe:{estado:elegida?'candidata':'revisar',seleccion:elegida?.i??null,evaluacion},elegida}
}
export function instalarTomas(tool){
 tool('octoluz_segmentar_voz','Encuentra bloques de voz separados por silencio. Tiempos en centésimas. Escucha el WAV antes de remitir transcripción y dicción.',{archivo:z.string()},({archivo})=>{
  const {hash,grupos}=escuchar(voicePath(archivo));return {hash,grupos}
 },true)
 tool('octoluz_elegir_voz','Contrasta hasta cuatro lecturas del cliente con el guion. Si se indica frase, cuenta desde 1 y solo conserva ese bloque separado por silencio. Crea WAV y visemas sin modificar el original. Si ninguna lectura pasa se abstiene.',{
   lang:z.enum(['es','en']),guion:z.string().min(1).max(400),
   tomas:z.array(z.object({archivo:z.string(),hash:z.string().regex(/^[0-9a-f]{64}$/),frase:z.number().int().positive().optional(),
     lectura:z.string().max(800),diccion:z.enum(['clara','dudosa','defectuosa'])})).min(1).max(4)
 },o=>{
  const {informe,elegida}=seleccionarVoz(o)
  if(!elegida)return informe
  const voice=randomUUID()+'.wav'
  fs.writeFileSync(path.join(assets,voice),elegida.wav,{flag:'wx'})
  return {...informe,voice,cues:elegida.cues}
 })
}
