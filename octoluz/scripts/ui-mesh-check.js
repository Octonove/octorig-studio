// SPDX-License-Identifier: MIT
// Prueba aislada del editor visual. No abre la biblioteca del usuario.
import {once} from 'node:events'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {meshStats,meshData} from '../src/mesh-tools.js'

const dir=mkdtempSync(path.join(process.env.OCTOLUZ_TEST_DIR||tmpdir(),'octoluz-mesh-ui-'))
process.env.OCTOLUZ_HOME=dir
const {browser}=await import('../src/render.js')
const {server}=await import('../studio.js')
const {read,edit}=await import('../src/files.js')
const port=48864
const address='http://127.0.0.1:'+port
const app=server(port)
await once(app,'listening')
const errors=[]
let engine,page
console.log(dir)
const snap=async name=>{
  await page.waitForTimeout(300)
  await page.screenshot({path:path.join(dir,name+'.png')})
}
try{
  edit(1,[{op:'new',preset:'empty'},{op:'camera',patch:{target:[0,.9,0],position:[2.1,2.55,4.45]}},
    {op:'add',node:{id:'nova',name:'Bloque de prueba',type:'box',position:[0,.9,0],
      params:{width:1.6,height:1.6,depth:1.6},material:{color:'#bb6641'}}}])
  const subject=()=>read().scene.objects.find(n=>n.id==='nova')
  engine=await browser()
  page=await engine.newPage({viewport:{width:1540,height:1010},serviceWorkers:'block'})
  page.setDefaultTimeout(13000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,320))})
  const saved=rev=>page.waitForFunction(r=>document.querySelector('#save').textContent.endsWith('v'+r),rev)
  const editor=page.locator('.mesh-editor')
  const button=text=>editor.getByRole('button',{name:text,exact:true}).click()
  const open=async()=>{
    await editor.locator('summary').click()
    await editor.locator('.me-info').filter({hasText:'vértices'}).waitFor()
  }
  await page.goto(address)
  await saved(2)
  await open()
  const rect=await page.locator('#canvas').boundingBox()
  const x=rect.x+rect.width*.457,y=rect.y+rect.height*.49
  for(const name of ['Vértices','Aristas']){
    await button(name)
    await page.mouse.click(x,y)
    assert.match(await editor.locator('.me-info').innerText(),/Selección \(1\)/)
    await button('Mover selección')
    assert.ok(await editor.getByRole('button',{name:'Atrás',exact:true}).isEnabled())
    await button('Atrás')
  }
  await button('Caras')
  await page.mouse.click(x,y)
  assert.match(await editor.locator('.me-info').innerText(),/Selección \(1\)/)
  await snap('seleccion')
  await button('Extruir región')
  assert.match(await editor.locator('.me-info').innerText(),/18 caras/)
  await button('Restaurar')
  assert.match(await editor.locator('.me-info').innerText(),/12 caras/)
  await page.mouse.click(x,y)
  await button('Extruir región')
  await button('Guardar malla')
  await saved(3)
  assert.equal(subject().type,'mesh')
  const result=meshStats(meshData(subject()))
  assert.ok(result.closed&&Math.abs(result.volume-(1.6**3+1.6**2*.15/2))<.00001)
  await page.reload()
  await saved(3)
  await open()
  await button('Subdividir')
  await button('Subdividir')
  await button('Subdividir')
  await button('Brocha')
  await editor.getByLabel('Radio',{exact:true}).fill('0.52')
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+75,y+30,{steps:10})
  await page.mouse.up()
  await page.mouse.move(x+80,y+31)
  await snap('brocha')
  await button('Guardar malla')
  await saved(4)
  const sculpted=meshStats(meshData(subject()))
  assert.equal(sculpted.faces,18*64)
  assert.ok(sculpted.closed&&sculpted.volume>result.volume+.001,'La brocha debe modificar la superficie')
  await page.click('#undo')
  await saved(5)
  assert.equal(meshStats(meshData(subject())).faces,18)
  await page.click('#redo')
  await saved(6)
  assert.deepEqual(meshStats(meshData(subject())),sculpted)
  console.log('Edición, guardado, recarga, brocha e historial',result.volume,sculpted.volume)
  await page.click('button[data-tab=world]')
  const physics=page.locator('.ph-controls')
  let revision=6
  for(const name of ['+ Tela','+ Pelo','+ Partículas']){
    await physics.getByRole('button',{name,exact:true}).click()
    await saved(++revision)
  }
  assert.deepEqual(read().scene.physics.map(e=>e.type),['cloth','hair','particles'])
  await physics.getByLabel('Cantidad',{exact:true}).fill('90')
  await physics.getByRole('button',{name:'Aplicar',exact:true}).click()
  await saved(++revision)
  assert.equal(read().scene.physics[2].count,90)
  const before=await page.inputValue('#frame')
  await page.click('#play')
  await page.waitForFunction(v=>document.querySelector('#frame').value!==v,before)
  await page.click('#play')
  await snap('simulacion')
  assert.deepEqual(errors,[])
  console.log('Interfaz de simulación y reproducción verificadas · revisión',revision)
  // El cortador atraviesa de lado a lado la pieza sin compartir planos.
  edit(revision,[{op:'new',preset:'empty'},
    {op:'camera',patch:{target:[0,.9,0],position:[2.1,2.55,4.45]}},
    {op:'add',node:{id:'nova',name:'Pieza perforada',type:'box',position:[0,.9,0],
      params:{width:1.6,height:1.6,depth:1.6},material:{color:'#bb6641'}}},
    {op:'add',node:{id:'cilindro',name:'Cortador',type:'cylinder',position:[0,.9,0],
      rotation:[90,0,0],params:{radius:.55,height:2,segments:24}}}])
  await page.reload()
  await saved(++revision)
  await open()
  await button('Calcular')
  await button('Guardar malla')
  await saved(++revision)
  const cut=meshStats(meshData(subject()))
  assert.ok(cut.closed&&Math.abs(cut.volume-(1.6**3-1.6*12*.55**2*Math.sin(Math.PI/12)))<.00001)
  assert.equal(read().scene.objects.find(n=>n.id==='cilindro').visible,false)
  await snap('booleana')
  assert.deepEqual(errors,[])
  console.log('Corte booleano verificado · volumen',cut.volume)
} catch(e) {
  if(page){
    console.error('Aviso del visor',await page.locator('#toast').textContent().catch(()=>''),read().revision)
    await snap('incidencia').catch(()=>{})
  }
  throw e
} finally {
  try {await engine?.close()} finally {
    app.closeAllConnections()
    await new Promise(resolve=>app.close(resolve))
  }
}
