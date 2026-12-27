import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {init,resource,read,edit,putAsset,library,renders,voicePath} from './src/files.js'
import {capabilities,inspect} from './src/octo.js'
import {render} from './src/render.js'
import {clients} from './src/connect.js'

import {cinema} from './src/cinema.js'
import {assistant,closeBridge} from './src/bridge.js'
const host='127.0.0.1'
const output=new Map()
let busy=false
function response(obj) {return {contentType:'application/json',body:JSON.stringify(obj)}}
export async function handle(url,method,body) {
  const u=new URL(url,'http://127.0.0.1')
  const f=u.pathname
  if(method==='GET') {
    if(f==='/api/state') {
      const current=read()
      if(Number(u.searchParams.get('after'))===current.revision)return response({revision:current.revision})
      return response(current)
    }
    if(f==='/api/voices')return response({voices:capabilities().voices})
    if(f==='/api/voice'){
      const {scene}=read()
      if(!scene.voice||scene.voice!==u.searchParams.get('file'))return null
      return {contentType:'audio/wav',body:fs.readFileSync(voicePath(scene.voice))}
    }
    if(f==='/api/connect') return response(clients())
    if(f==='/api/library') return response({files:library(),octo:capabilities()})
    if(f.startsWith('/api/output/')) {
      const file=output.get(f.slice(12))
      if(!file || path.dirname(file)!==renders)return null
      return {contentType:'application/octet-stream',body:fs.readFileSync(file)}
    }
    return resource(f)
  }
  if(method!=='POST')return null
  if(f==='/api/import')return response(putAsset(body,u.searchParams.get('name')||'modelo'))
  const a=JSON.parse(body.toString('utf8'))
  if(f==='/api/assistant')return response(await assistant(a))
  if(f==='/api/edit')return response(edit(a.revision,a.ops,a.dryRun===true))
  if(f==='/api/inspect')return response(await inspect(a.file))
  if(f==='/api/render'){
    if(busy)throw Error('Ya hay un render en curso')
    const state=read()
    if(a.revision!==state.revision)throw Error('Hay una revisión más reciente')
    busy=true
    try {
      const result=['ray','ray-video'].includes(a.kind)?await cinema(state.scene,a):await render(state.scene,a)
      const name=path.basename(result.file)
      output.set(name,result.file)
      return response({...result,name})
    } finally {busy=false}
  }
  return null
}
export function server(port=48863) {
  init()
  const origin='http://'+host+':'+port
  const app=http.createServer(async(req,res)=>{
    const send=(status,ct,data)=>{
      res.writeHead(status,{'Content-Type':ct,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
        'Cross-Origin-Resource-Policy':'same-origin'})
      res.end(data)
    }
    try {
      const api=req.url.startsWith('/api/')
      if(req.headers.host!==host+':'+port || (req.headers.origin && req.headers.origin!==origin)||
        (req.method==='POST'&&(req.headers.origin!==origin||req.headers['x-octoluz']!=='1'))||
        (api&&req.headers['sec-fetch-site']==='cross-site'))
        return send(403,'text/plain','Origen rechazado')
      const chunks=[]
      const limit=req.url.startsWith('/api/import?')?192*1024*1024:8*1024*1024
      let length=0
      for await(const part of req) {
        length+=part.length
        if(length>limit)return send(413,'application/json','{"error":"Archivo demasiado grande"}')
        chunks.push(part)
      }
      const result=await handle(req.url,req.method,Buffer.concat(chunks))
      if(!result)return send(404,'text/plain','No disponible')
      send(200,result.contentType,result.body)
    } catch(e) {send(400,'application/json',JSON.stringify({error:e.message.slice(0,600)}))}
  })
  app.once('close',closeBridge)
  app.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Puerto en uso. Comprueba si OctoLuz ya está abierto en '+origin:e.message);process.exitCode=1})
  app.listen({port,host,exclusive:true},()=>{
    console.log('OctoLuz · '+origin+'   Ctrl+C para cerrar')
    if(process.argv.includes('--open')) {
      const cmd=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
      spawn(cmd,[origin],{stdio:'ignore',windowsHide:true}).on('error',()=>console.error('Abre '+origin)).unref()
    }
  })
  return app
}
if(path.resolve(process.argv[1])===fileURLToPath(import.meta.url))server(Number(process.env.OCTOLUZ_PORT||48863))

