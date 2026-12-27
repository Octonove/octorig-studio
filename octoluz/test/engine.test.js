import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {change,fresh,validate,sample,tracksOf} from '../src/scene.js'
import {bindChain} from '../src/rig.js'
import {geometry} from '../src/model.js'
process.env.OCTOLUZ_HOME=mkdtempSync(path.join(process.env.OCTOLUZ_TEST_DIR||tmpdir(),'octoluz-test-'))
const files=await import('../src/files.js')
files.init()
test('Una operación inválida anula todo el lote y se conserva la revisión',()=>{
  const orig=files.read()
  assert.throws(()=>files.edit(1,[{op:'light',style:'luna'},{op:'add',node:{id:'nova',type:'box'}}]),/duplicado/)
  assert.deepEqual(files.read(),orig)
  const dry=files.edit(1,[{op:'light',style:'ocaso'}],true)
  assert(dry.preview);assert.notEqual(dry.scene.world.color,orig.scene.world.color)
  assert.deepEqual(files.read(),orig)
})
test('Revisión obsoleta, deshacer, rehacer y bifurcar',()=>{
  const original=files.read()
  const a=files.edit(1,[{op:'light',style:'luna'}])
  assert.throws(()=>files.edit(1,[{op:'light',style:'ocaso'}]),/Conflicto/)
  assert.deepEqual(files.edit(2,[{op:'undo'}]).scene,original.scene)
  assert.deepEqual(files.edit(3,[{op:'redo'}]).scene,a.scene)
  files.edit(4,[{op:'undo'}])
  files.edit(5,[{op:'new',preset:'empty'}])
  assert.throws(()=>files.edit(6,[{op:'redo'}]),/Sin cambios/)
  assert.deepEqual(files.read(2),a)
})
test('Los perfiles de ejemplo se pueden cargar y tienen pistas evaluables',()=>{
  for(const f of readdirSync(path.join(files.root,'examples')).filter(f=>f.endsWith('.json'))){
    const s=validate(JSON.parse(readFileSync(path.join(files.root,'examples',f))))
    assert(tracksOf(s).length>0)
    for(const t of tracksOf(s))assert.deepEqual(sample(t,t[0].frame),t[0].value)
  }
})
test('Claves escalares y vectores, reemplazo de una clave y límites temporales',()=>{
  const key={op:'key',id:'camera',channel:'fov',frame:0,value:20,ease:'linear'}
  const s=change(fresh('empty'),[key,{...key,frame:48,value:42},{...key,frame:48,value:60}])
  assert.equal(s.keys.length,2)
  assert.equal(sample(s.keys,24),40)
  assert.equal(sample(s.keys,95),60)
  s.keys[0].ease='step'
  assert.equal(sample(s.keys,47),20)
  assert.throws(()=>change(s,[{...key,frame:97}]))
  assert.throws(()=>change(s,[{...key,id:'key',channel:'scale',value:[1,1,-1]}]))
  assert.throws(()=>change(s,[{op:'settings',patch:{frames:40}}]))
})
test('Grupos sin ciclos y huesos existentes',()=>{
  const s=fresh()
  assert.throws(()=>change(s,[{op:'set',id:'base',patch:{parent:'base'}}]),/circular/)
  assert.throws(()=>change(s,[{op:'key',id:'nova',channel:'rotation',bone:'Nada',frame:0,value:[0,0,0]}]),/Hueso/)
  assert.throws(()=>change(s,[{op:'world',patch:{exposure:Infinity}}]))
  assert.throws(()=>change(s,[{op:'set',id:'nova',patch:JSON.parse('{"__proto__":{}}')}]))
})
test('El enlace de cadena conserva el reposo, mezcla pesos y deforma la punta',()=>{
  const root=new T.Group()
  const g=geometry({type:'cylinder',params:{height:3},rig:{axis:'y',count:5}})
  root.add(new T.Mesh(g,new T.MeshBasicMaterial()))
  const bones=bindChain(root,{axis:'y',count:5})
  const mesh=root.children.find(c=>c.isSkinnedMesh)
  root.updateMatrixWorld(true)
  const p=new T.Vector3(),a=mesh.geometry.attributes
  let mixed=false
  for(let i=0;i<a.position.count;i++){
    const v=p.fromBufferAttribute(a.position,i).clone()
    assert(v.distanceTo(mesh.getVertexPosition(i,p))<.00001)
    assert(Math.abs(a.skinWeight.getX(i)+a.skinWeight.getY(i)-1)<1e-6)
    if(a.skinWeight.getY(i)>.1)mixed=true
  }
  assert(mixed)
  const before=mesh.getVertexPosition(0,p).clone()
  bones[2].rotation.z=.73;root.updateMatrixWorld(true)
  assert(before.distanceTo(mesh.getVertexPosition(0,p))>.2)
})
test('El torno estriado comparte normales en la costura y conserva el perfil',()=>{
  const s=JSON.parse(readFileSync(path.join(files.root,'examples','Ceramica.octoluz.json')))
  const node=s.objects.find(n=>n.id==='ceramic')
  const g=geometry(node), normal=g.attributes.normal
  const end=node.params.profile.length*node.params.segments
  for(let k=0;k<node.params.profile.length;k++)assert.deepEqual(new T.Vector3().fromBufferAttribute(normal,k),new T.Vector3().fromBufferAttribute(normal,k+end))
})
test('La biblioteca y el servidor no exponen rutas del sistema',()=>{
  for(const name of ['../dato.glb','C:/dato.glb','hola.json','a/b.glb'])assert.throws(()=>files.assetPath(name))
  assert.equal(files.resource('/src/files.js'),null)
  assert.equal(files.resource('/.local/octo.json'),null)
  assert.equal(files.resource('/three/../mcp.js'),null)
  assert.throws(()=>files.glbInfo(Buffer.from('ausente')))
  const raw=Buffer.from(JSON.stringify({images:[{uri:'https://example.org/a.png'}]}))
  const b=Buffer.alloc(20+raw.length)
  b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(raw.length,12);b.write('JSON',16);raw.copy(b,20)
  assert.throws(()=>files.glbInfo(b),/URI/)
})
test('Dos procesos con la misma revisión no pueden publicar los dos',async()=>{
  const {spawn}=await import('node:child_process')
  const base=files.read().revision
  const run=style=>new Promise((resolve,reject)=>{
    const code="import {edit} from './src/files.js';try{edit("+base+",[{op:'light',style:'"+style+"'}])}catch(e){if(!e.message.includes('Conflicto'))throw e;process.exitCode=2}"
    const worker=spawn(process.execPath,['--input-type=module','-e',code],{cwd:files.root,windowsHide:true,stdio:'inherit'})
    worker.on('error',reject);worker.on('close',resolve)
  })
  const results=await Promise.all([run('ocaso'),run('luna')])
  assert.deepEqual(results.sort(),[0,2])
  assert.equal(files.read().revision,base+1)
  assert.equal(files.read().parent,base)
})

