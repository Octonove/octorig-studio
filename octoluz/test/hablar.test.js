// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {cabeceraSimple} from '../src/performance.js'
import {herramientas,ingles,traducir,entregar} from '../src/ingles.js'
import {abrirGLB} from '../src/face-glb.js'
import {original} from './humanoide.mjs'
const raiz=fileURLToPath(new URL('..',import.meta.url))
const temporal=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'octorig-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}
async function servidor(t,extra={}){
  const env={...process.env,OCTOLUZ_HOME:temporal(t),...extra}
  if(!extra.OCTOLUZ_TOOLS)delete env.OCTOLUZ_TOOLS
  const c=new Client({name:'prueba',version:'1'})
  await c.connect(new StdioClientTransport({command:process.execPath,args:[path.join(raiz,'mcp.js')],env}))
  t.after(()=>c.close())
  const pedir=async(name,args)=>{const r=await c.callTool({name,arguments:args});return JSON.parse(r.content[0].text)}
  return {c,pedir,async esperar(name,args){
    let r=await pedir(name,args)
    while(r.status==='rendering'){await new Promise(s=>setTimeout(s,50));r=await pedir('job_status',{job:r.job})}
    return r
  }}
}
function wav(trozos,muestras=Buffer.alloc(480)){
  const formato=Buffer.alloc(16)
  formato.writeUInt16LE(1,0);formato.writeUInt16LE(1,2);formato.writeUInt32LE(24000,4);formato.writeUInt32LE(48000,8);formato.writeUInt16LE(2,12);formato.writeUInt16LE(16,14)
  const parte=(id,b)=>{const h=Buffer.alloc(8);h.write(id);h.writeUInt32LE(b.length,4);return Buffer.concat([h,b,Buffer.alloc(b.length%2)])}
  const cuerpo=Buffer.concat([Buffer.from('WAVE'),parte('fmt ',formato),...trozos.map(([id,b])=>parte(id,b)),parte('data',muestras)])
  const h=Buffer.alloc(8);h.write('RIFF');h.writeUInt32LE(cuerpo.length,4)
  return Buffer.concat([h,cuerpo])
}
test('acepta los WAV con datos del programa que los grabó',()=>{
  const muestras=Buffer.from(Array.from({length:480},(_,i)=>i%251)),simple=wav([],muestras)
  assert.deepEqual(cabeceraSimple(wav([['LIST',Buffer.from('INFOISFTLavf6')],['bext',Buffer.alloc(9)]],muestras)),simple)
  assert.deepEqual(cabeceraSimple(simple),simple)
})
test('las herramientas iniciales se ofrecen en inglés',async t=>{
  const {c}=await servidor(t),{tools}=await c.listTools()
  assert.deepEqual(tools.map(x=>x.name).sort(),Object.keys(herramientas).sort())
  assert(JSON.stringify(tools).length<12000)
  assert.doesNotMatch(JSON.stringify(tools),/[áéíóúñ¿¡]/i)
  const ayuda=(await c.callTool({name:'scene_help',arguments:{}})).content[0].text
  assert.doesNotMatch(ayuda,/[áéíóúñ¿¡]/i)
})
test('OCTOLUZ_TOOLS=all conserva las demás herramientas',async t=>{
  const {c}=await servidor(t,{OCTOLUZ_TOOLS:'all'}),nombres=(await c.listTools()).tools.map(x=>x.name)
  assert(nombres.length>60)
  for(const n of ['octorig_actuar','octorig_reparto','mesh_edit',...Object.keys(herramientas)])assert(nombres.includes(n),n)
})
test('explica en inglés qué falta para hablar',async t=>{
  const {esperar}=await servidor(t),dir=temporal(t)
  const personaje=path.join(dir,'hero.glb'),voz=path.join(dir,'line.wav')
  fs.writeFileSync(personaje,'esto no es un GLB');fs.writeFileSync(voz,wav([]))
  const pedir=x=>esperar('octorig_talk',{character:personaje,voice:voz,text:'Hi',lang:'en',video:false,...x}).then(r=>r.error)
  assert.match(await pedir({character:path.join(dir,'no.glb')}),/^File not found: .*no\.glb$/)
  assert.match(await pedir({voice:path.join(dir,'line.txt')}),/^Use a recording in \.wav, \.mp3/)
  assert.match(await pedir({}),/^The character must be a/)
})
test('un personaje estático sale con esqueleto y acciones en un paso',async t=>{
  const {esperar}=await servidor(t),character=path.join(temporal(t),'hero.glb')
  fs.writeFileSync(character,original({uv:true}))
  const {result,...estado}=await esperar('octorig_rig',{character,actions:['idle','run']})
  assert.equal(estado.status,'done',JSON.stringify(estado))
  assert.deepEqual([result.bones,result.clips],[52,['idle','run']])
  const {skins,animations}=abrirGLB(fs.readFileSync(result.glb)).doc
  assert.deepEqual([skins[0].name,...animations.map(a=>a.name)],['OctoRig','idle','run'])
  const staged=await esperar('octorig_suspense',{character:result.glb,reveal:5})
  assert.equal(staged.status,'done',JSON.stringify(staged))
  assert.equal(staged.result.seconds,8)
  const take=abrirGLB(fs.readFileSync(staged.result.glb)).doc
  assert.deepEqual(take.animations.map(a=>a.name),['idle','run','suspense'])
  assert.equal(JSON.parse(fs.readFileSync(staged.result.timing,'utf8')).frames.length,193)
  assert.equal(fs.statSync(staged.result.wav).size,44+48000*8)
  assert.match((await esperar('octorig_rig',{character:character+'x'})).error,/^File not found: /)
})
test('el GLB que se entrega lleva nombres en inglés y ningún apunte interno',()=>{
  const doc={asset:{version:'2.0'},buffers:[{byteLength:4}],bufferViews:[],accessors:[],skins:[{name:'OctoLuz'}],materials:[{name:'Piel'},{name:'Interior oral'}],
    animations:[{name:'actuacion'}],meshes:[{primitives:[],extras:{targetNames:['Apertura1','Parpadeo1','AtencionI','propio'],octoluzTissues:{a:1}}}]}
  let json=JSON.stringify(doc);json=json.padEnd((json.length+3)&~3)
  const cabeza=Buffer.alloc(20),datos=Buffer.alloc(12)
  cabeza.write('glTF');cabeza.writeUInt32LE(2,4);cabeza.writeUInt32LE(32+json.length,8);cabeza.writeUInt32LE(json.length,12);cabeza.write('JSON',16)
  datos.writeUInt32LE(4);datos.write('BIN',4)
  const {meshes,animations,skins,materials,extensionsUsed}=abrirGLB(entregar(Buffer.concat([cabeza,Buffer.from(json),datos]))).doc
  assert.deepEqual(meshes[0].extras,{targetNames:['jawOpen','blinkRight','lookRight','propio']})
  assert.deepEqual([animations[0].name,skins[0].name,materials[0].name,materials[1].name],['talk','OctoRig','Piel','Mouth interior'])
  assert.deepEqual([materials[1].extensions,extensionsUsed],[{KHR_materials_specular:{specularFactor:0}},['KHR_materials_specular']])
})
test('la tabla traduce frases que siguen en el código',()=>{
  const codigo=['mcp.js',...fs.readdirSync(path.join(raiz,'src')).filter(f=>f!=='ingles.js'&&f.endsWith('.js')).map(f=>'src/'+f)].map(f=>fs.readFileSync(path.join(raiz,f),'utf8')).join('\n')
  const tabla=fs.readFileSync(path.join(raiz,'src/ingles.js'),'utf8').split('const frases=')[1]
  // Estas dos se componen al producirse el aviso.
  const sueltas=[...tabla.matchAll(/'((?:[^'\\]|\\.)+)':'/g)].map(x=>x[1]).filter(k=>!/^(Ojo \d|Error local con ffmpeg)/.test(k)&&!codigo.includes(k))
  assert.deepEqual(sueltas,[])
  assert.equal(ingles('Error local con ffmpeg · 1'),'FFmpeg could not read the recording · 1')
  assert.deepEqual(traducir({alertas:['Ojo 1 · Esclerótica visible fuera de la zona central al cerrar'],id:'referencia',n:2,nada:null}),
    {alertas:['Eye 1: a little white shows at the edge when it closes'],id:'referencia',n:2,nada:null})
  // Todo aviso sobre los ojos sale en inglés, también los que se añadan.
  const leer=f=>fs.readFileSync(path.join(raiz,'src',f),'utf8'),avisos=[...leer('eye-audit.js').matchAll(/issues\.push\('([^']+)'\)/g),...leer('eye-tissue.js').matchAll(/fallo\('([^']+)'/g)].map(x=>x[1])
  assert.ok(avisos.length>30)
  for(const a of avisos)assert.match(ingles('Ojo 2 · '+a),/^Eye 2: (?!.*[áéíóúñ])[\w ,.]+$/,a)
  // Los nombres de zona se devuelven tal cual a octorig_corregir. Las medidas no.
  assert.deepEqual(traducir({propuesta:{veto:['ojos','Párpados','fps'],mejoras:['estiramiento']},zonas:['ojos']}),
    {propuesta:{veto:['eyes','Eyelids','fps'],mejoras:['skin stretch']},zonas:['ojos']})
})
