// SPDX-License-Identifier: MIT
// Reducir los cambios bruscos durante los ataques conservando cierres y pausas.
// La ventana se evalúa sobre los originales para no arrastrar latencia.
export function articular(valores,paso,fps,cierres){
 const original=valores.slice(),n=original.length/paso
 for(let f=1;f<n-1;f++){
   const k=f*paso,a=original[k-paso],b=original[k],c=original[k+paso]
   if(b===0||cierres.has(f)||original[k+1]>.95)continue
   const brusco=Math.min(1,Math.abs((a+c)-2*b)*fps/14)
   const peso=.125*brusco
   // Solo se amortigua el centro de una vocal, nunca se inicia una nueva.
   valores[k]=Math.max(0,Math.min(1,b+((a+c)/2-b)*peso))
   // La protrusión precede a la vocal redondeada. El labio inferior
   // queda libre durante las labiodentales.
   if(original[k+4]<.25&&!cierres.has(f+1))
     valores[k+2]+=.17*Math.max(0,original[k+2+paso]-original[k+2])
 }
}
