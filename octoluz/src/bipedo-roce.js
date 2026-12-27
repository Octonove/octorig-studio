// SPDX-License-Identifier: MIT
import {medirPinza,reservarHolgura} from './mano.js'

// Una palma sin dedos activos puede rozar el asa, nunca sostenerla
// por oposición. Mantener el rechazo físico aunque se eviten cruces.
export function despejarPalma(perfil,pose,interaccion){
 const {pinza,inicio}=interaccion,{rig,planes}=perfil
 if(!pinza?.barrido?.despues||!rig.pinza||pinza.solucion.lectura.dedos.length)return
 const {centro,medir}=rig.pinza
 pose(rig,planes[inicio])
 const puntos=medir(rig.limbs[1].arm[2]),original=centro.clone()
 if(puntos.some(x=>x.id&&x.id!=='Palma'))return
 let mejor
 for(const r of [.001,.0015,.002,.003,.004,.006])for(let i=0;i<16;i++){
   const a=i*Math.PI/8,c=original.clone()
   c.y+=r*Math.cos(a);c.z+=r*Math.sin(a)
   const lectura=medirPinza(puntos,c,.0008)
   if(lectura.cruces||lectura.penetran||lectura.min<.001||lectura.min>.00265)continue
   const coste=r+.65*Math.abs(lectura.min-.0014)
   if(!mejor||coste<mejor.coste)mejor={coste,c,lectura}
 }
 if(!mejor)return
 const anterior=pinza.barrido
 centro.copy(mejor.c)
 reservarHolgura(perfil,pose,interaccion)
 if(pinza.barrido.despues>=anterior.despues){
   centro.copy(original)
   pinza.barrido=anterior
   return
 }
 pinza.solucion.centro=centro.toArray()
 pinza.solucion.lectura=mejor.lectura
 pinza.roce={anterior,desplazamientoMM:1000*centro.distanceTo(original),oposicion:false}
}
