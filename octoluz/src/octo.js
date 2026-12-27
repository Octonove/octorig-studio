import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {rigBody} from './body.js'
import {animateBody} from './motion.js'
import {randomUUID,createHash} from 'node:crypto'
import {data,assets,assetPath,putAsset,glbInfo} from './files.js'
const execute=promisify(execFile)
export const actionNames=['idle','wave','run','jump','punch','approach']
export function config() {
  const local=path.join(data,'octo.json')
  const cfg=fs.existsSync(local)?JSON.parse(fs.readFileSync(local,'utf8')):{}
  return {...cfg,tool:process.env.OCTORIG_BIN||cfg.tool}
}
function present(f){return !!f&&path.isAbsolute(f)&&fs.statSync(f,{throwIfNoEntry:false})?.isFile()}
export function capabilities(){
  const files=fs.readdirSync(assets)
  const voices=files.filter(w=>/^[\w-]{1,100}\.wav$/i.test(w)).map(wav=>{
    const cues=wav.replace(/\.wav$/i,'.json')
    return {wav,cues:files.includes(cues)?cues:undefined}
  })
  return {native:true,cli:present(config().tool),actions:actionNames,voices}
}
export async function run(args) {
  if(!['quality','compare','speech','from-image','lip-sync'].includes(args[0]))throw Error('Operación externa no permitida')
  const {tool}=config()
  if(!present(tool))throw Error('Indica la ruta absoluta de la CLI de OctoRig mediante OCTORIG_BIN')
  try{
    const {stdout}=await execute(tool,args,{cwd:data,timeout:1800000,windowsHide:true,maxBuffer:4*1024*1024,env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',DO_NOT_TRACK:'1',TRANSFORMERS_OFFLINE:'1'}})
    return parseReport(stdout)
  } catch(e) {throw Error('OctoRig: '+(e.stderr||e.stdout||e.message).slice(-1000))}
}
// El backend imprime los nombres de las fases antes del objeto JSON final.
export function parseReport(stdout) {
  const clean=stdout.replace(/^\uFEFF/,'').trim()
  try{return JSON.parse(clean)}catch{}
  for(const match of clean.matchAll(/^\{/gm)) {
    try{return JSON.parse(clean.slice(match.index))}catch{}
  }
  throw Error('OctoRig no devolvió un informe JSON completo')
}

export function attribute(b,j,i) {
  const a=j.accessors[i], v=j.bufferViews[a.bufferView], size=({5121:1,5123:2,5126:4})[a.componentType]
  const n=({SCALAR:1,VEC3:3,VEC4:4})[a.type], stride=v?.byteStride??size*n, start=(v?.byteOffset??0)+(a.byteOffset??0)+28+b.readUInt32LE(12)
  if(!size||!n||!v||a.sparse||!Number.isSafeInteger(a.count)||a.count<1||stride<size*n||!Number.isSafeInteger(stride)||!Number.isSafeInteger(start)||start<0||start+stride*(a.count-1)+size*n>b.length)throw Error('Atributo GLB no admitido')
  const get=(k,c=0)=>{
    const p=start+stride*k+c*size
    if(size===4)return b.readFloatLE(p)
    const v=b.readUIntLE(p,size)
    return a.normalized?v/(size===2?65535:255):v
  }
  return {count:a.count,get}
}
export function audit(b){
  const info=glbInfo(b),j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  let vertices=0,triangles=0,weighted=0,maxError=0
  const issues=[]
  for(const p of j.meshes.flatMap(m=>m.primitives)){
    const n=j.accessors[p.attributes.POSITION].count
    vertices+=n
    if((p.mode??4)===4)triangles+=(p.indices===undefined?n:j.accessors[p.indices].count)/3
    if(p.attributes.WEIGHTS_0===undefined)continue
    const w=attribute(b,j,p.attributes.WEIGHTS_0),idx=attribute(b,j,p.attributes.JOINTS_0)
    if(w.count!==n||idx.count!==n){issues.push('Conteo de influencias inválido');continue}
    let bad=0
    for(let i=0;i<n;i++){
      let total=0
      for(let k=0;k<4;k++){
        const v=w.get(i,k),id=idx.get(i,k)
        if(!(v>=0&&v<=1&&Number.isInteger(id)&&id>=0&&id<info.bones.length))bad++
        total+=v
      }
      maxError=Math.max(maxError,Math.abs(1-total))
    }
    weighted+=n
    if(bad)issues.push(bad+' influencias inválidas')
  }
  if(!(maxError<.0002))issues.push('Pesos sin normalizar')
  const durations=(j.animations??[]).map((a,i)=>({name:info.clips[i],seconds:a.samplers.reduce((t,s)=>{
    const acc=attribute(b,j,s.input)
    return Math.max(t,acc.get(acc.count-1))
  },0)}))
  return {valid:!issues.length,issues,vertices,triangles,weighted,maxError,bones:info.bones.length,clips:info.clips,durations,expressions:info.expressions,bytes:b.length}
}
export function inspect(file){return audit(fs.readFileSync(assetPath(file)))}
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
export async function prepareRig(params,progress=()=>{}){
  if(params.task==='doctor')return capabilities()
  const b=fs.readFileSync(assetPath(params.file)),original=audit(b)
  if(!original.valid)throw Error(original.issues.join(', '))
  if(params.task==='animate'){
    const {bytes,report}=animateBody(b,{actions:params.actions})
    return {asset:putAsset(bytes,'movimiento'),motion:report}
  }
  if(original.bones||original.clips.length)throw Error('Se necesita un GLB estático y sin clips')
  if(params.task==='prepare')return {original,asset:putAsset(b,'base')}
  if(!['build','skeleton'].includes(params.task))throw Error('Fase desconocida')
  progress(0,2,'Ajustando el cuerpo')
  const {bytes,report}=await rigBody(b,{height:params.height??2.1,up:params.up,front:params.front})
  progress(1,2,'Comprobando la piel')
  const validation=audit(bytes)
  if(!validation.valid||validation.weighted!==original.vertices)throw Error('La piel no superó la validación')
  const job=randomUUID(),dir=path.join(data,'octo',job)
  fs.mkdirSync(dir,{recursive:true})
  const state={job,source:params.file,original,sourceHash:digest(b),sha256:digest(bytes),status:'skeleton_ready',validation,height:report.height,input:report.input,pose:report.pose,hands:report.hands,transform:report.transform,created:new Date().toISOString()}
  fs.writeFileSync(path.join(dir,'rig.glb'),bytes,{flag:'wx'})
  fs.writeFileSync(path.join(dir,'ajuste.json'),JSON.stringify(report,null,2),{flag:'wx'})
  fs.writeFileSync(path.join(dir,'job.json'),JSON.stringify(state,null,2),{flag:'wx'})
  progress(2,2,'Propuesta lista para revisar')
  return state
}

