// SPDX-License-Identifier: MIT
// En la comisura sellada, dos coronas de la mucosa se pueden reducir
// a las mismas coordenadas por cuantización del GLB. Separar únicamente
// la cara interna. Ni la superficie facial ni el borde de sellado se tocan.
import {abrirGLB} from './face-glb.js'
import {revisarArcadas} from './arcadas03.js'

export function comisura(bytes,clip='parkour',antes=revisarArcadas(bytes,clip)){
 const base={bytes,informe:{estado:'conservado',antes,despues:antes}}
 if(!antes?.pares?.['labioSuperior-labioInferior']?.cruces)return base
 const io=abrirGLB(bytes),m=io.doc.meshes[0]
 const p=m.primitives.find(a=>a.extras?.octoluzOral?.length)
 const oral=p?.extras?.octoluzOral?.[0],perfil=m.extras.labios34
 if(oral?.metodo!=='arcadas/1'||perfil?.metodo!=='bermellon/1'||perfil.filas!==oral.bordes||perfil.verticesNuevos!==oral.bordes*4)return base
 const pos=p.attributes.POSITION,P=io.leer(pos,'VEC3').slice()
 const w=m.extras.octoluzPiel?.boca?.[0]?.[3]
 if(!Number.isFinite(w)||w<=0)return base
 const ancho=Math.min(.00018,.002*w)
 const injerto=P.length/3-perfil.verticesNuevos
 let cambios=0,maximo=0
 for(let j=0;j<oral.bordes;j++){
  const i=j*15
  const gap=P[3*(i+1)+1]-P[3*(i+13)+1]
  if(gap>=ancho||gap< -ancho)continue
  const d=.5*(ancho-gap)
  for(const s of [-1,1]){
   // Atenuar la expansión en dirección al fondo de la garganta.
   for(let k=1;k<=6;k++){
    const v=i+(s===1?k:14-k)
    P[3*v+1]+=s*d*Math.min(1,(7-k)/3)
   }
   for(let k=0;k<2;k++){
    const v=injerto+4*j+(s===1?0:2)+k
    P[3*v+1]+=s*d*(k+1)/3
   }
  }
  cambios++
  maximo=Math.max(maximo,d*1000)
 }
 if(!cambios)return base
 io.atributo(P,'VEC3',{rango:true,target:34962,sustituir:pos})
 const salida=io.cerrar(),despues=revisarArcadas(salida,clip)
 const aceptar=despues.estado==='sin_cruces_muestreados'&&despues.muestras===antes.muestras
 return {bytes:aceptar?salida:bytes,informe:{estado:aceptar?'corregido':'revisar',filas:cambios,maximoMm:maximo,antes,
   despues:aceptar?despues:antes,descartado:aceptar?undefined:despues}}
}
