// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {z} from 'zod'
import {prepararPersonaje,huella} from './personaje.js'
import {assets,assetPath,renders,voicePath,putAsset,montar,read} from './files.js'
import {interpretar,redoblar,medirBoca} from './capas.js'
import {audit} from './octo.js'
import {integrarCircuito} from './estadio05.js'
import {integrarPista} from './atletismo.js'
import {conjunto} from './conjunto.js'
import {resolverContacto} from './contacto-3d.js'
import {sala} from './sala.js'
import {dirigir,optica} from './control-rodaje.js'
import {escenaOrco} from './toma.js'
import {cinema} from './cinema.js'
const nombre=z.string().regex(/^[\w-]{1,100}\.glb$/i),hash=z.string().regex(/^[a-f0-9]{64}$/)
const pista=z.string().regex(/^[\w-]{1,100}\.wav$/i)
const habla={duration:z.number().positive().max(120),mouthCues:z.array(z.object({start:z.number().nonnegative(),end:z.number().positive(),value:z.enum(['A','B','C','D','E','F','G','H','X'])})).min(1).max(8000)}
const marcas=z.object(habla),revision=z.number().int().positive()
const guardar=(obj,tipo)=>{
 const file=path.join(renders,tipo+'-'+randomUUID()+'.json')
 fs.writeFileSync(file,JSON.stringify(obj,null,2),{flag:'wx'})
 return file
}
function wav(file){
 const p=voicePath(file)
 if(fs.statSync(p).size>48000000)throw Error('WAV demasiado grande')
 return fs.readFileSync(p)
}
function activo(bytes,id){
 const prueba=audit(bytes)
 if(!prueba.valid||prueba.vertices!==prueba.weighted)throw Error('Rig incompleto')
 const {file}=putAsset(bytes,id)
 if(process.env.OCTORIG_PYTHON){
  const r=spawnSync(process.env.OCTORIG_PYTHON,['-B','-m','octorig','inspect',assetPath(file)],{windowsHide:true,encoding:'utf8'})
  if(r.status!==0||!JSON.parse(r.stdout).valid)throw Error('El lector de OctoRig rechazó el GLB '+(r.stderr||r.stdout||'').slice(0,320))
 }
 return {file,sha256:huella(bytes),prueba,lectorPython:!!process.env.OCTORIG_PYTHON}
}
function tejido(previo,r,clip='taberna'){
  if(!process.env.OCTORIG_PYTHON)throw Error('Esta actuación requiere el acceso integrado python -m octorig studio')
  const id=randomUUID(),entrada=path.join(renders,id+'-entrada.glb'),salida=path.join(renders,id+'-resultado.glb')
  fs.writeFileSync(entrada,previo,{flag:'wx'})
  const ajuste=spawnSync(process.env.OCTORIG_PYTHON,['-B','-m','octorig.tejido',entrada,salida,clip],{windowsHide:true,encoding:'utf8',timeout:120000})
  if(ajuste.status!==0)throw Error('Ajuste de tejidos incompleto '+(ajuste.stderr||'').slice(0,320))
  const bytes=fs.readFileSync(salida)
  r.ajustesDeSuperficie=JSON.parse(ajuste.stdout)
  r.boca=medirBoca(bytes,clip)
  const actor=activo(bytes,'encuentro')
  r.salidas={antesDeTejidos:huella(previo),final:actor.sha256}
  return actor
}
export function integrar(tool,launch){
 integrarCircuito(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas})
 integrarPista(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas})
 conjunto(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas,revision})

 tool('octorig_personaje','Crea una identidad reutilizable sobre una copia del GLB estático de assets. El perfil orco exige ambas huellas de referencia.',{
  file:nombre,perfil:z.enum(['orco','auto']),altura:z.number().min(.25).max(8),huellaFuente:hash,huellaRig:hash.optional(),alias:z.string().max(80),caracter:z.string().max(240).optional(),voz:z.string().max(80).optional()
 },a=>launch(async progress=>{
  const {bytes,ficha}=await prepararPersonaje(fs.readFileSync(assetPath(a.file)),a,progress)
  const base=activo(bytes,'personaje')
  const registro={schema:'octorig.personaje/1',alias:a.alias,caracter:a.caracter,voz:a.voz,...ficha,...base}
  return {...registro,registro:guardar(registro,'personaje')}
 }))
 tool('octorig_redoblar','Sustituye el habla completa de un clip sobre copia. Conserva los demás canales. Admite nodos sin nombre.',{
  file:nombre,clip:z.string().min(1).max(160),nodo:z.number().int().nonnegative().optional(),marcas,voice:pista.optional(),inicio:z.number().nonnegative(),fps:z.number().int().min(1).max(120)
 },a=>launch(async()=>{
  const {bytes,informe}=redoblar(fs.readFileSync(assetPath(a.file)),{...a,wav:a.voice?wav(a.voice):undefined})
  return {...activo(bytes,'doblaje'),informe}
 }))
 tool('octorig_interpretar','Crea una actuación del orco sin decorado. WAV mono PCM16 a 24 kHz. La acción encuentro incluye carrera, frenada, reconocimiento y amenaza.',{
  file:nombre,sha256:hash,accion:z.literal('encuentro'),voice:pista,marcas
 },a=>launch(async progress=>{
  const b=fs.readFileSync(assetPath(a.file)),audio=wav(a.voice)
  if(huella(b)!==a.sha256)throw Error('Identidad diferente a la aprobada')
  progress(0,2,'Resolver actuación y apoyos')
  const {bytes:previo,informe:r}=interpretar(b,audio,a.marcas)
  const res=resolverContacto(previo)
  r.contacto=res.informe
  const actor=tejido(res.bytes,r)
  progress(1,2,'Comprobar geometría final y mezclar')
  const mezcla=sala(audio,r,a.marcas.duration),voice='mezcla-'+huella(mezcla).slice(0,24)+'.wav'
  const out=path.join(assets,voice)
  if(!fs.existsSync(out))fs.writeFileSync(out,mezcla,{flag:'wx'})
  else if(!wav(voice).equals(mezcla))throw Error('Conflicto de mezcla')
  const avisos=[]
  if(r.contacto.despues.cruces)avisos.push('Contacto 3D')
  if(r.boca.cruces||r.boca.mayor<5)avisos.push('Labios')
  if(r.penetracionSuelo>.001||r.deslizamientoMax>.001)avisos.push('Apoyos')
  if(r.choques.propio.frames||r.muslos.contactos)avisos.push('Contacto corporal')
  return {...actor,voice,avisos,informe:guardar({...r,actor,voice,avisos},'actuacion'),reloj:{fps:r.fps,frames:r.frames,fin:r.fin,habla:r.habla}}
 }))
 tool('octorig_escena','Monta una escena libre octoluz/1 en una revisión reversible. Objetos GLB independientes, cámaras, luces, voz y curvas.',{
  revision,scene:z.record(z.string(),z.unknown())
 },a=>({revision:montar(a.revision,a.scene).revision}))
 tool('octorig_taberna','Monta el encuentro y comprueba la exposición de la cara. Conserva el mejor ensayo en una revisión editable.',{
  revision,file:nombre,voice:pista,reloj:z.object({fps:z.literal(24),frames:z.number().int().max(720),habla:z.literal(65),fin:z.number().int().min(113)})
 },a=>launch(async progress=>{
  if(a.revision!==read().revision||a.reloj.frames!==a.reloj.fin+30)throw Error('Revisión o reloj incompatible')
  const s=escenaOrco(a.file,a.voice,a.reloj)
  const {scene,informe}=await dirigir(s,progress)
  const rev=montar(a.revision,scene)
  return {revision:rev.revision,apto:informe.apto,control:guardar(informe,'direccion'),escena:guardar(scene,'escena')}
 }))
 tool('octorig_producir','Render de toda la revisión activa con sonido, óptica de cine y trazado de caminos de OctoLuz.',{
  revision,width:z.number().int().min(320).max(4096).multipleOf(2),height:z.number().int().min(144).max(2160).multipleOf(2),samples:z.number().int().min(1).max(128)
 },a=>launch(async progress=>{
  const {revision,scene}=read()
  if(a.revision!==revision)throw Error('La escena ya cambió')
  const {file,frames,seconds,optics}=await cinema(scene,{...optica,width:a.width,height:a.height,samples:a.samples,frame:0,end:scene.frames-1},progress)
  return {file,frames,seconds,optics,revision}
 }))
}
