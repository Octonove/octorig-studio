// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {assets,assetPath,voicePath,putAsset,renders,checkFiles} from './files.js'
import {actuarApartado} from './actuar-worker.js'
import {guia} from './guia-ia.js'
import {zonas} from './revision-ia.js'
import {decidirRodaje} from './vision32.js'
const politica={
 retoma:z.string().regex(/^[0-9a-f]{64}$/).optional(),
 zonas:zonas.optional(),
 guia:guia.optional(),rescate:z.boolean().default(true),
 adaptar:z.boolean().default(true),rondas:z.number().int().min(1).max(3).default(3),
 objetivo:z.enum(['integral','cara','cuerpo']).default('integral')
}
import {estacion,postes} from './performance-scene.js'
import {anden,expreso} from './anden33.js'
import {remodelar34,describir34} from './remodelado34.js'
import {reunir,crearEscena} from './reparto.js'
import {cinema,rodar} from './cinema.js'

export function installReparto(tool,launch){
  const lectura=z.object({seguimiento:z.boolean().optional(),correlacion:z.number().min(-1).max(1).optional(),ventana:z.number().int().positive().optional(),aceptados:z.number().int().nonnegative().optional(),muestras:z.number().int().nonnegative(),desfaseSeis:z.number().optional(),desfaseMenosSeis:z.number().optional()})
  tool('octorig_comparar_rodajes','Compara la medición independiente de dos renders contra la curva de habla original. La decisión solo evalúa seguimiento labial. Comprueba aparte anatomía y cuerpo.',{base:lectura,propuesta:lectura},({base,propuesta})=>decidirRodaje(base,propuesta))
  const papel=z.object({...politica,
    file:z.string(),voice:z.string(),texto:z.string().max(4000).optional(),
    animo:z.enum(['alegre','sereno','atento']).optional(),giro:z.number().min(-25).max(25).optional(),
    accion:z.enum(['llevar','caminar','girar','correr','agacharse']).default('caminar'),
    intensidad:z.number().min(.6).max(1).default(1),
    cues:z.object({duration:z.number().positive().max(26),mouthCues:z.array(z.object({
      start:z.number().nonnegative(),end:z.number().positive(),value:z.enum(['A','B','C','D','E','F','G','H','X'])
    })).min(1).max(8000)})
  })
  tool('octorig_reparto','Cuatro GLB locales sin esqueleto, dos humanos y dos cuadrúpedos. Diálogo por turnos en la terminal, el expreso, el mirador, la bahía, la regata, la estación del norte, el aeródromo o el observatorio. Si falla la lectura visual, usa retoma con el SHA-256 del GLB de actuación individual para probar otra articulación. El parámetro remodelar está activo por defecto en expreso. Consulta los cambios por personaje en remodelado. WAV mono 24 kHz. Genera cuatro actuaciones coordinadas y una escena nueva en renders sin cambiar la activa.',{
    actores:z.array(papel).length(4),remodelar:z.boolean().optional(),entorno:z.enum(['terminal','expreso','mirador','bahia','regata','marea','vigilia','norte','aerodromo','observatorio']).default('terminal'),general:z.boolean().default(false),render:z.boolean().default(false)
  },args=>launch(async progress=>{
    const tomas=[]
    for(const [i,p] of args.actores.entries()){
      progress(i*3,12,'Intérprete '+(i+1))
      const toma=await actuarApartado(fs.readFileSync(assetPath(p.file)),fs.readFileSync(voicePath(p.voice)),p.cues,p,false,(k,n,f)=>progress(3*i+k,12,'Intérprete '+(i+1)+' · '+f))
      tomas.push(toma)
    }
    const {plan,wav,actores}=reunir(tomas,args.entorno,args.remodelar)
    const originales=tomas.map(t=>putAsset(t.bytes,'toma').file)
    const files=actores.map(b=>putAsset(b,'papel').file)
    const id=randomUUID(),voice=id+'.wav'
    fs.writeFileSync(path.join(assets,voice),wav,{flag:'wx'})
    const scene=crearEscena(tomas,files,voice,plan,args.general)
    if(args.entorno==='expreso')for(const o of scene.objects){
      if(o.file==='anden.glb')o.file=putAsset(anden(),'anden').file
      if(o.file==='expreso.glb')o.file=putAsset(expreso(),'expreso').file
    }
    checkFiles(scene)
    const registro=path.join(renders,id+'.json')
    fs.writeFileSync(registro,JSON.stringify({scene,plan,originales,fuentes:args.actores,remodelar:args.remodelar??(args.entorno==='expreso'),individual:false,informes:tomas.map(t=>t.report)}),{flag:'wx'})
    const salida={id,registro,originales,files,voice,remodelado:actores.map(describir34),frames:plan.frames,estado:tomas.map(t=>({
      adaptacion:t.report.adaptacion,perfil:t.report.perfil,fallo:t.report.falloFacial,canales:t.report.cara?.canales?.length,estado:t.report.control?.estado,causas:t.report.control?.causas,
      alertas:t.report.movimiento.inspeccion?.intentos[t.report.movimiento.inspeccion.seleccion].causas
    }))}
    if(args.render)salida.video=(await cinema(scene,{end:plan.frames-1,...(args.entorno==='expreso'?{estudio:true,samples:22,bounces:2,width:1620,height:720,aperture:3.55,softness:2.55}:{samples:12,bounces:2,aperture:5,softness:1.35})},progress)).file
    return salida
  }))
}

