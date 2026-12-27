// SPDX-License-Identifier: MIT
// Una guía de la misma banda de piel debe acompañar el movimiento de su vecina.
// Los dedos separados y los pulgares conservan rotación independiente.
export function validarGrupos(grupos){
  const usados=new Set(),resultado=[]
  if(!Array.isArray(grupos))return resultado
  for(const g of grupos.slice(0,4)){
    if(!Array.isArray(g)||g.length<2||g.length>4||new Set(g).size!==g.length)continue
    const e=g.map(n=>['Index','Middle','Ring','Pinky'].indexOf(n))
    if(e.some((v,i)=>v<0||usados.has(v)||i&&v!==e[i-1]+1))continue
    for(const v of e)usados.add(v)
    resultado.push(g)
  }
  return resultado
}
export function flexionConjunta(grupos,valores){
  for(const g of grupos)for(let k=0;k<3;k++){
    const media=g.reduce((s,n)=>s+valores[n][k],0)/g.length
    for(const n of g)valores[n][k]=media
  }
  return valores
}
