import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {z} from 'zod'
import {meshData,meshApply,meshOps,meshStats,meshEdges} from '../src/mesh-tools.js'
import {change,fresh} from '../src/scene.js'
import {geometry} from '../src/model.js'

const box=meshData({type:'box'})
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' ≠ '+expected)
function volume(m,expected){
  const stats=meshStats(m)
  assert.ok(stats.closed,'Aristas irregulares: '+stats.irregularEdges)
  close(stats.volume,expected)
}
function sceneOf(...nodes) {
  // El preset vacío incorpora las tres luces del estudio.
  return change({...fresh('empty'),objects:[]},nodes.map(node=>({op:'add',node})))
}
const a={id:'a',type:'box'}
const b={id:'b',type:'box',position:[.5,0,0]}
function bool(mode,other=b,extra=[]) {
  const scene=sceneOf(a,other,...extra)
  return meshApply(box,{op:'boolean',mode,other:'b'},{scene,node:scene.objects[0]})
}
test('Soldadura de costuras y volumen de las primitivas cerradas',()=>{
  assert.equal(box.v.length,8)
  volume(box,1)
  for(const type of ['sphere','cylinder','cone','torus','capsule','extrude'])assert.ok(meshStats(meshData({type})).closed,type)
})
test('Movimiento por vértice, arista o cara sin arrastrar el pivote',()=>{
  const delta=[.25,0,0]
  for(const [field,selection,n] of [['vertices',[0],1],['edges',[box.f[0].slice(0,2)],2],['faces',[0,1],4]]){
    const m=meshApply(box,{op:'move',[field]:selection,delta})
    assert.equal(m.v.filter((v,i)=>!v.equals(box.v[i])).length,n)
    const scene=sceneOf(a)
    const result=change(scene,meshOps(scene,a,m))
    const g=geometry(result.objects[0])
    close(g.attributes.position.getX(0),m.v[m.f[0][0]].x)
    g.dispose()
  }
  volume(box,1)
})
test('Extrusiones y subdivisión parcial cierran la frontera de la región',()=>{
  const region=meshApply(box,{op:'extrude',distance:.25,faces:[0,1]})
  volume(region,1.25)
  const individual=meshApply(box,{op:'extrude',mode:'individual',distance:.25,faces:[0,1],inset:.2})
  volume(individual,1+.25*(1+.8+.64)/3)
  assert.ok(individual.f.length>region.f.length)
  volume(meshApply(box,{op:'subdivide',faces:[0]}),1)
  volume(meshApply(box,{op:'subdivide'}),1)
})
test('El bisel de una arista reduce el volumen en ancho². La brocha usa caída radial.',()=>{
  const e=[...meshEdges(box).values()].find(e=>box.v[e.a].distanceTo(box.v[e.b])===1)
  volume(meshApply(box,{op:'bevel',width:.1,edges:[[e.a,e.b]]}),.99)
  const all=meshApply(box,{op:'bevel',width:.05})
  assert.ok(meshStats(all).closed&&meshStats(all).volume<.99)
  const m=meshApply(box,{op:'sculpt',center:box.v[0].toArray(),radius:.4,direction:[0,0,2],strength:.1})
  close(m.v[0].z,box.v[0].z+.1)
  assert.deepEqual(m.v.slice(1),box.v.slice(1))
})
test('Simetría completa y por mitad, con soldadura del corte',()=>{
  volume(meshApply(box,{op:'mirror',axis:'x'}),1)
  volume(meshApply(box,{op:'mirror',axis:'y',side:'positive',offset:.1}),.8)
})
test('BSP con caras coplanarias, cavidad, dos cuerpos y padres transformados',()=>{
  volume(bool('union'),1.5)
  volume(bool('difference'),.5)
  volume(bool('intersection'),.5)
  volume(bool('union',{...b,position:[1,0,0]}),2)
  volume(bool('difference',{...b,position:[0,0,0],scale:[.5,.5,.5]}),.875)
  volume(bool('union',{...b,position:[2,0,0]}),2)
  volume(bool('intersection',{...b,position:[0,0,0],parent:'grp'},[{id:'grp',type:'group',position:[.4,0,0]}]),.6)
  volume(bool('intersection',{...b,position:[0,0,0],rotation:[0,45,0]}),2*(Math.SQRT2-1))
  const cutter={id:'b',type:'cylinder',params:{radius:.2,height:2,segments:16}}
  volume(bool('difference',cutter),1-8*.2*.2*Math.sin(Math.PI/8))
})
test('Rechaza selección inexistente, sólido abierto, resultado vacío y exceso de complejidad',()=>{
  for(const step of [{op:'move',vertices:[10],delta:[1,0,0]},{op:'move',edges:[[0,999]],delta:[1,0,0]},
    {op:'move',faces:[0],delta:[Infinity,0,0]},{op:'extrude',faces:[],distance:1},
    {op:'sculpt',center:[0,0,0],radius:-1,strength:1},{op:'bevel',width:1e6},{op:'mirror',axis:'w'}])
    assert.throws(()=>meshApply(box,step))
  assert.throws(()=>bool('intersection',{...b,position:[2,0,0]}),/vacío/)
  assert.throws(()=>bool('union',{id:'b',type:'lathe'}),/cerrado/)
  assert.throws(()=>meshApply(meshData({type:'sphere',params:{segments:112}}),{op:'subdivide'}),/Excede/)
})
test('MCP de malla conserva material, claves y objeto, admite simulación, conflicto y deshacer',async()=>{
  process.env.OCTOLUZ_HOME=mkdtempSync(path.join(process.env.OCTOLUZ_TEST_DIR||tmpdir(),'octoluz-mesh-'))
  const files=await import('../src/files.js')
  const {installMesh}=await import('../src/mesh-mcp.js')
  const tools={}
  installMesh((name,_,schema,fn)=>tools[name]=args=>fn(z.object(schema).parse(args)))
  files.init()
  const original=files.edit(1,[{op:'load',scene:sceneOf(a,b)},{op:'key',id:'a',frame:0,channel:'position',value:[0,1,0]}])
  const sample=tools.mesh_read({id:'a',limit:2})
  assert.equal(sample.points.length,2)
  const args={id:'a',revision:2,steps:[{op:'boolean',mode:'difference',other:'b'},{op:'subdivide'}]}
  close(tools.mesh_edit({...args,dryRun:true}).volume,.5)
  assert.equal(files.read().revision,2)
  assert.throws(()=>tools.mesh_edit({...args,steps:[...args.steps,{op:'move',vertices:[12000],delta:[1,0,0]}]}))
  assert.equal(files.read().revision,2)
  assert.equal(tools.mesh_edit(args).revision,3)
  const after=files.read().scene
  assert.deepEqual(after.keys,original.scene.keys)
  assert.deepEqual(after.objects[0].material,original.scene.objects[0].material)
  assert.equal(after.objects[0].type,'mesh')
  assert.equal(after.objects[1].visible,false)
  assert.throws(()=>tools.mesh_edit(args),/revisión/)
  assert.deepEqual(files.edit(3,[{op:'undo'}]).scene,original.scene)
})
