// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {aceleracion} from './indicador11.js'
import {abrirGLB} from './face-glb.js'
import {trazar,acrobatica} from './acrobatica.js'

import {controlCircuito} from './control05.js'
import {auditarDinamica} from './dinamica05.js'
import {auditarRecepciones} from './recepcion06.js'
import {subclaves} from './subclaves06.js'
import {huella} from './personaje.js'
import {vistas09} from '../scripts/vistas09.js'

import {avance10} from './tutor10.js'
import {extraerPaso12,medir12} from './referencia12.js'
import patron from '../data/patron12.json' with {type:'json'}
import {contraste11,leerCuerpo11} from './contraste11.js'
import {coste13,ordenar13,proponer13} from './tutor13.js'
const leer=f=>JSON.parse(fs.readFileSync(f))
const guardar=(f,d)=>fs.writeFileSync(f,JSON.stringify(d,null,2),{flag:'wx'})
// El proceso no necesita una referencia de un actor ya visto.
// Cada intento pasa el mismo control de silueta, huesos, dinámica y malla.
export async function corregir13(raw,obs,opciones,audio,marcas,datos,progreso=()=>{}){
 const io=abrirGLB(raw);delete io.doc.animations
 const base=io.cerrar(),orden=opciones.orden
 const inicial=trazar(base,obs,orden,opciones.estilo,opciones),estilo=inicial.estilo
 if(!inicial.ajuste.match13)throw Error('La búsqueda requiere el modelo 13')
 const historial=[]
 for(let j=0;j<4;j++){
 progreso(j,4,'Evaluando gesto '+(j+1)+' de 4')
 const dir=path.join(datos,String(j))
 const ajuste=proponer13(historial,inicial.ajuste)
 const plan=trazar(base,obs,orden,estilo,{...opciones,generativo:undefined,ajuste})
 const {bytes:previo,informe:r}=acrobatica(base,plan,{audio,marcas})
 const {bytes,informe}=subclaves(previo,r,plan)
 r.subclaves=informe
 const c=controlCircuito(bytes,plan,r),alta=controlCircuito(bytes,plan,r,4),d=auditarDinamica(bytes,r)
 const u=auditarRecepciones(bytes,r,c,d)
 const salidas=await vistas09(bytes,dir,false)
 const informeVisual=path.join(dir,'vision.json')
 const cmd=spawnSync(process.env.OCTORIG_PYTHON||process.env.PYTHON||'python',['-B',fileURLToPath(new URL('../../tools/percepcion10.py',import.meta.url)),...salidas,informeVisual],{windowsHide:true,encoding:'utf8'})
 if(cmd.status!==0)throw cmd.error||Error(cmd.stderr)
 const v=leer(informeVisual)
 const choques=plan.ruta.flatMap((o,i)=>alta.cajas[o.id].penetracionMm>.01?[i]:[])
 const resultado={j,fuente:huella(raw),entorno:huella(obs),orden,estilo,ajuste,vuelos:plan.receta.vuelo,
  biomecanica:plan.biomecanica,actor:huella(bytes),recepciones:plan.recepciones,
  vision:{valido:v.valido,coste:v.coste,componentes:v.componentes,recomendaciones:v.recomendaciones,acciones:v.acciones},
  detalleSuelo:alta.suelo,malla96:alta.resumen,choques,cajas:alta.cajas.filter(a=>a.penetracionMm),suelo:alta.resumen.sueloMm,
  viable:d.viable,cantidad:u.resumen.cantidad,pico:u.resumen.picoEnPesos,angulo:r.maxAngulo,contraste:contraste11(bytes,r),generacion:r.locomocion.generativo,...aceleracion(bytes,r),carga:avance10(d),brazos:r.dinamica.brazos.correccionMaxGrados,picoResorteM:r.locomocion.musculos.picoM,
  avisos:[...new Set([...c.avisos,...alta.avisos,...d.avisos,...u.avisos])]}
 const posar=leerCuerpo11(bytes,r)
 resultado.multiple=medir12(resultado.contraste.pasos.map(p=>extraerPaso12(posar,p.inicio,p.fin,p.lado,r.fps)),patron)
 resultado.paso12=resultado.multiple.coste

 const f=plan.recepciones[3],antes=posar(f-1),despues=posar(f)
 resultado.llegada=Math.max(...['LeftFoot','RightFoot'].map(n=>antes[n].distanceTo(despues[n])*plan.fps))
 resultado.coste=coste13(resultado)
 guardar(path.join(dir,'evaluacion.json'),resultado)
 historial.push(resultado)
 }
 const elegido=ordenar13(historial)[0]
 if(!elegido)throw Error('Ninguna de las cuatro propuestas superó el control físico y visual. Revisa '+datos)
 const decision={generativo:true,seleccion:elegido.j,ajuste:elegido.ajuste,orden,estilo,coste:elegido.coste,actor:elegido.actor,historial:historial.map(x=>x.coste)}
 guardar(path.join(datos,'decision.json'),decision)
 return decision
}
