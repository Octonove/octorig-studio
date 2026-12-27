// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {assetPath,renders} from './files.js'
import {vistasLabio,superficieLabial} from './reconstruir-boca.js'
import {vistaIA} from './vista-ia.js'
import {esCuadrupedo} from './quad.js'

const pixel=z.tuple([z.number().int().min(0).max(767),z.number().int().min(0).max(767)])
export const guia=z.object({hash:z.string().regex(/^[0-9a-f]{64}$/),ojos:z.tuple([pixel,pixel]).optional(),boca:pixel,comisuras:z.tuple([pixel,pixel]).optional()}).refine(g=>g.ojos||g.comisuras,'Indica dos ojos o dos comisuras')
export function instalarGuia(tool){
 tool('octorig_observar','Proyecta el GLB neutro, sin predicciones. La IA del cliente puede mirar el PNG y devolver guia con hash, ojos y boca al actuar. Solo ejes +Y arriba y +Z al frente.',
 {file:z.string(),perfiles:z.boolean().default(false)},({file,perfiles})=>{
  const b=fs.readFileSync(assetPath(file)),v=vistaIA(b,esCuadrupedo(b)),archivo=path.join(renders,randomUUID()+'.png')
  fs.writeFileSync(archivo,v.foto,{flag:'wx'})
  const vistas=[]
  if(perfiles)vistasLabio(v,(g,png)=>{
    const f=path.join(renders,randomUUID()+'.png')
    fs.writeFileSync(f,png,{flag:'wx'})
    vistas.push({angulo:g,archivo:f})
  })
  return {png:archivo,archivo,vistas,hash:v.hash,lado:768,origen:'top left',lectura:'Find both pupils, left to right, and the line or opening of the mouth, in pixels. If the eyes cannot be told apart, use boca and comisuras (the two corners of the mouth) from the front. If the mouth is hidden, leave the guide out.'}
 })
}
export function proyectarGuia(bytes,dato,op){
 const g=guia.parse(dato)
 if((op.up??'+Y')!=='+Y'||(op.front??'+Z')!=='+Z')throw Error('Ejes de guía incompatibles')
 const cuatro=esCuadrupedo(bytes),vista=vistaIA(bytes,cuatro),{hash,p}=vista
 if(hash!==g.hash)throw Error('La guía corresponde a otra imagen')
 const [a,b]=g.ojos||[]
 if(a&&(a[0]>=b[0]||Math.max(a[1],b[1])>=g.boca[1]))throw Error('Orden de órganos no válido')
 const punto3D=([x,y])=>{
   const punto=p.point(x,y)
   if(!punto.every(Number.isFinite))throw Error('La guía cae fuera de la malla')
   return punto
 }
 const labios=punto3D(g.boca)
 const puntos=[a?punto3D(a):null,b?punto3D(b):null,labios]
 if(g.comisuras)puntos.apoyo=superficieLabial(vista,labios,g.comisuras.map(punto3D),cuatro)
 return puntos
}
function marcoGuia({transform:t}){
 if(!t||t.turnY!==0||t.sourceFront!=='+Z'||t.sourceUp!=='+Y')throw Error('La malla ha cambiado de ejes')
 return p=>p.map((x,k)=>(x-t.origin[k])*t.scale)
}
// Las marcas construyen la cara cuando el detector no encuentra ninguna, o cuando la que
// encuentra está lejos de las tres. Los tamaños respecto a la separación de los ojos son
// los que miden face-projection.js en personas y skull.js en cuadrúpedos.
export function elegirCara(anatomia,puntos,rig,cuatro){
 const llevar=marcoGuia(rig),[a,b,boca]=puntos.map(p=>p&&llevar(p)),{apoyo}=puntos
 const separar=(p,q)=>Math.hypot(...p.map((x,k)=>x-q[k]))
 if(anatomia){
   const organos=[...anatomia.eyes].sort((p,q)=>p.center[0]-q.center[0]).concat(anatomia.mouths)
   if(organos.length!==3||!a||[a,b,boca].some((p,i)=>separar(p,organos[i].center)<=.075*rig.height))return anatomia
 }
 const s=a&&separar(a,b),ancho=apoyo?apoyo.ancho*rig.transform.scale:(cuatro?.52:.87)*s
 const ojo=cuatro?{width:.31*s,height:.245*s,semantic:'órbita en varias vistas'}:{width:.47*s,height:.185*s,semantic:'iris'}
 return {eyes:a?[a,b].map(center=>({center,width:ojo.width,height:ojo.height,confidence:1,evidence:{semantic:ojo.semantic,completo:!cuatro}})):[],
   mouths:[{center:boca,width:ancho,height:.22*ancho,curve:apoyo?apoyo.curva*rig.transform.scale:0,kind:'lips',gap:0,confidence:1,
     evidence:{semantic:cuatro?'borde maxilar':'surco'}}],
   method:'variable',confidence:1,oralOnly:!a,issues:[],audit:{seleccion:'marcas de la IA'}}
}
export function orientar(anatomia,puntos,rig,aplicar){
 const llevar=marcoGuia(rig),t=rig.transform
 const formas=[...anatomia.eyes].sort((a,b)=>a.center[0]-b.center[0]).concat(anatomia.mouths)
 if(formas.length!==3||anatomia.eyes.length!==2)throw Error('La guía requiere dos ojos y una boca')
 const cambios=formas.map((o,i)=>{
   if(!puntos[i])return {omitido:true,mover:false}
   const destino=llevar(puntos[i])
   const d=Math.hypot(...destino.map((x,k)=>x-o.center[k]))/rig.height
   const apoyo=i===2&&puntos.apoyo
   const apta=apoyo&&destino[1]<Math.min(...formas.slice(0,2).map(p=>p.center[1]))&&o.kind==='lips'
   const mover=aplicar&&d<=.075&&(apoyo?apta:d>.02)
   if(mover){
     // El objetivo de medida sigue fijo incluso al amortiguar el desplazamiento.
     o.center=i===2&&puntos.amortiguar?destino.map((v,k)=>v*.875+.125*o.center[k]):destino
     if(apta){
       o.width=apoyo.ancho*t.scale
       o.curve=apoyo.curva*t.scale
       o.height=Math.min(o.height,.32*o.width)
       o.evidence={...o.evidence,apoyoLabial:apoyo.visibles}
     }
   }
   return {destino,antes:d,mover,...(apoyo?{ancho:apoyo.ancho*t.scale,visible:apoyo.visibles}:{} )}
 })
 return cambios
}
export function comprobarGuia(anatomia,cambios,h){
 const formas=[...anatomia.eyes].sort((a,b)=>a.center[0]-b.center[0]).concat(anatomia.mouths)
 return cambios.map((o,i)=>o.omitido?o:({...o,despues:Math.hypot(...o.destino.map((x,k)=>x-formas[i].center[k]))/h}))
}
