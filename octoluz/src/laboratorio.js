import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {data,assets,assetPath,glbInfo,putAsset,renders,read} from './files.js'
import {revisarVideo} from './face-review.js'
import {animateProfile,retargetBody} from './motion.js'
import {detectFace} from './face-detect.js'
import {rigFace,voiceEnvelope} from './face.js'
import {config,run} from './octo.js'

const nombre=/^(?!(?:con|nul|prn|aux|com[0-9]|lpt[0-9])\.)[\w-]{1,100}\.(?:glb|json|wav|png|jpg|jpeg|webp)$/i
const limites={glb:192,json:4,wav:48,png:64,jpg:64,jpeg:64,webp:64}
const archivo=z.string().regex(nombre).describe('Solo nombre de archivo en assets, sin ruta')
const etiqueta=z.string().min(1).max(200).regex(/^(?!-)[^\x00-\x1f]+$/)
const hz=z.number().int().min(10).max(240).optional()
const medidas={fps:hz,clips:archivo.optional().describe('Contrato JSON de duraciones y bucles'),profile:archivo.optional().describe('Perfil JSON de agarre')}
const extension=f=>path.extname(f).slice(1).toLowerCase()

function carpeta(dir){
  if(!fs.lstatSync(dir).isDirectory())throw Error('Se requiere una carpeta local sin enlaces')
}
function comprobar(f){
  const st=fs.lstatSync(f)
  if(!st.isFile()||st.nlink!==1||!st.size||st.size>limites[extension(f)]*1024*1024)throw Error('Archivo vacío, enlazado o demasiado grande')
  return st.size
}
function leerJSON(f){
  try{return JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))}
  catch{throw Error('JSON inválido en '+path.basename(f))}
}
function entrada(file,tipos,validar){
  if(!nombre.test(file)||!tipos.includes(extension(file)))throw Error('Se esperaba un archivo local de tipo '+tipos.join(', '))
  carpeta(assets)
  const f=extension(file)==='glb'?assetPath(file):path.join(assets,file)
  comprobar(f)
  if(extension(file)==='glb')glbInfo(fs.readFileSync(f))
  if(extension(file)==='json'&&!validar?.(leerJSON(f)))throw Error('Revisa el formato del perfil o los datos de '+file)
  return f
}
const glb=f=>entrada(f,['glb'])
const perfil=(f,schema)=>entrada(f,['json'],j=>j?.schema===schema)
const voz=(f,tipos)=>entrada(f,tipos,j=>Array.isArray(j?.mouthCues)&&j.mouthCues.length>0)
function ajustes(a){
  const args=['--fps',String(a.fps??60)]
  if(a.clips)args.push('--clips',entrada(a.clips,['json'],j=>j?.clips&&typeof j.clips==='object'))
  if(a.profile)args.push('--profile',entrada(a.profile,['json'],j=>j?.grip&&j.bones?.right?.hand&&j.objects?.weapon))
  return args
}

// Las rutas a programas y modelos solo proceden de la configuración del propietario.
function disponible(key,f){
  if(typeof f!=='string'||!path.isAbsolute(f)||/^[\\/]{2}/.test(f))return false
  const st=fs.statSync(f,{throwIfNoEntry:false})
  return !!(key==='qwen'?st?.isDirectory():st?.isFile())
}
function recurso(cfg,key){
  if(!disponible(key,cfg[key]))throw Error('Configura '+key+' con una ruta local absoluta en octo.json')
  return cfg[key]
}
function inventario(cfg){
  carpeta(assets)
  const files=[]
  for(const name of fs.readdirSync(assets)){
    if(!nombre.test(name)||extension(name)==='glb')continue
    try{files.push({file:name,bytes:comprobar(path.join(assets,name))})}catch{/* Omite los archivos no admitidos. */}
  }
  const configured=Object.fromEntries(['tool','imageRuntime','rhubarb','piper','qwen'].map(k=>[k,disponible(k,cfg[k])]))
  return {folder:assets,files,configured}
}

