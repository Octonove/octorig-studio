// SPDX-License-Identifier: MIT
import {z} from 'zod'
import {read,edit} from './files.js'
import {meshData,meshEdges,meshApply,meshOps,meshStats} from './mesh-tools.js'

const id=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/)
const index=z.number().int().nonnegative()
const vector=z.tuple([z.number(),z.number(),z.number()])
const faces=z.array(index).min(1).max(32768)
const edges=z.array(z.tuple([index,index])).min(1).max(49152)
const operation=z.discriminatedUnion('op',[
  z.strictObject({op:z.literal('convert')}),
  z.strictObject({op:z.literal('move'),vertices:z.array(index).min(1).max(16384).optional(),edges:edges.optional(),faces:faces.optional(),delta:vector}),
  z.strictObject({op:z.literal('extrude'),faces,distance:z.number(),mode:z.enum(['individual','region']).optional(),inset:z.number().min(0).max(.95).optional()}),
  z.strictObject({op:z.literal('subdivide'),faces:faces.optional()}),
  z.strictObject({op:z.literal('bevel'),width:z.number().positive(),edges:edges.optional()}),
  z.strictObject({op:z.literal('mirror'),axis:z.enum(['x','y','z']),side:z.enum(['flip','positive','negative']).optional(),offset:z.number().optional()}),
  z.strictObject({op:z.literal('sculpt'),center:vector,direction:vector.optional(),radius:z.number().positive(),strength:z.number()}),
  z.strictObject({op:z.literal('boolean'),other:id,mode:z.enum(['union','difference','intersection']),hideOther:z.boolean().optional()})
])
export function installMesh(tool,launch) {
  tool('mesh_read','Inspecciona la malla nativa en reposo, con modificadores aplicados. Vértices XYZ locales, caras triangulares y aristas [a,b]. Índices desde 0. Solicita más páginas con offset.',{
    id,offset:index.optional(),limit:z.number().int().min(1).max(500).optional()
  },({id,offset=0,limit=80})=>{
    const {revision,scene}=read()
    const m=meshData(scene.objects.find(o=>o.id===id))
    const page=list=>list.slice(offset,offset+limit)
    return {revision,id,offset,...meshStats(m),points:page(m.v).map(p=>p.toArray()),triangles:page(m.f),
      segments:page([...meshEdges(m).values()]).map(e=>[e.a,e.b])}
  },true)
  tool('mesh_edit','Edita geometría local en un solo lote. move usa una selección. Extrusión y bisel en unidades locales. Mirror puede reflejar solo una mitad. Boolean opera sobre dos sólidos en sus transformaciones base y oculta el segundo salvo hideOther:false. Vuelve a leer índices tras cambiar topología.',{
    id,revision:z.number().int().positive(),steps:z.array(operation).min(1).max(128),dryRun:z.boolean().optional()
  },({id,revision,steps,dryRun=false})=>{
    const state=read()
    if(revision!==state.revision)throw Error('Conflicto de revisión. Vuelve a leer la malla.')
    const {scene}=state,node=scene.objects.find(o=>o.id===id)
    const hide=[]
    let m=meshData(node)
    for(const step of steps){
      m=meshApply(m,step,{node,scene})
      if(step.op==='boolean'&&step.hideOther!==false)hide.push(step.other)
    }
    const stats=meshStats(m)
    const next=edit(revision,meshOps(scene,node,m,hide),dryRun)
    return {id,saved:!dryRun,revision:next.revision,...stats}
  })
}
