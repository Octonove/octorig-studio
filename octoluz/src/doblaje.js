// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import {avisoTonal,firmaVocal,cotejarVoces} from './timbre.js'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {z} from 'zod'
import {assets,voicePath} from './files.js'
import {config} from './octo.js'
import {alinear} from './articulacion-local.js'
import {actuacion} from './face-voice.js'
const idioma=z.enum(['es','en'])
const texto=z.string().trim().min(1).max(400)
export function dirigir({lang,frase,direccion,segundos}){
 const es=idioma.parse(lang)==='es'
 const t=texto.parse(frase)
 if(/[\[\]]/.test(t))throw Error('Separa las instrucciones del texto pronunciado')
 const d=segundos??Math.min(24,Math.max(3,Math.ceil((t.split(/\s+/).length/2.75+1)*10)/10))
 if(!Number.isFinite(d)||d<1.6||d>26)throw Error('Duración de voz no válida')
 const seconds=Math.round(d*10)/10
 return {seconds,caption:{language:es?'Spanish':'English',description:(direccion||'')+
    (es?' Interpretación conversacional en español. Dicción clara, cercana, pausas naturales.':' Clear conversational English. Let the thought drive the pace.')+
    ' Dry dialogue recorded up close at consistent mic distance.'},
   transcript:[{start:.26,end:seconds-.42,text:t}]}
}
function ejecutar(programa,args,input){
 const v=spawnSync(programa,args,{input,windowsHide:true,timeout:60000,maxBuffer:6000000})
 if(v.status!==0)throw Error('Error local con '+path.basename(programa)+' · '+(v.error?.code||v.status))
 return v.stdout
}
// A partir del WAV ya interpretado, mono a 24 kHz. Buscar pausas por energía
// de banda de voz, proteger los ataques y las colas y unir solo en silencio.
export function nivelar(pcm){
 const bloques=[]
 if(!pcm.length||pcm.length%2||pcm.length>48000*120)throw Error('Muestras incompletas o demasiado largas')
 const a=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2).slice()
 const rms=(i,n)=>{let e=0;for(let j=i;j<Math.min(i+n,a.length);j++)e+=a[j]**2;return Math.sqrt(e/n)}
 for(let i=0;i<a.length;i+=240)bloques.push(rms(i,240))
 const pico=Math.max(...bloques)
 if(pico<25)throw Error('No hay diálogo audible')
 const umbral=Math.max(16,pico*.013)
 // Un pulso de arranque aislado del proveedor no debe abrir la boca.
 const vivos=bloques.map((v,i)=>v>umbral?i:-1).filter(i=>i>=0)
 if(Math.max(...bloques.slice(0,14))<pico*.09&&vivos.some(i=>i>=14)){
    while(vivos[0]<14)vivos.shift()
    a.fill(0,0,Math.min(a.length,12*240))
 }
 // Aislar el golpe del micrófono separado del habla por un silencio largo.
 // Conservar consonantes aisladas cerca de la primera sílaba.
 let impulsos=0
 while(vivos.length>=24){
    const k=vivos.findIndex((v,i)=>i>0&&v-vivos[i-1]>82)
    if(k<1||vivos[k-1]-vivos[0]>7||vivos.length-k<22)break
    vivos.splice(0,k)
    impulsos++
 }
 const tonoPrevio=avisoTonal(a,vivos)
 if(tonoPrevio)while(vivos.length&&vivos[0]<tonoPrevio.fin)vivos.shift()
 if(vivos.length<10)throw Error('Diálogo demasiado breve')
 const cortes=[]
 let inicio=Math.max(0,vivos[0]-15)
 for(let i=1;i<vivos.length;i++){
    const d=vivos[i]-vivos[i-1]
    if(d>61){cortes.push([inicio,vivos[i-1]+23]);inicio=vivos[i]-19}
 }
 cortes.push([inicio,Math.min(bloques.length,vivos.at(-1)+21)])
 const nivel=Math.sqrt(vivos.reduce((s,i)=>s+bloques[i]**2,0)/vivos.length)
 const gain=Math.min(14,3300/nivel)
 const partes=[]
 for(const [u,v] of cortes){
    const t=a.slice(u*240,v*240)
    for(let i=0;i<t.length;i++){
      const peso=Math.min(1,i/160,(t.length-1-i)/160)
      const x=t[i]*gain
      const abs=Math.abs(x)
      t[i]=Math.round(peso*(abs>22700?Math.sign(x)*(22700+6550*Math.tanh((abs-22700)/6550)):x))
    }
    partes.push(Buffer.from(t.buffer))
 }
 const datos=Buffer.concat(partes)
 if(datos.length>26*48000)throw Error('Divide las intervenciones largas')
 const out=Buffer.alloc(44)
 out.write('RIFF');out.writeUInt32LE(datos.length+36,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16)
 out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(24000,24);out.writeUInt32LE(48000,28)
 out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(datos.length,40)
 return {wav:Buffer.concat([out,datos]),detalle:{firma:firmaVocal(datos),impulsos,tonoPrevio,cortesCentisegundos:cortes,ganancia:gain,duracion:datos.length/48000}}
}
// En una pareja de lecturas se compensa solo una parte de la diferencia de registro.
// Nunca se calcula el cambio de tiempo por la longitud del texto traducido.
export function equilibrarRegistros(primera,segunda){
 const dato=cotejarVoces(primera,segunda)
 if(dato.estado!=='revisar registro')return [0,0]
 const semitonos=Math.min(1.85,(dato.diferenciaSemitonos-2)/2)*Math.sign(segunda.medianaHz-primera.medianaHz)
 return [semitonos,-semitonos]
}
export function importarVoz({entrada,destino,lang,frase,formato='wav',desde=0,hasta,registro=0,metodo='automatico',rhubarb=process.env.OCTOLUZ_RHUBARB||config().rhubarb}){
 idioma.parse(lang);texto.parse(frase)
 const local=metodo==='local'||(metodo==='automatico'&&!rhubarb)
 if(!local&&(!rhubarb||!path.isAbsolute(rhubarb)||!fs.statSync(rhubarb,{throwIfNoEntry:false})?.isFile()))throw Error('Configura OCTOLUZ_RHUBARB con una ruta local absoluta')
 if(!Number.isFinite(desde)||desde<0||hasta!=null&&(!Number.isFinite(hasta)||hasta<=desde))throw Error('Ventana inválida')
 const pcm=ejecutar('ffmpeg',['-v','error','-nostdin','-ss',String(desde),'-f',formato,'-i',entrada,'-t',String(hasta==null?27:hasta-desde),'-ar','24000','-ac','1','-af','highpass=f=68','-f','s16le','pipe:1'])
 if(hasta==null&&pcm.length>=27*48000)throw Error('Divide la toma larga en frases')
 if(!Number.isFinite(registro)||Math.abs(registro)>2)throw Error('Registro fuera del intervalo admisible')
 const {wav,detalle}=nivelar(pcm)
 if(registro){
    const antes=detalle.firma,ratio=2**(registro/12)
    const ajustado=ejecutar('ffmpeg',['-v','error','-f','wav','-i','pipe:0','-af','rubberband=pitch='+ratio+':formant=preserved:pitchq=quality,apad','-t',String(detalle.duracion),'-f','s16le','pipe:1'],wav)
    if(ajustado.length!==wav.length-44)throw Error('Se alteró el reloj del diálogo')
    ajustado.copy(wav,44)
    Object.assign(detalle,{registro,antes,firma:firmaVocal(ajustado)})
 }
 fs.writeFileSync(destino+'.wav',wav,{flag:'wx'})
 const ingles=lang==='en',guion=destino+'.txt'
 fs.writeFileSync(guion,frase,{flag:'wx'})
 const tipo=local?'alineacion-local/1':ingles?'pocketSphinx':'phonetic'
 const marcas=destino+'-'+randomUUID()+'.tmp'
 let v
 if(local){v=alinear(wav.subarray(44),frase,lang);detalle.costePorVentana=v.costePorVentana}
 else try{
    ejecutar(rhubarb,['-q','-r',tipo,'--threads','1','-f','json','-o',marcas,...(ingles?['-d',guion]:[]),destino+'.wav'])
    v=JSON.parse(fs.readFileSync(marcas,'utf8'))
 }finally{if(fs.existsSync(marcas))fs.unlinkSync(marcas)}
 const cues={duration:detalle.duracion,mouthCues:v.mouthCues}
 actuacion(cues,24)
 fs.writeFileSync(destino+'.json',JSON.stringify(cues),{flag:'wx'})
 return {lang,voice:path.basename(destino)+'.wav',cues,tipo,...detalle}
}
export function instalarDoblaje(tool){
 const firma=z.object({medianaHz:z.number().nullable()})
 tool('octoluz_comparar_voces','Mide la diferencia de registro ES/EN y sugiere dos correcciones acotadas en semitonos. No identifica al hablante.',{es:firma,en:firma},({es,en})=>({...cotejarVoces(es,en),registro:equilibrarRegistros(es,en)}),true)
 tool('octoluz_dirigir_voz','Prepara el guion de una voz en español o inglés para Sound. Añade la voz autorizada en el cliente y usa extend_audio. Esta operación solo prepara parámetros.',{
   lang:idioma,frase:texto,direccion:z.string().max(800).optional(),segundos:z.number().min(1.6).max(26).optional()
 },dirigir,true)
 tool('octoluz_importar_voz','Importa un WAV de la biblioteca, equilibra niveles y calcula visemas para octorig_actuar o octorig_reparto. Requiere FFmpeg. Alineación acústica local o Rhubarb si está configurado.',{
   lang:idioma,frase:texto,metodo:z.enum(['automatico','local','rhubarb']).optional(),archivo:z.string(),registro:z.number().min(-2).max(2).optional(),desde:z.number().nonnegative().optional(),hasta:z.number().positive().optional()
 },op=>importarVoz({...op,entrada:voicePath(op.archivo),destino:path.join(assets,randomUUID())}))
}