function dialogo(a,cfg){
  const {mode,file,text,script,speaker,language,instruct,seed}=a
  if(mode!=='qwen'&&[script,speaker,language,instruct,seed].some(x=>x!==undefined))throw Error('Las opciones de interpretación requieren Qwen')
  if(mode==='rhubarb'){
    if(!file||text)throw Error('Rhubarb requiere únicamente una grabación WAV')
    return ['--rhubarb',recurso(cfg,'rhubarb'),'--input',voz(file,['wav'])]
  }
  if(file||!!text===!!script)throw Error('Indica solo text o script para sintetizar')
  if(mode==='piper')return ['--model',recurso(cfg,'piper'),'--text='+text]
  if(script&&instruct)throw Error('Incluye las indicaciones de interpretación en cada frase del guion')
  const args=['--qwen',recurso(cfg,'qwen'),'--rhubarb',recurso(cfg,'rhubarb')]
  if(script)args.push('--script',entrada(script,['json'],j=>Array.isArray(j)&&j.length>0&&j.every(l=>typeof l?.text==='string'&&Number.isFinite(l.start))))
  else args.push('--text='+text)
  for(const [k,v] of Object.entries({speaker,language,instruct,seed}))if(v!==undefined)args.push('--'+k+'='+v)
  return args
}

