// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {assets,assetPath,renders,voicePath,putAsset} from './files.js'
import {leerToma,contraste} from './asistente.js'
import {guia,proyectarGuia,orientar,comprobarGuia} from './guia-ia.js'
import {observar,compararTomas} from './adaptacion.js'
import {actuarApartado} from './actuar-worker.js'
import {estacion} from './performance-scene.js'
import {rodar} from './cinema.js'
import {entregar} from './ingles.js'
const sha=x=>createHash('sha256').update(x).digest('hex')
export const secciones=['ojos','boca','manos','agarre','piel','marcha','voz']
export const zonas=z.array(z.enum(secciones.slice(0,-1))).min(1).max(6)
export function evaluarRevision(t,lectura,observado={}){
 const obligatorias=['ojos','boca','piel','marcha','voz']
 if(t.perfil==='bipedo')obligatorias.push('manos')
 if(lectura.accion==='llevar')obligatorias.push('agarre')
 const pendientes=obligatorias.filter(k=>observado[k]!=='bien')
 const problemas=obligatorias.filter(k=>observado[k]==='fallo')
 const rutas={ojos:['ojos','desvioIris','crucesOculares'],boca:['cara','gesto','guiaVisual','centroLabial','denticion','sincronia'],manos:['manos'],agarre:['pinza'],
  piel:['estiramiento','maximoPiel'],marcha:['contactos','apoyos','deslizamiento','limiteAngular','fisica']}
 const probar=Object.keys(rutas).filter(k=>obligatorias.includes(k)&&(problemas.includes(k)||rutas[k].some(x=>lectura.alertas.includes(x))))
 const estado=problemas.length||lectura.alertas.length?'parcial':pendientes.length?'sin verificar':'revisada'
 return {estado,obligatorias,pendientes,problemas,alertas:lectura.alertas,probar,
   voz:problemas.includes('voz')?'Escuchar alternativas con octoluz_segmentar_voz y octoluz_elegir_voz antes de repetir. No sustituir el WAV en una comparación.':observado.voz==='bien'?'escuchada':'pendiente de escucha',
   siguiente:probar.length?'octorig_corregir':pendientes.length?'Completar la inspección de la IA':estado==='revisada'?'Revisar el montaje final':'Revisar las alertas que requieren otra estrategia'}
}
export function instalarRevision(tool,launch){
 const clave={id:z.string().uuid(),actor:z.number().int().min(1).max(4).default(1)}
 const observado=z.object(Object.fromEntries(secciones.map(k=>[k,z.enum(['bien','fallo','incierto']).optional()]))).strict()
 tool('octorig_revisar','Combina los controles medidos con lo que ve y oye el cliente. Un fallo observado veta la aprobación y la ausencia de revisión queda pendiente. Conserva una ficha local.',
 {...clave,observado},({id,actor,observado})=>{
   const {t,seleccion}=leerToma(id,actor)
   const dictamen=evaluarRevision(t,seleccion.lectura,observado)
   const archivo=path.join(renders,randomUUID()+'.revision.json')
   fs.writeFileSync(archivo,JSON.stringify({id,actor,observado,dictamen},null,2),{flag:'wx'})
   return {...dictamen,archivo}
 })
 tool('octorig_reconstruir','Recalcula la toma original sobre la nueva observación de la IA y prueba la reconstrucción en las mismas coordenadas. Indica boca y comisuras visibles si los ojos están ocultos. Conserva el GLB actual y guarda por separado el propuesto.',{...clave,guia,zonas},({id,actor,guia,zonas})=>launch(async progress=>{
   const orig=leerToma(id,actor),sol=orig.fuente
   if(!sol||!orig.t.cara)throw Error('Falta el registro original o su anatomía')
   const entrada=fs.readFileSync(assetPath(sol.file)),onda=fs.readFileSync(voicePath(sol.voice))
   if(sha(entrada)!==orig.a.modelo||sha(onda)!==orig.a.voz||sha(JSON.stringify(sol.cues))!==orig.a.visemas)throw Error('Fuentes modificadas')
   const consulta=proyectarGuia(entrada,guia,sol),t=orig.t
   const anclas=orientar(t.cara.anatomy,consulta,t.rig,false)
   const antes=observar({...t,consulta:comprobarGuia(t.cara.anatomy,anclas,t.rig.height)})
   const opciones={...sol,guia,zonas:[...new Set([...(sol.rescate?(sol.zonas??secciones.slice(0,-1)):[]),...zonas])],adaptar:true,rescate:true,rondas:3,objetivo:'integral',render:false}
   const {bytes,wav,report,cues}=await actuarApartado(entrada,onda,opciones.cues,opciones,orig.individual,progress)
   const a=report.adaptacion,despues=a.intentos[a.seleccion].lectura
   const propuesta=compararTomas(antes,despues)
   const nuevo=randomUUID(),registro=path.join(renders,nuevo+'.json'),file=putAsset(bytes,'reconstruccion').file,voice=nuevo+'.wav'
   fs.writeFileSync(path.join(assets,voice),wav,{flag:'wx'})
   fs.writeFileSync(registro,JSON.stringify({report,cues,antes,originales:[file],fuentes:[opciones],individual:orig.individual,origen:{id,actor},propuesta}),{flag:'wx'})
   return {id:nuevo,actor:1,registro,file,voice,antes,despues,propuesta,recomendado:propuesta.aceptada?{id:nuevo,actor:1}:{id,actor},siguiente:'Verificar la continuidad en las vistas de cara y cuerpo antes de aprobar.'}
 }))
 tool('octorig_corregir','A partir del registro original, ensaya las áreas solicitadas sin retocar la malla ni sustituir el audio. Genera un GLB individual. Mantiene el registro anterior y devuelve el recomendado para una nueva revisión. Para la voz usa octoluz_elegir_voz.',{...clave,zonas:zonas.describe('boca mouth, ojos eyes, manos hands, agarre grip, piel skin, marcha walk'),video:z.boolean().default(false).describe('true also films the new take')},({id,actor,zonas,video})=>launch(async progress=>{
   const orig=leerToma(id,actor),sol=orig.fuente
   if(!sol)throw Error('Registro sin fuentes reproducibles. Vuelve a actuar con esta versión.')
   const entrada=fs.readFileSync(assetPath(sol.file)),onda=fs.readFileSync(voicePath(sol.voice))
   if(sha(entrada)!==orig.a.modelo||sha(onda)!==orig.a.voz||sha(JSON.stringify(sol.cues))!==orig.a.visemas)
     throw Error('Las entradas originales han cambiado')
   const opciones={...sol,adaptar:true,rescate:true,objetivo:'integral',rondas:3,render:false,
      zonas:[...new Set([...(sol.rescate?(sol.zonas??secciones.slice(0,-1)):[]),...zonas])]}
   const {bytes,wav,report,cues}=await actuarApartado(entrada,onda,opciones.cues,opciones,orig.individual,progress)
   const a=report.adaptacion
   const propuesta=contraste(orig,{a,seleccion:a.intentos[a.seleccion]})
   const nuevo=randomUUID(),registro=path.join(renders,nuevo+'.json'),file=putAsset(bytes,'variante').file,voice=nuevo+'.wav'
   fs.writeFileSync(path.join(assets,voice),wav,{flag:'wx'})
   fs.writeFileSync(registro,JSON.stringify({report,cues,originales:[file],fuentes:[opciones],individual:orig.individual,origen:{id,actor},propuesta}),{flag:'wx'})
   const glb=path.join(renders,nuevo+'.glb')
   fs.writeFileSync(glb,entregar(bytes),{flag:'wx'})
   return {id:nuevo,actor:1,registro,file,glb,voice,video:video&&orig.individual?await rodar(estacion(file,voice,report,{general:sol.general}),report,progress):undefined,propuesta,zonas:opciones.zonas,recomendado:propuesta.aceptada?{id:nuevo,actor:1}:{id,actor},siguiente:'Volver a inspeccionar antes de aprobar. Para montar en grupo, solicita el reparto con la política elegida.'}
 }))
}
