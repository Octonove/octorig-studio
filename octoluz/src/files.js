import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID,createHash} from 'node:crypto'
import {fresh,change,validate,expressionNames} from './scene.js'
import {validateGLBIK} from './ik.js'
import {validateSequence} from './sequence.js'
import {PropertyBinding} from 'three'

export const root=fileURLToPath(new URL('../',import.meta.url))
export const data=path.resolve(process.env.OCTOLUZ_HOME||path.join(root,'.local'))
export const assets=path.join(data,'assets'), renders=path.join(data,'renders')
const history=path.join(data,'history')
const names=/^[\w-]{1,100}\.glb$/i
const cap=192*1024*1024
export function init() {
  for(const folder of [data,assets,renders,history]) fs.mkdirSync(folder,{recursive:true})
  if(current()===0) {
    try { save({revision:1,scene:fresh(),parent:null,redo:[]}) }
    catch(e){if(!current())throw e}
  }
}
function current() {
  if(!fs.existsSync(history)) return 0
  return fs.readdirSync(history).reduce((max,f)=>/^\d+\.(json|rev)$/.test(f)?Math.max(max,parseInt(f,10)):max,0)
}
export function read(rev=current()) {
  if(!Number.isSafeInteger(rev)||rev<1) throw Error('Revisión no válida')
  const folder=path.join(history,rev+'.rev')
  const file=fs.existsSync(folder)?path.join(folder,'scene.json'):path.join(history,rev+'.json')
  return JSON.parse(fs.readFileSync(file,'utf8'))
}
function save(record) {
  // Publicamos una carpeta completa mediante rename en el mismo volumen.
  // El destino ganador ya contiene un archivo y no se puede sustituir
  // con otro directorio. Un cierre brusco solo deja un .part invisible.
  const part=path.join(history,randomUUID()+'.part')
  const file=path.join(part,'scene.json')
  const dest=path.join(history,record.revision+'.rev')
  fs.mkdirSync(part)
  try {
    fs.writeFileSync(file,JSON.stringify(record),{flag:'wx',flush:true})
    try { fs.renameSync(part,dest) }
    catch (e) {
      // En Windows una breve retención del directorio puede interrumpir el rodaje.
      // Se conserva la publicación atómica incluso si hay dos escritores.
      if(process.platform!=='win32'||e.code!=='EPERM'||fs.existsSync(dest))throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,90)
      fs.renameSync(part,dest)
    }
  } catch(e) {
    if(fs.existsSync(file))fs.unlinkSync(file)
    fs.rmdirSync(part)
    if(fs.existsSync(dest))throw Error('Conflicto de revisión. Vuelve a leer la escena.')
    throw e
  }
  return record
}
export function edit(revision,ops,dryRun=false) {
  const prev=read()
  if(prev.revision!==revision) throw Error('Conflicto de revisión. Actual: '+prev.revision)
  let parent=revision,redo=[],scene
  if(ops?.length===1 && ops[0].op==='undo') {
    if(!prev.parent) throw Error('Sin cambios para deshacer')
    const old=read(prev.parent)
    scene=old.scene; parent=old.parent; redo=[revision,...prev.redo]
  } else if(ops?.length===1 && ops[0].op==='redo') {
    if(!prev.redo.length) throw Error('Sin cambios para rehacer')
    scene=read(prev.redo[0]).scene;redo=prev.redo.slice(1)
  } else scene=change(prev.scene,ops)
  checkFiles(validate(scene))
  const next={revision:revision+1,scene,parent,redo}
  return dryRun?{...next,revision,preview:true}:save(next)
}
export function montar(revision,scene){
  if(read().revision!==revision)throw Error('Conflicto de revisión')
  checkFiles(validate(scene))
  return save({revision:revision+1,scene,parent:revision,redo:[]})
}
export function assetPath(name) {
  if(typeof name!=='string'|| !names.test(name))throw Error('Nombre GLB no válido')
  const p=path.join(assets,name)
  if(!fs.existsSync(p))throw Error('No existe el GLB '+name)
  const st=fs.lstatSync(p)
  if(!st.isFile()||st.size>cap||fs.realpathSync(path.dirname(p))!==fs.realpathSync(assets)) throw Error('Archivo GLB no permitido')
  return p
}
export function glbInfo(b) {
  if(b.length<28||b.length>cap||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||
    b.readUInt32LE(8)!==b.length||b.toString('ascii',16,20)!=='JSON') throw Error('Se necesita un GLB 2.0 válido de hasta 192 MiB')
  const size=b.readUInt32LE(12)
  if(size>24*1024*1024||size+20>b.length)throw Error('Cabecera GLB demasiado grande')
  const j=JSON.parse(b.toString('utf8',20,20+size))
  if([...(j.images||[]),...(j.buffers||[])].some(item=>item.uri!==undefined))throw Error('El GLB debe llevar texturas y buffers internos sin URI')
  const unsupported=(j.extensionsRequired||[]).filter(s=>['KHR_draco_mesh_compression','KHR_texture_basisu'].includes(s))
  if(unsupported.length) throw Error('Decodifica primero '+unsupported.join(', '))
  if(!j.scenes?.length||j.nodes?.length>50000||!j.meshes?.length) throw Error('El GLB requiere una escena con mallas')
  const names=new Map(),nodeNames=[]
  for(const node of j.nodes) {
    const name=PropertyBinding.sanitizeNodeName(node.name||'')
    const suffix=names.get(name)||0
    nodeNames.push(name+(suffix?'_'+suffix:''))
    names.set(name,suffix+1)
  }
  const bones=Array.from(new Set((j.skins||[]).flatMap(s=>s.joints.map(i=>nodeNames[i]))))
  return {expressions:expressionNames(j),bytes:b.length,meshes:j.meshes.length,skins:j.skins?.length||0,bones,clips:(j.animations||[]).map((a,i)=>a.name||'animation_'+i)}
}
export function putAsset(bytes,base='modelo') {
  const info=glbInfo(bytes)
  const slug=base.replace(/\.glb$/i,'').replace(/[^\w-]/g,'-').slice(0,55)
  const name=(slug||'modelo')+'-'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.glb'
  const p=path.join(assets,name)
  if(!fs.existsSync(p))fs.writeFileSync(p,bytes,{flag:'wx'})
  else if(!fs.readFileSync(assetPath(name)).equals(bytes))throw Error('Conflicto en la biblioteca')
  return {file:name,...info}
}
export function library() {
  return fs.readdirSync(assets).filter(n=>names.test(n)).map(file=>{
    try{return {file,...glbInfo(fs.readFileSync(assetPath(file)))}}
    catch(e){return {file,error:e.message}}
  })
}
export function voicePath(name){
  if(typeof name!=='string'||!/^[\w-]{1,100}\.wav$/i.test(name))throw Error('Nombre WAV no válido')
  const file=path.join(assets,name),st=fs.lstatSync(file,{throwIfNoEntry:false})
  if(!st?.isFile()||st.size>48*1024*1024||!fs.lstatSync(assets).isDirectory())throw Error('Falta el WAV local o no está permitido')
  const fd=fs.openSync(file,'r'),header=Buffer.alloc(12)
  try{fs.readSync(fd,header,0,12,0)}finally{fs.closeSync(fd)}
  if(header.toString('ascii',0,4)!=='RIFF'||header.toString('ascii',8,12)!=='WAVE')throw Error('WAV no válido')
  return file
}
export function checkFiles(scene) {
  if(scene.voice)voicePath(scene.voice)
  for(const n of scene.objects) if(n.type==='glb') {
    const bytes=fs.readFileSync(assetPath(n.file)),info=glbInfo(bytes)
    validateGLBIK(scene,n,bytes)
    for(const k of scene.keys)if(k.id===n.id&&k.channel==='expression'&&!info.expressions.includes(k.name))throw Error('Expresión ausente: '+k.name)
    for (const e of scene.physics||[]) for (const r of [e,...e.colliders||[]])
      if(r.object===n.id && r.bone && !n.rig && !info.bones.includes(r.bone)) throw Error('Hueso de simulación ausente: '+r.bone)
    if(n.clip && !info.clips.includes(n.clip))throw Error('Clip ausente: '+n.clip)
    validateSequence(n.sequence,scene.frames,info.clips)
    if(n.rig&&(info.skins||info.clips.length))throw Error('La cadena requiere un GLB estático')
    for(const k of scene.keys)if(k.id===n.id && k.bone && !n.rig && !info.bones.includes(k.bone))throw Error('No existe el hueso '+k.bone)
  }
}
export function resource(url) {
  const f=new URL(url,'http://127.0.0.1').pathname
  let file
  if(f.startsWith('/asset/')) file=assetPath(f.slice(7))
  else if(f==='/'||f==='/index.html') file=path.join(root,'web/index.html')
  else if(f==='/offscreen.html') file=path.join(root,'web/offscreen.html')
  else if(/^\/web\/[\w-]+\.(js|css|svg)$/.test(f)||/^\/src\/(model|actor|rig|scene|stage|study|mesh-tools|physics|ik|sequence|art-design|art-analysis|ray|ray-geometry|ray-shaders)\.js$/.test(f))file=path.join(root,f)
  else if(/^\/three\/(build|examples\/jsm)\/[\w./-]+\.js$/.test(f)&&!f.includes('..'))file=path.join(root,'node_modules',f.slice(1))
  else return null
  const type={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.glb':'model/gltf-binary'}[path.extname(file)]
  return {body:fs.readFileSync(file),contentType:type}
}

