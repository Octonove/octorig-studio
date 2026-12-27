// SPDX-License-Identifier: MIT
import {Quaternion} from 'three'
import {enlazarBrazo} from './brazos10.js'

// Proyección de la pierna libre antes de la última resolución de equilibrio.
// El algoritmo de las bisagras de brazo admite también rotaciones de la pierna.
// La posición y orientación del apoyo enteras son condiciones de contorno.
export function liberar10(giros,cambios,conservador=false,filtro=1){
 const resultado=[]
 for(const lado of ['Left','Right']){
  const tramos=cambios.filter(p=>p.lado===lado)
  for(const sufijo of ['UpLeg','Leg','Foot']){
   const {nombre,values}=giros.find(g=>g.nombre===lado+sufijo)
   const q=Array.from({length:values.length/4},(_,j)=>new Quaternion().fromArray(values,4*j).normalize())
   const libres=tramos.flatMap(({A,B})=>Array.from({length:B-A-1},(_,k)=>k+A+1)).filter(f=>f>=2&&f<q.length-2)
   const suave=enlazarBrazo(q,libres,.55/(filtro*filtro))
   let maximo=0
   for(const f of libres){
    const angulo=suave[f].angleTo(q[f])
    const limite=filtro*(conservador?.60:1)*(sufijo==='Foot'?8:5)*Math.PI/180
    const corregida=q[f].clone().slerp(suave[f],Math.min(conservador?.58:.93,limite/Math.max(1e-8,angulo))).normalize()
    maximo=Math.max(maximo,corregida.angleTo(q[f])*180/Math.PI)
    corregida.toArray(values,4*f)
   }
   resultado.push({nombre,claves:libres.length,maximo})
  }
 }
 return resultado
}
