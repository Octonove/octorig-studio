// SPDX-License-Identifier: MIT
import {geometry,project,png} from './face-view.js'
import {createHash} from 'node:crypto'
import {unificar} from './body.js'
import {abrirGLB} from './face-glb.js'
export function vistaIA(bytes,cuatro){
 const {doc}=abrirGLB(bytes),[p0,...resto]=doc.meshes?.flatMap(m=>m.primitives)??[]
 // Las mallas de menos de 1000 vértices entran tal cual, igual que en el rig de cuadrúpedos.
 const pequena=p0&&!resto.length&&doc.accessors[p0.attributes.POSITION]?.count<1000
 const geo=geometry(pequena?bytes:unificar(bytes)),lado=768
 let lo=Infinity,hi=-Infinity,min=Infinity,max=-Infinity
 for(let k=0;k<geo.pos.length;k+=3){
   lo=Math.min(lo,geo.pos[k+1]);hi=Math.max(hi,geo.pos[k+1])
   min=Math.min(min,geo.pos[k]);max=Math.max(max,geo.pos[k])
 }
 const alto=hi-lo
 if(!(alto>0&&Number.isFinite(alto)))throw Error('Altura no válida')
 const cuadro={cols:lado,rows:lado,top:hi+.025*alto,span:alto*(cuatro?.84:.25),cx:(min+max)/2}
 const p=project(geo,cuadro)
 const foto=png(lado,lado,p.rgb)
 const hash=createHash('sha256').update(bytes).update(foto).digest('hex')
 return {hash,foto,cuadro,p,alto,geo}
}
