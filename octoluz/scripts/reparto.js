// SPDX-License-Identifier: MIT
// Cliente MCP por lotes. Conserva las propuestas en disco y exige la huella
// revisada de cada esqueleto antes de añadir acciones y diálogo.
import fs from 'node:fs'
import path from 'node:path'
import {assistant,closeBridge} from '../src/bridge.js'
import {assets} from '../src/files.js'

const [fase,entrada,destino,...filtro]=process.argv.slice(2)
if(!['preparar','animar','rostro'].includes(fase)||!entrada||!destino)
  throw Error('Uso: node scripts/reparto.js preparar|animar|rostro lista.json directorio [slug ...]')
const json=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const escribir=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2),{flag:'wx'})
const filas=json(entrada)
if(!Array.isArray(filas)||!filas.length||filas.length>150||filas.some(r=>!/^[a-z0-9_-]{1,60}$/i.test(r.slug))||
  new Set(filas.map(r=>r.slug.toLowerCase())).size!==filas.length)throw Error('Revisa la lista y sus identificadores')
if(filtro.some(id=>!filas.some(r=>r.slug===id)))throw Error('Identificador desconocido')
async function pedir(name,args){
  const first=await assistant({name,args})
  if(first.status!=='rendering')return first
  for(let i=0;i<1200;i++){
    await new Promise(resolve=>setTimeout(resolve,250))
    const status=await assistant({name:'job_status',args:{job:first.job}})
    if(status.status==='done')return status.result
    if(status.status!=='rendering')throw Error(status.error||'Interrumpido')
  }
  throw Error('Tiempo agotado')
}
async function procesar(r){
  const d=path.join(destino,r.slug)
  fs.mkdirSync(d,{recursive:true})
  const get=nombre=>json(path.join(d,nombre+'.json'))
  const save=(nombre,obj)=>escribir(path.join(d,nombre+'.json'),obj)
  if(fase==='preparar'){
    if(fs.existsSync(path.join(d,'propuesta.json')))throw Error('Ya hay una propuesta')
    const body=await pedir('octorig_prepare',{task:'build',file:r.file,height:r.height,up:r.up,front:r.front})
    const {imageData,image,...proof}=await pedir('octorig_review',{job:body.job})
    if(!proof.metrics.ok||body.sha256!==proof.sha256)throw Error('Revisar esqueleto')
    fs.writeFileSync(path.join(d,'esqueleto.png'),Buffer.from(imageData.split(',')[1],'base64'),{flag:'wx'})
    save('propuesta',{body,proof})
    return proof.sha256
  }
  const {body,proof}=get('propuesta')
  if(body.source!==r.file||proof.sha256!==r.sha256)throw Error('Comprueba la lámina y añade su sha256 a la fila')
  if(fase==='animar'){
    const {job,review,sha256}=proof
    const a=await pedir('octorig_skin',{job,review,sha256,observations:r.observations,
      actions:r.actions??['idle','wave','run','jump','punch','approach']})
    if(!a.animation?.file)throw Error('Falta el GLB animado')
    save('acciones',a)
    return a.animation.file
  }
  const file=get('acciones').animation.file
  const {imageData,maskData,...detection}=await pedir('octorig_detect',{file,semantic:true})
  if(!imageData)throw Error('Falta la proyección facial')
  const dir=fs.mkdtempSync(path.join(d,'cara-'))
  fs.writeFileSync(path.join(dir,'rasgos.png'),Buffer.from(imageData.split(',')[1],'base64'),{flag:'wx'})
  if(maskData)fs.writeFileSync(path.join(dir,'segmentacion.png'),Buffer.from(maskData.split(',')[1],'base64'),{flag:'wx'})
  escribir(path.join(dir,'deteccion.json'),detection)
  if(!detection.ok||detection.method!=='auto')throw Error(detection.issues.join(' ')||'Se requiere detección automática')
  const result=await pedir('octorig_face',{file,wav:r.wav,cues:r.cues,fps:r.fps??24,duration:r.duration,profile:'auto'})
  if(result.report.detection.method!=='auto'||JSON.stringify(result.report.profile)!==JSON.stringify(detection.profile))
    throw Error('El perfil no coincide con la vista previa')
  if(!fs.existsSync(path.join(assets,result.asset.file)))throw Error('Falta el modelo final')
  escribir(path.join(dir,'resultado.json'),result)
  return [path.basename(dir),result.asset.file,result.report.profile.mode,result.report.duration].join(' ')
}
try{
  for(const r of filas){
    if(filtro.length&&!filtro.includes(r.slug))continue
    try{console.log(r.slug,await procesar(r))}catch(e){console.error(r.slug,e.message);process.exitCode=1}
  }
}finally{await closeBridge()}

