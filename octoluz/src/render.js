import {chromium} from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {resource,checkFiles,renders,glbInfo} from './files.js'
import {validate} from './scene.js'
export async function browser() {
  const opts={headless:true,chromiumSandbox:true,args:['--enable-webgl','--ignore-gpu-blocklist']}
  const custom=process.env.OCTOLUZ_BROWSER
  if(custom) return chromium.launch({...opts,executablePath:custom})
  for(const channel of ['chrome','msedge','chromium']) {
    const exe=channel==='chromium'?['/usr/bin/chromium','/usr/bin/chromium-browser'].find(f=>fs.existsSync(f)):null
    try { return await chromium.launch({...opts,...(exe?{executablePath:exe}:{channel})}) }
    catch(e) {if(!/not found|doesn't exist|not installed/i.test(e.message))throw e}
  }
  throw Error('Configura OCTOLUZ_BROWSER con la ruta de Chrome, Edge o Chromium')
}
export async function virtualPage(app,route=resource) {
  const page=await app.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
  page.on('pageerror',e=>console.error(e.message))
  page.on('console',m=>{ if(m.type()==='error')console.error(m.text().slice(0,600)) })
  // Las imágenes de una malla densa pueden superar el tamaño de un
  // mensaje de transporte al navegador. Divide solo el GLB virtual.
  const chunks=new Map(),limit=8*1024*1024
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url())
    try {
      if(url.origin==='http://octoluz.local') {
        const token=url.searchParams.get('part')
        if(token){
          const record=chunks.get(token)
          const offset=Number(url.searchParams.get('start'))
          if(!record||record.path!==url.pathname||offset!==record.next)return r.abort()
          const body=record.data.subarray(offset,offset+limit)
          record.next+=body.length
          if(record.next===record.data.length)chunks.delete(token)
          return r.fulfill({body,contentType:'model/gltf-binary'})
        }
        const response=await route(url.pathname,r.request())
        if(response&&url.pathname.startsWith('/asset/')&&Buffer.isBuffer(response.body)&&response.body.length>limit){
          const id=randomUUID(),data=response.body
          chunks.set(id,{path:url.pathname,data,next:limit})
          return r.fulfill({body:data.subarray(0,limit),contentType:'model/gltf-binary',
            headers:{'X-Octoluz-Chunk':id,'X-Octoluz-Size':String(data.length)}})
        }
        if(response)return r.fulfill(response)
      }
    } catch(e){console.error(e.message)}
    await r.abort()
  })
  return page
}
export async function render(scene,{width=960,height=640,frame=0,kind='png',end=scene.frames-1}={},progress=()=>{},pipeline={}) {
  const {optics,audio=[],filtros=[]}=pipeline
  checkFiles(validate(scene))
  if(!['glb','png','mp4','study'].includes(kind))throw Error('Formato desconocido')
  if(![width,height,frame].every(Number.isInteger)||width<64||height<64||width>4096||height>4096||width*height>9000000||frame<0||frame>scene.frames)throw Error('Dimensiones o fotograma no válidos')
  if(kind==='mp4'&&(!Number.isInteger(end)||end<frame||end>scene.frames||width%2||height%2||end-frame>=720))throw Error('Vídeo de hasta 720 frames y dimensiones pares')
  const file=path.join(renders,'toma-'+Date.now()+'-'+randomUUID().slice(0,6)+'.'+(kind==='study'?'png':kind))
  const app=await browser()
  let ff,done,log=''
  try {
    const page=await virtualPage(app)
    await page.goto('http://octoluz.local/offscreen.html')
    await page.waitForFunction(()=>window.setup!==undefined,null,{timeout:10000})
    await page.evaluate(opts=>window.setup(opts),{scene,width,height,kind,optics})
    if(kind==='mp4') {
      ff=spawn(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-n','-f','image2pipe','-framerate',String(scene.fps),'-vcodec','png','-i','pipe:0',...(audio.length?audio:['-an']),...filtros,'-vcodec','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',file],{windowsHide:true,stdio:['pipe','ignore','pipe']})
      ff.stderr.on('data',d=>log=(log+d).slice(-600))
      ff.stdin.on('error',e=>{log+=e.message})
      done=once(ff,'close').catch(e=>{log=e.message;return [-1]})
      await once(ff,'spawn')
    }
    let meter,bytes,info,report
    const last=kind==='mp4'?end:frame
    for(let i=frame;i<=last;i++) {
      const result=await page.evaluate(opts=>window.frameAt(opts),{frame:i,kind})
      bytes=Buffer.from(result.url.split(',')[1],'base64')
      report=result.report
      meter=result.meter??result.readings
      if(kind==='glb') info=glbInfo(bytes)
      if(ff) {
        if(ff.exitCode!==null||ff.stdin.destroyed)throw Error(log||'FFmpeg se interrumpió')
        if(!ff.stdin.write(bytes))await Promise.race([once(ff.stdin,'drain'),done.then(()=>{throw Error(log||'FFmpeg se cerró')})])
      } else fs.writeFileSync(file,bytes,{flag:'wx'})
      progress(i-frame+1,last-frame+1)
    }
    if(ff) {ff.stdin.end(); if((await done)[0]!==0) throw Error(log||'Error de FFmpeg')}
    return {file,kind,frame,frames:last-frame+1,bytes:fs.statSync(file).size,meter,info,report}
  }finally {
    if(ff && ff.exitCode===null && !ff.killed)ff.kill()
    await app.close()
  }
}

