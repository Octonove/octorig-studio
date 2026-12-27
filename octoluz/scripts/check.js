import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {root,glbInfo} from '../src/files.js'
const home=fs.mkdtempSync(path.join(process.env.OCTOLUZ_TEST_DIR||tmpdir(),'octoluz-check-'))
const stream=new StdioClientTransport({command:process.execPath,args:[path.join(root,'mcp.js')],env:{...process.env,OCTOLUZ_HOME:home,OCTOLUZ_TOOLS:'all'}})
const c=new Client({name:'prueba-octoluz',version:'1.0.0'})
const call=async(name,args={},fail=false)=>{
  const result=await c.callTool({name,arguments:args},undefined,{timeout:150000})
  assert.equal(!!result.isError,fail,result.content[0].text.slice(0,400))
  if(name==='render_preview'&&!fail)assert.equal(result.content[1].type,'image')
  return JSON.parse(result.content[0].text)
}
try{
  await c.connect(stream)
  const {tools}=await c.listTools()
  console.log('Herramientas',tools.map(t=>t.name))
  const required='scene_help scene_read scene_edit asset_list octorig_inspect octorig_prepare octorig_history octorig_review octorig_skin render_preview light_study scene_export job_status octorig_lab octorig_quality octorig_compare octorig_retarget octorig_motion_profile octorig_lip_sync octorig_detect octorig_face octorig_speech octorig_from_image mesh_read mesh_edit physics_help ik_inspect ik_key art_direct art_review art_apply art_render cinema_render art_frame octorig_weights animation_sequence octorig_actuar'.split(' ')
  assert.equal(new Set(tools.map(t=>t.name)).size,tools.length)
  for(const name of required)assert(tools.some(t=>t.name===name),'Falta '+name)
  const s=await call('scene_read')
  assert.equal(s.revision,1)
  await call('scene_help')
  await call('scene_edit',{revision:1,ops:[{op:'light',style:'luna'}]})
  await call('scene_edit',{revision:1,ops:[{op:'new',preset:'empty'}]},true)
  await call('scene_edit',{revision:2,ops:[{op:'undo'}]})
  const scene=await call('scene_read',{frame:24})
  assert.equal(scene.world.color,s.world.color)
  console.log('Edición concurrente y deshacer correctos')
  if(!process.argv.includes('--no-render')){
    const lights=await call('light_study',{revision:3,frame:24})
    assert.equal(lights.meter.length,4)
    assert(new Set(lights.meter.map(m=>m.p90)).size>1)
    console.log('Comparativa de luz',lights.file)
    const png=await call('render_preview',{revision:3,frame:24,ops:[{op:'light',style:'ocaso'}],width:864,height:576})
    assert.equal((await call('scene_read')).revision,3)
    assert(png.meter.p90>.05)
    console.log('Variante sin guardar',png)
    const {job}=await call('scene_export',{revision:3,kind:'glb'})
    let result
    for(let i=0;i<120;i++){
      await new Promise(resolve=>setTimeout(resolve,500))
      result=await call('job_status',{job})
      if(result.status!=='rendering')break
    }
    assert.equal(result.status,'done',JSON.stringify(result))
    const b=fs.readFileSync(result.result.file)
    const info=glbInfo(b)
    assert.equal(info.bones.length,16)
    assert.equal(info.clips[0],'OctoLuz')
    console.log('GLB animado',info)
    const lib=await call('asset_list')
    fs.copyFileSync(result.result.file,path.join(lib.folder,'faro.glb'),fs.constants.COPYFILE_EXCL)
    assert(lib.octoRig.native)
    {
      const report=await call('octorig_inspect',{file:'faro.glb'})
      assert(report.valid)
      console.log('OctoRig',report)
    }
    await call('scene_edit',{revision:3,ops:[{op:'new',preset:'empty'},{op:'add',node:{id:'faro',type:'glb',file:'faro.glb',clip:'OctoLuz'}}]})
    const again=await call('render_preview',{frame:24,width:864,height:576})
    assert(again.meter.p90>.12)
    console.log('Reimportado',again)
    const ray=await call('cinema_render',{revision:4,width:320,height:200,frame:22,samples:4,bounces:2})
    for(let i=0;i<120;i++){
      await new Promise(resolve=>setTimeout(resolve,500))
      result=await call('job_status',{job:ray.job})
      if(result.status!=='rendering')break
    }
    assert.equal(result.status,'done',JSON.stringify(result))
    assert(result.result.meter.p90>.05)
    assert(result.result.report.triangles>10)
    console.log('OctoLuz Ray',result.result.report)
  }
  const latest=await call('scene_read')
  const block=await call('scene_edit',{revision:latest.revision,ops:[
    {op:'new',preset:'empty'},
    {op:'add',node:{id:'silla',type:'box',position:[0,1,0],params:{width:2,height:2,depth:2}}},
    {op:'add',node:{id:'corte',type:'cylinder',position:[0,1,0],params:{radius:.5,height:3,segments:16}}}
  ]})
  const m=await call('mesh_read',{id:'silla'})
  assert.equal(m.volume,8)
  const cut=await call('mesh_edit',{revision:block.revision,id:'silla',steps:[{op:'boolean',other:'corte',mode:'difference'}]})
  assert(cut.closed&&cut.volume>6.4&&cut.volume<6.6)
  const sculpt=await call('mesh_edit',{revision:cut.revision,id:'silla',steps:[{op:'subdivide'},{op:'sculpt',center:[1,1,1],radius:.8,strength:.1}]})
  assert(sculpt.faces>cut.faces);assert.notEqual(sculpt.volume,cut.volume)
  const demo=(await call('physics_help')).prueba
  const sim=await call('scene_edit',{revision:sculpt.revision,ops:demo})
  assert.equal((await call('scene_read')).physics.length,3)
  await call('art_apply',{id:'11111111-1111-4111-8111-111111111111',revision:sim.revision},true)
  console.log('OK',home)
} finally {await c.close()}

