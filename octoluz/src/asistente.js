// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {z} from 'zod'
import {renders,assetPath} from './files.js'
import {pruebasRGB} from './performance-review.js'
import {vistasCuerpo} from './vistas-cuerpo.js'
import {compararTomas} from './adaptacion.js'

export function validarFrase(guion,lectura){
 const palabras=s=>s.normalize('NFC').toLowerCase().replace(/[’']/gu,"").match(/[\p{L}\p{N}]+/gu)??[]
 const a=palabras(guion),b=palabras(lectura)
 if(!a.length||Math.max(a.length,b.length)>256)throw Error('Indica una intervención de hasta 256 palabras')
 const coste=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i+j))
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
   coste[i][j]=Math.min(coste[i-1][j]+1,coste[i][j-1]+1,coste[i-1][j-1]+Number(a[i-1]!==b[j-1]))
 let i=a.length,j=b.length
 const errores=[]
 while(i||j){
   if(i&&j&&coste[i][j]===coste[i-1][j-1]+Number(a[i-1]!==b[j-1])){
     if(a[i-1]!==b[j-1])errores.push({palabra:i,esperada:a[i-1],oida:b[j-1]})
     i--;j--
   }else if(i&&coste[i][j]===coste[i-1][j]+1){errores.push({palabra:i,esperada:a[--i],oida:null})}
   else errores.push({despues:i,esperada:null,oida:b[--j]})
 }
 return {estado:errores.length?'revisar':'coincide',primera:a[0]===b[0],ultima:a.at(-1)===b.at(-1),errores:errores.reverse(),
   alcance:'Contraste textual. La transcripción debe proceder de una escucha independiente.'}
}
export function leerToma(id,actor=1){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Usa el identificador de registro local')
 const archivo=path.join(renders,id+'.json'),st=fs.lstatSync(archivo)
 if(!st.isFile()||st.size>200*1024*1024)throw Error('Registro no válido')
 const r=JSON.parse(fs.readFileSync(archivo)),t=r.informes?.[actor-1]??(actor===1?r.report:null)
 if(!t?.adaptacion)throw Error('No hay diagnóstico. Activa adaptar para este actor.')
 const a=t.adaptacion,seleccion=a.intentos[a.seleccion]
 return {t,a,seleccion,archivo:r.originales?.[actor-1],fuente:r.fuentes?.[actor-1],individual:r.individual}
}
export function contraste(a,b){
 if(a.a.guia!==b.a.guia)throw Error('Las guías de comparación difieren')
 if(!['modelo','voz','visemas'].every(k=>a.a[k]&&a.a[k]===b.a[k]))throw Error('Modelo, voz o marcas diferentes')
 return compararTomas(a.seleccion.lectura,b.seleccion.lectura)
}
export function instalarAsistente(tool){
 const indice=z.number().int().min(1).max(4).default(1),id=z.string().uuid()
 tool('octoluz_validar_frase','Contrasta una transcripción independiente del cliente con el guion. Identifica palabras omitidas, añadidas o sustituidas antes de animar. No transcribe el audio.',
   {guion:z.string().max(2500),lectura:z.string().max(2500)},({guion,lectura})=>validarFrase(guion,lectura),true)
 tool('octorig_comparar_tomas','Compara dos registros del mismo personaje y voz. La revisión se veta si se pierde un control de calidad o se altera el reloj. Ambos archivos permanecen disponibles.',
   {anterior:id,nueva:id,actor:indice},o=>contraste(leerToma(o.anterior,o.actor),leerToma(o.nueva,o.actor)),true)
 tool('octorig_diagnosticar','Lee una actuación terminada o un actor de grupo. Devuelve problemas, correcciones probadas y una guía de reintento. Con vistas genera una hoja PNG desde el GLB individual.',
   {id,actor:indice,vistas:z.boolean().default(false)},({id,actor,vistas})=>{
     const {t,a,seleccion,archivo}=leerToma(id,actor)
     const lectura=seleccion.lectura
     const facial=lectura.alertas.some(k=>['cara','ojos','crucesOculares','gesto','guiaVisual','desvioIris'].includes(k))
     const cuerpo=lectura.alertas.some(k=>['manos','pinza','estiramiento','maximoPiel','fisica','contactos','apoyos'].includes(k))
     const politica={adaptar:true,objetivo:facial&&cuerpo?'integral':facial?'cara':cuerpo?'cuerpo':'integral',rondas:3}
     const salida={archivo,lectura,historial:a,siguiente:a.siguiente,politica,agotado:a.intentos.length>=3&&a.objetivo==='integral'}
     if(vistas){
       const b=fs.readFileSync(assetPath(archivo))
       if(createHash('sha256').update(b).digest('hex')!==seleccion.sha256)throw Error('El GLB ha cambiado desde el diagnóstico')
       const hoja=vistasCuerpo(b,t),cuerpo=path.join(renders,randomUUID()+'.png')
     fs.writeFileSync(cuerpo,hoja.archivo,{flag:'wx'})
     salida.cuerpo={...hoja,archivo:cuerpo}
     if(!t.cara)return salida
     const f=[0,t.cara.frameCierre,t.cara.frameBoca]
       const rgb=[-.52,0,.52].flatMap(yaw=>pruebasRGB(b,t.rig.height,t.perfil==='cuadrupedo',f,yaw,0,true))
       const nombre=path.join(renders,randomUUID()+'.png')
       const r=spawnSync('ffmpeg',['-n','-v','error','-s','512x512','-pix_fmt','rgb24','-f','rawvideo','-i','pipe:0','-vf','tile=3x3','-frames:v','1',nombre],{windowsHide:true,timeout:20000,input:Buffer.concat(rgb)})
       if(r.status)throw Error('No se pudo generar la hoja de vistas')
       salida.png=nombre
       salida.vistas={archivo:nombre,columnas:['reposo','parpadeo','habla'],filas:['−30°','frente','+30°'],fotogramas:f}
     }
     return salida
   })
}
