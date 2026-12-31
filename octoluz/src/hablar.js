// SPDX-License-Identifier: MIT
// Tareas principales. Un personaje y una voz dan el vídeo y el GLB que habla. Un personaje
// estático da el GLB con esqueleto y acciones.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {assets,renders,putAsset} from './files.js'
import {importarVoz} from './doblaje.js'
import {actuarToma,orden} from './performance-mcp.js'
import {guia} from './guia-ia.js'
import {rigBody} from './body.js'
import {animateBody} from './motion.js'
import {suspense} from './suspense.js'
import {esCuadrupedo} from './quad.js'
import {actionNames} from './octo.js'
import {entregar,ingles} from './ingles.js'

const formatos={'.wav':'wav','.mp3':'mp3','.m4a':'mov','.ogg':'ogg','.opus':'ogg','.flac':'flac'}
const animos={cheerful:'alegre',calm:'sereno',attentive:'atento'}
// Copia para Blender o un juego, junto a los vídeos.
function guardar(bytes,nombre){
  const glb=path.join(renders,nombre+'.glb')
  fs.writeFileSync(glb,entregar(bytes),{flag:'wx'})
  return glb
}
function comprobar(...archivos){for(const f of archivos)if(!fs.statSync(f,{throwIfNoEntry:false})?.isFile())throw Error('File not found: '+f)}
export async function vestir({character,actions,height}){
  comprobar(character)
  const bytes=fs.readFileSync(character),nombre=path.basename(character,path.extname(character))+'-rigged'
  if(esCuadrupedo(bytes))throw Error('The actions are for characters on two legs. For an animal, make it talk with octorig talk.')
  let piel
  for(const [up,front] of [['auto','auto'],['+Y','+Z']])try{piel=await rigBody(bytes,{height,up,front,tejidos:true});break}
  catch(e){if(front==='+Z')throw e}
  const {bytes:animado,report}=animateBody(piel.bytes,{actions}),{file}=putAsset(animado,nombre)
  return {glb:guardar(animado,nombre+'-'+randomUUID().slice(0,8)),bones:report.bones,clips:report.clips.map(c=>c.name),character:file}
}
export async function hablar({character,voice,text,lang,height,mood,guide,video=true},progress){
  const formato=formatos[path.extname(voice).toLowerCase()]
  if(!formato)throw Error('Use a recording in '+Object.keys(formatos).join(', '))
  comprobar(character,voice)
  const nombre=path.basename(character,path.extname(character)),{file}=putAsset(fs.readFileSync(character),nombre)
  const {voice:onda,cues}=importarVoz({entrada:voice,destino:path.join(assets,randomUUID()),lang,frase:text,formato})
  const pedido={file,voice:onda,cues,texto:text,height,animo:animos[mood],guia:guide,render:video}
  const revisar=({falloFacial})=>{if(falloFacial)throw Object.assign(Error('The face was not found: '+falloFacial.replace(/\.$/,'')+'. Call octorig_observar with file "'+file+'", mark the eyes and the mouth on the picture and pass them as guide.'),{cara:true})}
  let toma
  // La orientación se deduce del cuerpo. Si no se consigue, vale la que declara el formato GLB.
  for(const ejes of guide?[{}]:[{up:'auto',front:'auto'},{}])try{toma=await actuarToma(orden.parse({...pedido,...ejes}),progress,revisar);break}
  catch(e){if(e.cara||guide||!ejes.up)throw e}
  const glb=guardar(fs.readFileSync(path.join(assets,toma.file)),nombre+'-talk-'+toma.id.slice(0,8))
  return {video:toma.video,glb,clip:'talk',seconds:toma.frames/24,record:toma.id,character:file,warnings:[...new Set((toma.alertas??[]).map(ingles))]}
}
async function tension({character,...options}){
  comprobar(character)
  if(path.extname(character).toLowerCase()!=='.glb'||fs.statSync(character).size>134217728)
    throw Error('Expected a self-contained GLB under 128 MiB')
  const {glb,wav,timing,clip}=suspense(fs.readFileSync(character),options)
  const base=path.join(renders,'suspense-'+randomUUID())
  const files={glb:base+'.glb',wav:base+'.wav',timing:base+'.json'}
  fs.writeFileSync(files.glb,glb,{flag:'wx'})
  fs.writeFileSync(files.wav,wav,{flag:'wx'})
  fs.writeFileSync(files.timing,JSON.stringify(timing,null,2),{flag:'wx'})
  return {...files,clip:clip.name,seconds:timing.seconds,reveal:timing.reveal,
    maxFootError:clip.maxFootError,maxJointStepDegrees:clip.maxAngle}
}

export function instalarHablar(tool,launch){
  tool('octorig_suspense','',{
    character:z.string().min(1),reveal:z.number().min(3).max(12).optional(),
    intensity:z.number().min(.1).max(1).optional(),morph:z.string().min(1).max(120).optional(),
    air:z.array(z.array(z.number()).length(2)).min(2).max(64).optional()
  },args=>launch(()=>tension(args)))
  tool('octorig_talk','',{
    character:z.string().describe('Path to the character, a .glb file'),
    voice:z.string().describe('Path to the recording, up to 26 seconds: '+Object.keys(formatos).join(', ')),
    text:z.string().min(1).max(400).describe('The words spoken in the recording'),
    lang:z.enum(['en','es']).describe('Language spoken'),
    height:z.number().min(.4).max(2.2).optional().describe('Height in metres. Default 1.78'),
    mood:z.enum(Object.keys(animos)).optional().describe('Default: taken from the voice and the text'),
    video:z.boolean().default(true).describe('false returns only the animated GLB'),
    guide:guia.optional()
      .describe('Only after octorig_observar: its hash, ojos (the two pupils) and boca (the mouth), in pixels')
  },args=>launch(progress=>hablar(args,progress)))
  tool('octorig_rig','',{
    character:z.string().describe('Path to the character, a .glb file'),
    actions:z.array(z.enum(actionNames)).min(1).max(6).default(actionNames),
    height:z.number().min(.4).max(2.2).default(1.78).describe('Height in metres')
  },args=>launch(()=>vestir(args)))
}