// Nunca usamos rutas devueltas por la CLI para abrir los resultados.
async function procesar(plan,ejecutar,progreso){
  const base=path.join(data,'lab')
  fs.mkdirSync(base,{recursive:true})
  carpeta(base)
  const id=randomUUID(),dir=path.join(base,id)
  fs.mkdirSync(dir)
  const {args,dest,flag='--output',producto,slug}=plan
  const out=path.join(dir,dest)
  progreso(0,1,'OctoRig · '+args[0])
  // Algunas combinaciones de Pillow y OctoRig consultan n_frames en JPEG.
  // Normalizar el contenedor evita ese fallo sin tocar el original.
  if(args[0]==='from-image'&&/\.jpe?g$/i.test(args.at(-1))){
    const png=path.join(dir,'entrada.png')
    await promisify(execFile)(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-n','-f','image2pipe','-c:v','mjpeg','-i',args.at(-1),'-frames:v','1',png],{timeout:60000,windowsHide:true})
    args[args.length-1]=png
  }
  const report=await ejecutar([...args,flag,out])
  const final=producto?path.join(out,producto):out
  if(producto)carpeta(out)
  comprobar(final)
  const result={output:final,report}
  if(slug)Object.assign(result,putAsset(fs.readFileSync(final),slug))
  if(producto==='cues.json'){
    carpeta(assets)
    if(!Array.isArray(leerJSON(final)?.mouthCues))throw Error('Faltan las marcas de voz')
    result.cues='voz-'+id+'.json'
    if(plan.grabacion)result.wav=plan.grabacion
    else {
      const wav=path.join(out,'speech.wav')
      comprobar(wav)
      result.wav='voz-'+id+'.wav'
      fs.copyFileSync(wav,path.join(assets,result.wav),fs.constants.COPYFILE_EXCL)
    }
    fs.copyFileSync(final,path.join(assets,result.cues),fs.constants.COPYFILE_EXCL)
  }
  progreso(1,1,'Resultado guardado')
  return result
}

export function installLab(tool,launch,ejecutar=run){
  tool('octorig_lab','Lista perfiles, imágenes, voces y marcas de assets. Indica qué rutas están configuradas. Consulta los GLB en asset_list.',{},()=>inventario(config()),true)
  function registrar(name,desc,campos,plan){
    tool('octorig_'+name,desc+' Consulta job_status.',campos,a=>launch(async progreso=>procesar(plan(a,config()),ejecutar,progreso)))
  }
  registrar('quality','Mide duración y velocidades de cada clip. El contrato permite comprobar cierres de bucle.',{file:archivo,...medidas},a=>({
    args:['quality',glb(a.file),...ajustes(a)],dest:'calidad.json',flag:'--out'
  }))
  registrar('compare','Compara dos GLB con el mismo muestreo y contrato. Requiere revisión visual.',{a:archivo,b:archivo,...medidas},a=>({
    args:['compare','--a',glb(a.a),'--b',glb(a.b),...ajustes(a)],dest:'comparacion.json',flag:'--out'
  }))
  const leer=file=>fs.readFileSync(glb(file))
  tool('octorig_face_review','Compara apertura, cierre y reposo en el MP4 completo de una revisión frontal fija, sin transformar al actor. Requiere un rig adaptive.',{
    revision:z.number().int().positive(),video:z.string().regex(/^toma-[0-9]+-[a-f0-9]+\.mp4$/),
    width:z.number().int().min(64).max(4096),height:z.number().int().min(64).max(4096)
  },({revision,video,width,height})=>{
    const {scene}=read(revision)
    const actores=scene.objects.filter(o=>o.type==='glb'&&o.clip==='dialogo')
    const actor=actores[0],file=path.join(renders,video)
    if(actores.length!==1||actor.parent||actor.position.some(Boolean)||actor.rotation.some(Boolean)||actor.scale.some(v=>v!==1)||
      scene.keys.some(k=>k.id==='camera'||k.id===actor.id))throw Error('Usa un actor de diálogo en el origen y una cámara fija')
    if(!fs.lstatSync(renders).isDirectory()||!fs.lstatSync(file).isFile())throw Error('Se requiere una toma local')
    return revisarVideo(leer(actor.file),file,{camera:scene.camera,width,height,frames:scene.frames})
  },true)
  const guardar=({bytes,report},tipo)=>({asset:putAsset(bytes,tipo),report})
  tool('octorig_retarget','Transfiere acciones lineales entre dos esqueletos idénticos.',{
    source:archivo,target:archivo,clips:z.array(etiqueta).min(1).max(64).optional()
  },a=>launch(async()=>guardar(retargetBody(leer(a.source),leer(a.target),{actions:a.clips}),'transferencia')))
  tool('octorig_motion_profile','Anima por rotaciones locales XYZ en grados. Claves en segundos.',{
    file:archivo,name:etiqueta,duration:z.number().min(.1).max(60),fps:z.number().int().min(12).max(120).optional(),
    keys:z.array(z.object({time:z.number(),bone:etiqueta,rotation:z.tuple([z.number(),z.number(),z.number()])})).min(1).max(4096)
  },a=>launch(async()=>guardar(animateProfile(leer(a.file),a),'accion')))
  registrar('lip_sync','Añade expresiones a un clip GLB con morphs faciales. Necesita perfil de boca y marcas JSON de voz.',{
    file:archivo,clip:etiqueta,profile:archivo,cues:archivo,fps:z.number().int().min(1).max(240).optional()
  },a=>({
    args:['lip-sync',glb(a.file),'--clip',a.clip,'--profile',entrada(a.profile,['json'],j=>typeof j?.mesh==='string'&&j.voice?.poses),
      '--cues',voz(a.cues,['json']),'--fps',String(a.fps??30)],dest:'dialogo.glb',slug:'dialogo'
  }))
  const rect=z.tuple([z.number(),z.number(),z.number(),z.number()])
  const guide=z.strictObject({
    viewId:z.string().regex(/^[a-f0-9]{64}$/),
    mouth:rect.describe('Píxeles de la lámina. Centro x, y, anchura total y altura de comisuras sobre el centro'),
    eye:rect.describe('Ojo del lado derecho de la imagen. Centro x, y, anchura y altura en píxeles'),
    eyes:z.enum(['preserve','procedural']).optional(),teeth:z.boolean().optional()
  }).optional().describe('Solo si falla la detección y la cara es visible. Usa view.id del mismo GLB como viewId.')
  tool('octorig_detect','Localiza los ojos, la nariz y los labios del GLB con esqueleto en reposo. Incluye una lámina y las medidas en metros. Usa clean para ver la imagen sin trazos. semantic añade una segunda lámina de clases por píxel.',{file:archivo,guide,clean:z.boolean().optional(),semantic:z.boolean().optional()},({file,guide,clean,semantic})=>{
    const {result,image,mask}=detectFace(leer(file),{image:true,guide,clean,semantic})
    return [{type:'text',text:JSON.stringify({file,...result})},...[image,mask].filter(Boolean).map(p=>({type:'image',mimeType:'image/png',data:p.toString('base64')}))]
  },true)
  tool('octorig_anatomy','Estima ojos y bocas variables en una escultura o GLB con articulación Head. Devuelve también las hipótesis rechazadas.',{file:archivo},async a=>{
    const {evaluarAnatomia}=await import('./face-adaptive.js')
    const {anatomy,ok}=evaluarAnatomia(leer(a.file))
    return {ok,anatomy}
  },true)
  tool('octorig_face','Genera un clip dialogo. Usa profile adaptive para una escultura o una anatomía variable sin guías, auto para la rama bilateral clásica con esqueleto. Marcas Rhubarb y WAV opcional.',{
    file:archivo,profile:z.union([z.enum(['auto','orco','adaptive']),z.record(z.string(),z.unknown())]).default('auto'),
    guide,eyes:z.enum(['preserve','procedural']).optional(),dynamics:z.boolean().optional(),
    wav:archivo.optional(),cues:archivo.optional(),fps:z.number().int().min(1).max(120).default(30),
    duration:z.number().positive().max(120).optional()
  },a=>launch(async progress=>{
    progress(0,2,'Analizando voz')
    const cues=a.cues?leerJSON(voz(a.cues,['json'])):{mouthCues:[{start:0,end:a.duration??4,value:'X'}]}
    if(a.duration)cues.duration=a.duration
    if(a.wav){
      cues.energy=voiceEnvelope(fs.readFileSync(voz(a.wav,['wav'])),a.fps)
      if(!a.cues){
        cues.duration=a.duration??cues.energy.length/a.fps
        cues.mouthCues=Array.from({length:Math.ceil(cues.duration*a.fps)},(_,i)=>({
          start:i/a.fps,end:Math.min((i+1)/a.fps,cues.duration),value:(cues.energy[i]??0)<.09?'X':'C'
        })).filter(m=>m.end>m.start).reduce((out,m)=>{
          if(out.at(-1)?.value===m.value)out.at(-1).end=m.end
          else out.push(m)
          return out
        },[])
      }
    }
    const input=leer(a.file),info=glbInfo(input)
    const profile=a.profile==='orco'?{body:info.clips.includes('idle')?'idle':''}:a.profile
    progress(1,2,'Construyendo rostro y expresiones')
    const result=guardar(await rigFace(input,{profile,cues,fps:a.fps,eyes:a.eyes,guide:a.guide,dynamics:a.dynamics}),'rostro')
    progress(2,2,'Clip facial guardado')
    return result
  }))
  const frase=z.string().trim().min(1).max(3000).regex(/^[^\0]+$/)
  registrar('speech','Analiza file WAV con Rhubarb, sintetiza text con Piper o dirige text o script JSON con Qwen local. Devuelve cues y wav.',{
    mode:z.enum(['rhubarb','piper','qwen']),file:archivo.optional(),text:frase.optional(),script:archivo.optional(),
    speaker:etiqueta.optional(),language:etiqueta.optional(),instruct:frase.optional(),seed:z.number().int().nonnegative().optional()
  },(a,cfg)=>({args:['speech',...dialogo(a,cfg)],dest:'voz',producto:'cues.json',grabacion:a.file}))
  registrar('from_image','Reconstruye un GLB estático desde PNG, JPEG o WebP mediante imageRuntime local. Puede requerir mucha GPU.',{
    file:archivo
  },(a,cfg)=>({
    args:['from-image','--runtime',recurso(cfg,'imageRuntime'),'--input',entrada(a.file,['png','jpg','jpeg','webp'])],
    flag:'--job',dest:'imagen',producto:'mesh.glb',slug:'imagen'
  }))
}