const axis=z.enum(['+X','-X','+Y','-Y','+Z','-Z','auto'])
export const orden=z.object({
    ...politica,remodelar:z.boolean().default(false),file:z.string(),voice:z.string(),height:z.number().min(.4).max(2.2).optional(),
    perfil:z.enum(['auto','bipedo','cuadrupedo']).default('auto'),animo:z.enum(['alegre','sereno','atento']).optional(),
    accion:z.enum(['caminar','girar','correr','saltar','escaleras','agacharse','apoyar','sentarse','llevar']).optional(),
    intensidad:z.number().min(.6).max(1).optional(),
    texto:z.string().max(4000).optional(),giro:z.number().min(-25).max(25).optional(),supervisar:z.boolean().default(true),
    up:axis.default('+Y'),front:axis.default('+Z'),general:z.boolean().default(false),render:z.boolean().default(false),
    cues:z.object({duration:z.number().positive().max(26),mouthCues:z.array(z.object({
      start:z.number().nonnegative(),end:z.number().positive(),value:z.enum(['A','B','C','D','E','F','G','H','X'])
    })).min(1).max(8000)})
})
// revisar puede detener la toma antes del render, que es la parte lenta.
export async function actuarToma(args,progress,revisar=()=>{}){
    progress(0,1,'Esqueleto y cara')
    const {bytes,wav,report,cues}=await actuarApartado(fs.readFileSync(assetPath(args.file)),
      fs.readFileSync(voicePath(args.voice)),args.cues,args,true,progress)
    revisar(report)
    const copia=args.remodelar?remodelar34(bytes,report):{bytes}
    const {file}=putAsset(copia.bytes,'actuacion'),id=randomUUID(),voice=id+'.wav'
    fs.writeFileSync(path.join(assets,voice),wav,{flag:'wx'})
    const scene=estacion(file,voice,report,{general:args.general})
    checkFiles(scene)
    const registro=path.join(renders,id+'.json')
    fs.writeFileSync(registro,JSON.stringify({scene,report,cues,originales:[args.remodelar?putAsset(bytes,'toma').file:file],fuentes:[args],individual:true}),{flag:'wx'})
    const result={id,file,voice,registro,remodelado:copia.remodelado,adaptacion:report.adaptacion,clip:report.clip,pose:report.rig.pose,animo:report.animo,perfil:report.perfil,frames:report.tiempo.frames,
      canales:report.cara?.canales??[],falloFacial:report.falloFacial,alertas:report.cara?.orbitalAudit.issues,control:report.control,
      direccion:report.movimiento.direccion,interaccion:report.movimiento.interaccion?.disponible,inspeccion:report.movimiento.inspeccion,supervisor:report.supervisor,carga:report.medicion.segmentos?.resumen,
      deslizamiento:report.medicion.deslizamientoMax,contactos:report.medicion.envolventes}
    if(args.render)result.video=await rodar(scene,report,progress)
    return result
}
export function installPerformance(tool,launch){
  tool('octorig_actuar','Rig de bípedo erguido o cuadrúpedo de pie, actuación con voz y render opcional. GLB estático y WAV mono PCM16 a 24 kHz en la biblioteca, visemas en segundos. Consulta job_status y revisa adaptacion. Usa objetivo cara, cuerpo o integral con hasta tres variantes. Mantiene la escena actual.',orden.shape,args=>launch(progress=>actuarToma(args,progress)))
}
