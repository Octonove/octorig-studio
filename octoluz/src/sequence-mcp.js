import {z} from 'zod'
import {read,edit} from './files.js'

export function installSequence(tool,launch){
  const frame=z.number().int().min(0).max(3600)
  const item=z.strictObject({
    clip:z.string().min(1).max(160),start:frame,fade:frame.optional(),
    speed:z.number().min(.01).max(8).optional(),offset:z.number().min(0).max(3600).optional(),loop:z.boolean().optional()
  })
  tool('animation_sequence','Secuencia de clips de un GLB. Consulta asset_list. start y fade son fotogramas de inicio y fundido de entrada. Empieza en 0 sin fundido. offset en segundos, speed multiplica el ritmo, loop false mantiene la pose final. [] vuelve al clip único.',{
    id:z.string().min(1).max(48),revision:z.number().int().positive(),sequence:z.array(item).max(64),dryRun:z.boolean().optional()
  },({id,revision,sequence,dryRun=false})=>{
    const state=read()
    if(revision!==state.revision)throw Error('Revisión obsoleta. Vuelve a leer la escena.')
    const node=state.scene.objects.find(o=>o.id===id)
    if(node?.type!=='glb')throw Error('Selecciona un modelo GLB de la escena')
    const next=edit(revision,[{op:'set',id,patch:{sequence:sequence.length?sequence:null}}],dryRun)
    return {revision:next.revision,saved:!dryRun,id,sequence,clip:node.clip,fps:next.scene.fps,frames:next.scene.frames}
  })
}
