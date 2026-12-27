import {z} from 'zod'
import {read,edit,checkFiles} from './files.js'
import {browser,virtualPage} from './render.js'
import {updateIK} from './ik.js'

// Se reutiliza el visor aislado para que los clips, los deltas y los padres
// animados den exactamente las mismas coordenadas que en el estudio.
async function inspect({id,frame=0}){
  const {revision,scene}=read()
  if(!scene.objects.some(n=>n.id===id)||frame>scene.frames)throw Error('Objeto o fotograma no válido')
  checkFiles(scene)
  const app=await browser()
  try{
    const page=await virtualPage(app)
    await page.goto('http://octoluz.local/offscreen.html')
    const chains=await page.evaluate(async({scene,id,frame})=>{
      const {build,device}=await import('/src/stage.js')
      const {detectIK,describeIK}=await import('/src/ik.js')
      const stage=await build(scene,device(document.querySelector('canvas')))
      try{
        stage.pose(frame)
        const members=stage.bones.get(id),items=detectIK(members)
        const rig=scene.objects.find(n=>n.id===id).rig
        if(rig)for(let i=0;i<rig.count-2;i++)items.push({chain:['J'+i,'J'+(i+1),'J'+(i+2)]})
        for(const c of scene.ik||[])if(c.id===id&&!items.some(x=>x.chain[2]===c.chain[2]))items.push({chain:c.chain})
        return items.map(({chain,label,arm})=>({chain,label,...describeIK(members,chain,arm)}))
      }finally{stage.dispose()}
    },{scene,id,frame})
    return {revision,id,frame,units:'Metros en coordenadas de mundo',chains,ik:(scene.ik||[]).filter(c=>c.id===id)}
  }finally{await app.close()}
}
const coord=z.number().min(-10000).max(10000)
const point=z.tuple([coord,coord,coord])
const id=z.string().min(1).max(48)
const frame=z.number().int().min(0).max(3600)
const bone=z.string().min(1).max(160)
export function installIK(tool,launch){
  tool('ik_inspect','Mide brazos y piernas en el fotograma de escena, incluida la pose animada. Devuelve chain, objetivo, polo sugerido y alcance en metros de mundo.',{id,frame:frame.optional()},inspect,true)
  tool('ik_key','Fija una clave de dos huesos con la cadena de ik_inspect, target y pole de mundo. weight 0 conserva la animación original, 1 alcanza el objetivo. remove elimina solo esta clave.',{
    revision:z.number().int().positive(),id,chain:z.tuple([bone,bone,bone]),frame,target:point.optional(),pole:point.optional(),
    weight:z.number().min(0).max(1).optional(),ease:z.enum(['smooth','linear','step']).optional(),remove:z.boolean().optional(),dryRun:z.boolean().optional()
  },({revision,id,chain,frame,target,pole,weight=1,ease='smooth',remove=false,dryRun=false})=>{
    const state=read()
    if(revision!==state.revision)throw Error('Revisión obsoleta. Vuelve a leer la escena.')
    if(!remove&&(!target||!pole))throw Error('Indica target y pole con los valores de ik_inspect.')
    if(remove&&!state.scene.ik?.some(c=>c.id===id&&c.chain.every((v,i)=>v===chain[i])&&c.keys.some(k=>k.frame===frame)))throw Error('No existe esa clave IK')
    const constraints=updateIK(state.scene.ik,id,chain,{frame,target,pole,weight,ease},remove)
    const result=edit(revision,[{op:'ik',constraints}],dryRun)
    return {revision:result.revision,saved:!dryRun,ik:constraints.filter(c=>c.id===id)}
  })
}
