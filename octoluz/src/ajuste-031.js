// SPDX-License-Identifier: MIT
// Cota mínima de la trayectoria de una banda. Una elevación constante en
// todo el meridiano hincha los párpados en las zonas casi planas del iris.
export function arcoNecesario(puntos,centro,raiz,limite){
 let arco=0
 for(const {s,d} of puntos){
   const b=4*s*(1-s),margen=.006+.009*(1-s*s)
   const falta=d+margen-((1-s)*centro+s*raiz)
   if(b>1e-8)arco=Math.max(arco,falta/b)
   else if(falta>1e-7)return limite
 }
 // Dos milésimas del ancho absorben redondeo e interpolación del paño.
 return Math.min(limite,arco+.002)
}
// No intercambiar un destello de movilidad por perder una acción, un pie o un giro.
export function comprobarPaso(base,candidato){
 const faltas=[]
 if(!(candidato.avance>=.82*base.avance))faltas.push('avance')
 if(base.frames!==candidato.frames||base.fps!==candidato.fps)faltas.push('reloj')
 if(!candidato.fisica?.viable||candidato.fisica.sinReparto>0)faltas.push('carga')
 if(!(candidato.maxAngulo<22))faltas.push('articulación')
 return faltas
}
