// SPDX-License-Identifier: MIT
import {abrirGLB} from './face-glb.js'
import {labios34} from './labios34.js'
import {hocico34} from './hocico34.js'
import {soporte34} from './soporte34.js'
import {fauna33,parpados33} from './fauna33.js'

// Se recibe una actuación de OctoRig y su propio informe. La copia de origen
// permanece disponible para evaluar el cambio sin una segunda importación.
export function rostro34(bytes,report,remodelar=true,denticion=false){
 const c=report?.cara
 if(!c||report.falloCorporal||c.anatomy?.mouths?.length!==1)return bytes
 const e=abrirGLB(bytes).doc.meshes?.[0]?.extras
 if(!e||e.hocico34||e.labios34)return bytes
 const superficial=c.anatomy?.eyes?.length===2&&c.orbits?.length===2&&c.orbits.every(o=>o.mode==='surface-lids')
 const animal=report.perfil==='cuadrupedo'
 const base=superficial&&!e.fauna33&&!e.parpados33?(animal?fauna33:parpados33)(bytes,report,denticion):bytes
 if(!remodelar)return base
 return (animal?hocico34:labios34)(base,report)
}
export function describir34(bytes){
 const e=abrirGLB(bytes).doc.meshes?.[0]?.extras??{}
 return {boca:e.hocico34??e.labios34??null,parpados:(e.parpados33??e.fauna33)?.pliegues?.length??0,
   soporte:e.soporte34??null}
}
export function remodelar34(bytes,report){
 const salida=soporte34(rostro34(bytes,report),report)
 return {bytes:salida,remodelado:describir34(salida)}
}
