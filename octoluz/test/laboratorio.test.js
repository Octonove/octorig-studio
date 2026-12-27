import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {z} from 'zod'

process.env.OCTOLUZ_HOME=fs.mkdtempSync(path.join(process.env.OCTOLUZ_TEST_DIR||tmpdir(),'octoluz-lab-'))
const {init,assets,data}=await import('../src/files.js')
const {installLab}=await import('../src/laboratorio.js')
init()
const local=f=>path.join(assets,f)
const json=(name,obj)=>fs.writeFileSync(local(name),JSON.stringify(obj))
const cli=process.env.OCTOLUZ_TEST_CLI
if(cli)process.env.OCTORIG_BIN=cli
fs.writeFileSync(path.join(data,'octo.json'),JSON.stringify({
  imageRuntime:process.execPath,rhubarb:process.execPath,piper:process.execPath,qwen:data
}))

// Un triángulo con una traslación de un segundo y una forma para abrir la boca.
function actor(){
  const bin=Buffer.from(new Float32Array([
    0,0,0, 1,0,0, 0,1,0, 0,0,0, 0,0,0, 0,0.2,0, 0,1, 0,0,0, 1,0,0
  ]).buffer)
  const doc={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Cara',mesh:0}],
    meshes:[{extras:{targetNames:['Abrir']},weights:[0],primitives:[{attributes:{POSITION:0},targets:[{POSITION:1}]}]}],
    buffers:[{byteLength:bin.length}],
    bufferViews:[[0,36],[36,36],[72,8],[80,24]].map(([byteOffset,byteLength])=>({buffer:0,byteOffset,byteLength})),
    accessors:[{count:3,min:[0,0,0],max:[1,1,0]},{count:3,min:[0,0,0],max:[0,.2,0]},
      {count:2,min:[0],max:[1]},{count:2}].map((a,i)=>({...a,type:i===2?'SCALAR':'VEC3',componentType:5126,bufferView:i})),
    animations:[{name:'Hola',samplers:[{input:2,output:3}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}]
  }
  const str=JSON.stringify(doc),header=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4))
  const enteros=(...valores)=>Buffer.from(new Uint32Array(valores).buffer)
  return Buffer.concat([Buffer.from('glTF'),enteros(2,28+header.length+bin.length,header.length),Buffer.from('JSON'),header,
    enteros(bin.length),Buffer.from('BIN\0'),bin])
}
const file='actor.glb',onda=actor()
fs.writeFileSync(local(file),onda)
const marcas={mouthCues:[{start:0,end:.5,value:'D'}]}
json('marcas.json',marcas)
json('boca.json',{mesh:'Cara',voice:{poses:{D:{expressions:{Abrir:1}}}}})
json('mapa.json',{schema:'octorig.retarget/1'})
json('cuerpo.json',{schema:'octorig.body-motion/1'})
json('cara.json',{schema:'octorig.face/1'})
json('bucles.json',{clips:[{name:'Hola',loop:true,duration_seconds:1}]})
for(const name of ['voz.wav','foto.png'])fs.writeFileSync(local(name),'prueba')
const labios={file,profile:'boca.json',clip:'Hola',cues:'marcas.json'}

function cliente(ejecutar){
  const tools=new Map()
  installLab((nombre,desc,campos,fn)=>tools.set(nombre,async a=>fn(z.object(campos).parse(a))),tarea=>tarea(()=>{}),ejecutar)
  return (nombre,args={})=>tools.get('octorig_'+nombre)(args)
}

test('Inventario, límites de archivos y rechazo de argumentos fuera del contrato',async()=>{
  let llamadas=0
  const pedir=cliente(()=>llamadas++)
  fs.writeFileSync(local('no.py'),'prueba')
  const lista=await pedir('lab')
  assert(lista.files.some(f=>f.file==='marcas.json'))
  assert(!lista.files.some(f=>f.file==='no.py'||f.file===file))
  for(const name of ['../actor.glb','C:\\actor.glb','NUL.glb','test.py','foto.png','boca.json']){
    await assert.rejects(pedir('quality',{file:name}))
  }
  await assert.rejects(pedir('quality',{file,fps:241}))
  await assert.rejects(pedir('retarget',{source:file,target:file,clips:['--output']}))
  await assert.rejects(pedir('retarget',{source:file,target:file,clips:['Hola']}))
  await assert.rejects(pedir('speech',{mode:'piper',text:'Hola',file:'voz.wav'}),/solo/)
  await assert.rejects(pedir('lip_sync',{...labios,profile:'cuerpo.json'}),/perfil/)
  await assert.rejects(pedir('face',{file,profile:'marcas.json'}))
  assert.equal(llamadas,0)
})

