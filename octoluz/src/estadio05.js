// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {expresar,emociones} from './emocion08.js'
import {secundarios08} from './secundarios08.js'
import {estilos} from './estilo07.js'
import {z} from 'zod'
import {randomUUID} from 'node:crypto'
import {corregir13} from './corregir13.js'
import {assets,assetPath,renders} from './files.js'
import {huella} from './personaje.js'
import {verificar} from './face-glb.js'
import {sala} from './sala.js'
import {auditarRecepciones} from './recepcion06.js'
import {subclaves} from './subclaves06.js'
import {atleta} from './atletismo.js'
import {acrobatica,trazar} from './acrobatica.js'
import {controlCircuito} from './control05.js'
import {auditarDinamica} from './dinamica05.js'
import {comisura} from './comisura05.js'
import {accesorios} from './accesorios05.js'
const clip='parkour'
export function integrarCircuito(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas}){
 const entrada={file:nombre,entorno:nombre,
  emocion:z.enum(emociones).optional(),
  valla:z.enum(['auto','batida','agrupado','tijera']).default('auto'),
  descenso:z.enum(['auto','mortal','pirueta','fondo']).default('auto'),
  ritmo:z.enum(['auto','pesado','regular','agil']).default('auto'),
  masaKg:z.number().min(20).max(250).optional(),
  controles:z.object(Object.fromEntries(['talon','altura','amortiguacion','potencia','zancada','inclinacion'].map(k=>[k,z.number().min(0).max(1).optional()]))).strict().optional(),
  autocorregir:z.boolean().optional().describe('Automático en el modelo 13. Cuatro propuestas con visión y física. Un ajuste explícito reproduce una toma.'),
  generativo:z.union([z.literal(false),z.object({captura:z.number().min(.01).max(1).optional(),modelo:z.union([z.literal(11),z.literal(12),z.literal(13)]).optional(),trenSuperior:z.number().min(0).max(1).optional(),variacion:z.number().min(0).max(1.5).optional(),inclinacion:z.number().min(0).max(15).optional(),semilla:z.number().int().min(0).max(2147483647).optional(),aporte:z.number().positive().max(1).optional()}).strict()]).optional().describe('Por defecto CVAE y Motion Matching. Usa false para la planificación clásica. Excluye ajuste.'),
  ajuste:z.object({match13:z.boolean().optional(),captura13:z.number().min(.01).max(1).optional(),altura13:z.number().min(.25).max(.7).optional(),ancla13:z.number().min(0).max(150).optional(),talon:z.number().min(.75).max(1.3),valla:z.number().int().min(-2).max(3),bajada:z.number().int().min(-2).max(4),margen:z.number().min(0).max(.1),absorcion:z.number().min(-.3).max(.3),velocidad:z.number().min(16).max(24),mezcla:z.number().min(0).max(1).optional(),resorte:z.number().min(0).max(1).optional(),rodadura:z.number().min(0).max(1).optional(),apoyo12:z.number().min(0).max(.16).optional(),inclinar12:z.number().min(0).max(15).optional(),red12:z.boolean().optional(),alto12:z.number().min(0).max(1).optional(),variacion12:z.number().min(0).max(1.5).optional(),borde12:z.number().min(-.02).max(.025).optional(),suela11:z.number().min(0).max(.08).optional(),reserva11:z.number().min(0).max(.05).optional(),semilla11:z.number().int().min(0).max(2147483647).optional(),aporte11:z.number().positive().max(1).optional(),filtro11:z.number().min(.2).max(2).optional(),liberar:z.boolean().optional(),conservador:z.boolean().optional()}).strict().optional(),
  estilo:z.enum(estilos).optional().describe('Dirección corporal intercambiable. Potencia, precisión o impulso.'),orden:z.string().min(10).max(500)}
 tool('octorig_trazar_circuito','Planifica un recorrido a partir del bípedo y la geometría del circuito. Metros, Y vertical y +Z de avance.',entrada,a=>trazar(fs.readFileSync(assetPath(a.file)),fs.readFileSync(assetPath(a.entorno)),a.orden,a.estilo,a))
 tool('octorig_correr_circuito','Encadena carrera, salto libre, doble apoyo, subida, descenso elegido según la geometría, lateral y voz. Ajusta rodillas, reparto de carga y aterrizajes y devuelve el resumen de recepciones con avisos.',{
  ...entrada,sha256:hash,huellaEntorno:hash,avisosOrigen:z.array(z.string().max(250)).max(32).optional(),voice:pista,marcas
 },a=>launch(async progress=>{
  const b=fs.readFileSync(assetPath(a.file)),audio=wav(a.voice),obstaculo=fs.readFileSync(assetPath(a.entorno))
  verificar(huella(b)===a.sha256&&huella(obstaculo)===a.huellaEntorno,'Ha cambiado el actor o el circuito')
  verificar(a.marcas.duration<=2.4167,'La réplica no cabe en este plano')
  progress(0,4,'Resolver trayecto y contactos')
  let plan=trazar(b,obstaculo,a.orden,a.estilo,a)
  const automatico=a.autocorregir??(plan.ajuste.match13&&!a.ajuste)
  let autocorreccion,diagnostico
  if(automatico){
   if(a.ajuste||!plan.ajuste.match13)throw Error('Autocorrección incompatible con reproducción exacta o modelos anteriores')
   diagnostico=path.join(renders,'propuestas-'+randomUUID())
   autocorreccion=await corregir13(b,obstaculo,a,audio,a.marcas,diagnostico,progress)
   plan=trazar(b,obstaculo,a.orden,a.estilo,{...a,generativo:undefined,ajuste:autocorreccion.ajuste})
  }
  const {bytes,informe:r,orco}=atleta(b,plan,audio,a.marcas,(bytes,p)=>acrobatica(bytes,p,{marcas:a.marcas,audio}))
  progress(1,4,'Integrar anatomía, ropa y accesorios')
  const emocion=expresar(bytes,r,plan)
  r.emocion.rostro=emocion.informe
  let previo=orco?fs.readFileSync(assetPath(tejido(emocion.bytes,r,clip).file)):emocion.bytes
  if(!orco){
   const c=comisura(previo,clip,r.boca3D)
   r.comisura=c.informe;r.boca3D=c.informe.despues;previo=c.bytes
  }
  const ajuste=accesorios(previo,r),inercia=secundarios08(ajuste.bytes,r)
  r.inercia=inercia.informe
  const anclaje=subclaves(inercia.bytes,r,plan)
  const final=anclaje.bytes,actor=activo(final,'circuito')
  r.subclaves=anclaje.informe
  r.accesorios=ajuste.informe
  progress(2,4,'Auditar malla y dinámica')
  const control=controlCircuito(final,plan,r),fisica=auditarDinamica(final,r)
  const recepciones=auditarRecepciones(final,r,control,fisica)
  const origen=a.avisosOrigen||[],avisos=[...new Set([...control.avisos,...fisica.avisos,...recepciones.avisos,...origen.filter(x=>x!=='cruces_pendientes'||r.boca3D.estado!=='sin_cruces_muestreados')])]
  if(r.accesorios.ojos.estado==='revisar')avisos.push('Revisar cierre ocular')
  if(r.accesorios.ojos.estado==='sin paneles compatibles')avisos.push('Párpados sin auditoría de paneles')
  if(orco?(r.boca3D.despues.cruces||r.boca.cruces||r.boca.mayor<5):(r.boca3D.estado!=='sin_cruces_muestreados'||Math.max(...r.aperturas)<.08))avisos.push('Revisar boca')
  progress(3,4,'Sonorizar apoyos')
  const apoyos=[...r.apoyos.map(p=>({...p,nivel:plan.recepciones.includes(p.inicio)?1.15:.54})),...r.contactos.map(p=>({...p,nivel:.4}))]
  const mezcla=sala(audio,{...r,apoyos},a.marcas.duration),voice='pista-'+huella(mezcla).slice(0,24)+'.wav'
  const out=path.join(assets,voice)
  if(!fs.existsSync(out))fs.writeFileSync(out,mezcla,{flag:'wx'})
  else verificar(wav(voice).equals(mezcla),'Conflicto de mezcla')
  return {...actor,clip,voice,diagnostico,estilo:plan.estilo,emocion:plan.emocion,maniobras:plan.maniobras,eventos:plan.eventos,avisos,recepciones:recepciones.resumen,viable:fisica.viable,informe:guardar({autocorreccion,schema:'octorig.circuito/4',fuente:a.sha256,obstaculo:huella(obstaculo),audio:huella(audio),plan,control,fisica,recepciones,accion:r,actor,voice,avisos,origen},'circuito')}
 }))
}
