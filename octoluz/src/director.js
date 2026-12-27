import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {z} from 'zod'
import {checkFiles,edit,read,assetPath,data} from './files.js'
import {validate} from './scene.js'
import {generateBase,interpret} from './art-design.js'
import {browser,virtualPage,render} from './render.js'
const home=path.join(data,'director')
const uid=z.string().uuid()
const revision=z.number().int().positive()
const stamp=s=>{
  const hash=createHash('sha256').update(JSON.stringify(s))
  for(const name of new Set(s.objects.filter(n=>n.file).map(n=>n.file)))hash.update(fs.readFileSync(assetPath(name)))
  return hash.digest('hex')
}
export function openDraft(id){
  const dir=path.join(home,uid.parse(id))
  const report=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'))
  const scene=validate(JSON.parse(fs.readFileSync(path.join(dir,'scene.json'),'utf8')))
  checkFiles(scene)
  if(stamp(scene)!==report.digest)throw Error('El borrador o sus recursos han cambiado. Genera un nuevo plano.')
  return {scene,report,image:path.join(dir,'lamina.png')}
}
export function applyDraft({id,revision}){
  const {scene,report}=openDraft(id)
  if(!report.passed||report.revision!==revision)throw Error('La propuesta debe superar la revisión y corresponder al proyecto actual')
  return {revision:edit(revision,[{op:'load',scene}]).revision,subject:report.subject,id}
}
export async function plan(a,progress=()=>{}){
  const original=read()
  if(original.revision!==a.revision)throw Error('Revisión obsoleta')
  if(!!a.subject===!!a.file)throw Error('Selecciona un sujeto o un GLB')
  const brief=interpret({...a,subject:a.subject||'protagonista',aspect:a.aspect??16/9})
  const base=generateBase(brief,original.scene)
  checkFiles(base)
  progress(1,3,'Midiendo el sujeto')
  const app=await browser()
  try{
    const page=await virtualPage(app)
    await page.goto('http://octoluz.local/offscreen.html')
    progress(2,3,'Comparando encuadres y luz')
    const {scene,report,image}=await page.evaluate(async({base,brief})=>{
      const {direct}=await import('/src/art-analysis.js')
      return direct(base,brief)
    },{base,brief})
    validate(scene);checkFiles(scene)
    const id=randomUUID(),dir=path.join(home,id)
    fs.mkdirSync(dir,{recursive:true})
    const write=(f,v)=>fs.writeFileSync(path.join(dir,f),v,{flag:'wx'})
    const {attempts,bounds,...metrics}=report
    const status={id,revision:a.revision,subject:brief.subject,...metrics,framesTotal:scene.frames,fps:scene.fps}
    write('scene.json',JSON.stringify(scene))
    write('lamina.png',Buffer.from(image.split(',')[1],'base64'))
    write('report.json',JSON.stringify({...status,attempts,bounds,brief,digest:stamp(scene)},null,2))
    progress(3,3,'Lámina terminada')
    if(a.apply&&status.passed)status.applied=applyDraft(status)
    return status
  }finally{await app.close()}
}
export function installDirector(tool,launch){
  tool('art_direct','Dirige un GLB de biblioteca (crea escenario) o un sujeto de escena (conserva objetos). Evalúa y corrige encuadre y luz. Revisa con art_review. apply guarda solo si supera la evaluación.',{
    revision,subject:z.string().max(48).optional(),file:z.string().max(110).optional(),clip:z.string().max(160).optional(),
    style:z.enum(['auto','forge','moon','dawn']).optional(),shot:z.enum(['full','medium','portrait']).optional(),
    movement:z.enum(['still','dolly','arc']).optional(),intent:z.string().max(400).optional(),title:z.string().min(1).max(80).optional(),
    aspect:z.number().min(.56).max(2.4).optional(),fps:z.number().int().min(1).max(120).optional(),frames:z.number().int().min(4).max(3600).optional(),
    azimuth:z.number().min(-180).max(180).optional(),apply:z.boolean().optional()
  },a=>launch(progress=>plan(a,progress)))
  tool('art_review','Obtén la comparación PNG, puntuaciones y, opcionalmente, todas las medidas por muestra.',{id:uid,full:z.boolean().optional()},({id,full})=>{
    const {report,image}=openDraft(id)
    const {attempts,bounds,...rest}=report
    return [{type:'text',text:JSON.stringify({...rest,image,attempts:full?attempts:attempts.map(t=>({style:t.style,score:t.score,passed:t.passed}))})},
      {type:'image',mimeType:'image/png',data:fs.readFileSync(image).toString('base64')}]
  },true)
  tool('art_apply','Aplica un plano validado como nueva revisión. Permite deshacer.',{id:uid,revision},applyDraft)
  const px=z.number().int().min(64).max(4096).optional()
  tool('art_render','Renderiza una propuesta guardada sin cambiar el proyecto activo. Mantén la proporción del análisis.',{id:uid,kind:z.enum(['png','mp4','glb']),width:px,height:px,frame:z.number().int().min(0).optional(),end:z.number().int().min(0).optional()},a=>{
    const {scene,report}=openDraft(a.id)
    const width=a.width||1280,height=a.height||2*Math.round(width/report.brief.aspect/2)
    return launch(p=>render(scene,{...a,width,height},p))
  })
}
