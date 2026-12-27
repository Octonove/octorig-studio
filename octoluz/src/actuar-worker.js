// SPDX-License-Identifier: MIT
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {postes} from './performance-scene.js'

// El servidor MCP conserva libre el bucle de eventos aun con visión y física síncronas.
export function actuarApartado(entrada,onda,cues,opciones,individual,avisar=()=>{}){
 return new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{entrada,onda,cues,opciones,individual},stdout:true,stderr:true,execArgv:[]})
  w.stdout.resume();w.stderr.resume()
  let final=false
  w.on('message',m=>{
   if(m.paso){avisar(...m.paso);return}
   final=true
   if(m.error)reject(new Error(m.error))
   else resolve({...m.resultado,bytes:Buffer.from(m.resultado.bytes),wav:Buffer.from(m.resultado.wav)})
  })
  w.on('error',reject)
  w.on('exit',code=>{if(!final)reject(new Error('Proceso de actuación incompleto '+code))})
 })
}
if(!isMainThread&&workerData?.opciones){
 try{
   const {entrada,onda,cues,opciones,individual}=workerData
   const fn=opciones.adaptar?(await import('./adaptacion.js')).adaptar:(await import('./performance.js')).representar
   if(individual)opciones.obstaculos=postes
   const toma=await fn(Buffer.from(entrada),Buffer.from(onda),cues,opciones,(...paso)=>parentPort.postMessage({paso}))
   const resultado=opciones.retoma?(await import('./vision32.js')).redirigir(toma,opciones.retoma):toma
   parentPort.postMessage({resultado:{...resultado,report:JSON.parse(JSON.stringify(resultado.report))}})
 }catch(e){parentPort.postMessage({error:e.message})}
}