test('Imagen y sincronización labial generan copias sin sobrescribir entradas',async()=>{
  const rutas=new Set(),ordenes=[]
  const pedir=cliente(async args=>{
    ordenes.push(args)
    const out=args.at(-1)
    assert(!fs.existsSync(out))
    assert.equal(path.dirname(path.dirname(out)),path.join(data,'lab'))
    rutas.add(path.dirname(out))
    const glb={'from-image':'mesh.glb'}[args[0]]
    if(glb){
      fs.mkdirSync(out)
      fs.writeFileSync(path.join(out,glb),onda)
    }else fs.writeFileSync(out,args[0]==='lip-sync'?onda:'prueba')
    return {output:'inexistente'}
  })
  const actor=await pedir('from_image',{file:'foto.png'})
  assert.equal(ordenes[0].at(-2),'--job')
  assert.deepEqual(actor.clips,['Hola'])
  assert(fs.existsSync(local(actor.file)))
  await pedir('lip_sync',labios)
  assert.equal(rutas.size,2)
  assert.deepEqual(fs.readFileSync(local(file)),onda)
})

test('Las marcas de voz se pueden reutilizar por nombre y el texto siempre es un dato',async()=>{
  const ordenes=[]
  const pedir=cliente(async args=>{
    ordenes.push(args)
    const out=args.at(-1)
    fs.mkdirSync(out)
    fs.writeFileSync(path.join(out,'cues.json'),JSON.stringify(marcas))
    if(!args.includes('--input'))fs.writeFileSync(path.join(out,'speech.wav'),'prueba')
    return {cues:1}
  })
  const original=await pedir('speech',{mode:'rhubarb',file:'voz.wav'})
  assert.equal(original.wav,'voz.wav')
  const creado=await pedir('speech',{mode:'piper',text:'--output=prueba'})
  assert(ordenes[1].includes('--text=--output=prueba'))
  assert(fs.existsSync(local(creado.wav)))
  assert.deepEqual(JSON.parse(fs.readFileSync(local(creado.cues),'utf8')),marcas)
  await pedir('speech',{mode:'qwen',text:'Hola',language:'Spanish',seed:0})
  assert(ordenes[2].includes('--seed=0'))
})

async function medir(pedir){
  const q=await pedir('quality',{file,clips:'bucles.json',fps:24})
  const c=await pedir('compare',{a:file,b:file,clips:'bucles.json',fps:24})
  assert.equal(q.report.clips.Hola.samples,25)
  assert.equal(c.report.all_durations_match,true)
  assert.notEqual(q.output,c.output)
}
test('Calidad y comparación reciben el mismo contrato',async()=>{
  const pedir=cliente(async args=>{
    assert.equal(args.at(-2),'--out')
    assert.equal(args[args.indexOf('--fps')+1],'24')
    assert.equal(args[args.indexOf('--clips')+1],local('bucles.json'))
    const report=args[0]==='quality'?{clips:{Hola:{samples:25}}}:{all_durations_match:true}
    fs.writeFileSync(args.at(-1),JSON.stringify(report))
    return report
  })
  await medir(pedir)
})
if(cli)test('CLI local de OctoRig con animación sintética, calidad, comparación y pista de boca',async()=>{
  const pedir=cliente()
  await medir(pedir)
  const resultado=await pedir('lip_sync',labios)
  assert(resultado.report.frames>0)
  assert.deepEqual(resultado.clips,['Hola'])
  await assert.rejects(pedir('lip_sync',{...labios,file:resultado.file}),/already has a weight track/)
})


