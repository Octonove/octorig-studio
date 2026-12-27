// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {esferaTriangulo} from './ccd.js'

// Puntos superficiales de ambas manos contra caras del tronco vestido.
// Se mide sobre los pesos finales. Los límites de muestreo se hacen explícitos.
export function vigilarTejido({doc,leer,vertice}){
 const p=doc.meshes[0].primitives[0],a=p.attributes
 const t=leer(p.indices,'SCALAR',[5121,5123,5125]),ids=leer(a.JOINTS_0,'VEC4',[5121,5123]),w=leer(a.WEIGHTS_0,'VEC4')
 const nombres=doc.skins[0].joints.map(i=>doc.nodes[i].name)
 const tronco=new Uint8Array(ids.length/4),caras=[],manos=[[],[]]
 for(let i=0;i<ids.length;i+=4){
    let j=i
    for(let k=i+1;k<i+4;k++)if(w[k]>w[j])j=k
    const n=nombres[ids[j]]
    if(/^(Spine|Hips)/.test(n))tronco[i/4]=1
    if(/Hand/.test(n))manos[n.startsWith('Left')?0:1].push(i/4)
 }
 for(let k=0;k<t.length;k+=3)if(tronco[t[k]]&&tronco[t[k+1]]&&tronco[t[k+2]])caras.push(k)
 const informe={caras:caras.length,radio:.0015,pruebas:0,intervalos:0,primerContacto:null}
 const salto=Math.max(1,Math.ceil(caras.length/8200))
 const filas=caras.filter((_,k)=>k%salto===0).map(k=>[t[k],t[k+1],t[k+2]])
 const puntos=manos.flatMap(a=>a.filter((_,j)=>j%Math.max(1,Math.ceil(a.length/18))===0))
 const indices=[...new Set([...filas.flat(),...puntos])]
 Object.assign(informe,{carasMuestreadas:filas.length,muestrasMano:puntos.length})
 let ant=[],act=[]
 for(const k of indices){ant[k]=[0,0,0];act[k]=[0,0,0]}
 const v=new Vector3()
 function paso(f){
   for(const k of indices)vertice(k,v).toArray(act[k])
   if(f&&puntos.length){
     const limites=puntos.map(k=>[0,1,2].map(j=>[Math.min(ant[k][j],act[k][j])-informe.radio,Math.max(ant[k][j],act[k][j])+informe.radio]))
     let contacto=false
     for(const [a,b,c] of filas){
       const minX=Math.min(ant[a][0],act[a][0],ant[b][0],act[b][0],ant[c][0],act[c][0])
       const maxX=Math.max(ant[a][0],act[a][0],ant[b][0],act[b][0],ant[c][0],act[c][0])
       for(let i=0;i<puntos.length;i++){
          const l=limites[i]
          if(maxX<l[0][0]||minX>l[0][1])continue
          let fuera=false
          for(let d=1;d<3;d++){
            if(Math.min(ant[a][d],act[a][d],ant[b][d],act[b][d],ant[c][d],act[c][d])>l[d][1]||
               Math.max(ant[a][d],act[a][d],ant[b][d],act[b][d],ant[c][d],act[c][d])<l[d][0]){fuera=true;break}
          }
          if(fuera)continue
          const k=puntos[i]
          informe.pruebas++
          const hit=esferaTriangulo(ant[k],act[k],informe.radio,[ant[a],ant[b],ant[c]],[act[a],act[b],act[c]])
          if(hit){
            contacto=true
            if(!informe.primerContacto||f-1+hit.t<informe.primerContacto.f)informe.primerContacto={f:f-1+hit.t,k,cara:[a,b,c]}
          }
       }
     }
     if(contacto)informe.intervalos++
   }
   const tmp=ant;ant=act;act=tmp
 }
 return {paso,informe}
}
