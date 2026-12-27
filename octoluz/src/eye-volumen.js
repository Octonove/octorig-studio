// SPDX-License-Identifier: MIT
import {islas} from './body-islands.js'
import {superficie} from './eye-support.js'

// Distancias en diámetros locales. Los reflejos y la esclerótica clara
// pueden resultar más contrastados que una pupila ya situada en su globo.
// La presencia de una caja casi cúbica no acredita por sí sola el volumen.
export function volumenesOculares(pos,tri){
  if(pos.length>540000)return []
  let inferior=Infinity,superior=-Infinity
  for(let i=1;i<pos.length;i+=3){
    inferior=Math.min(inferior,pos[i]);superior=Math.max(superior,pos[i])
  }
  const alto=superior-inferior
  if(!(alto>0&&Number.isFinite(alto)))return []
  const volumenes=[]
  for(const {ids,tam,centro} of islas(pos,tri,alto)){
    if(ids.length<48||Math.min(...tam)<=0||Math.max(...tam)>1.21*Math.min(...tam))continue
    const centro3D=centro.map(x=>x*alto),diametros=tam.map(d=>d*alto)
    let suma=0
    const sectores=new Set()
    for(const i of ids){
      const x=(pos[i*3]-centro3D[0])/diametros[0]
      const y=(pos[i*3+1]-centro3D[1])/diametros[1]
      const z=(pos[i*3+2]-centro3D[2])/diametros[2]
      suma+=(Math.hypot(x,y,z)-.5)**2
      sectores.add(4*(x>0)+2*(y>0)+(z>0))
    }
    const error=Math.sqrt(suma/ids.length)
    if(error<.045&&sectores.size===8)volumenes.push({ids,centro3D,diametros,error})
  }
  return volumenes
}

// La posición está anclada solo si el polo anterior se alcanza sin
// atravesar otra pieza. Una superficie pintada mantiene la vía fotométrica.
export function apoyoDePupila(pos,tri,volumenes,o){
  const [x,y,z]=o.center,w=o.width,h=o.height
  const centrados=volumenes.filter(({centro3D:c,diametros:d})=>{
    if(d[0]<w*.77||d[0]>w*2.35||d[1]<h*.7||d[1]>h*2.6||z<=c[2])return false
    const radio=Math.hypot(...o.center.map((t,i)=>(t-c[i])/d[i]))
    return Math.abs(radio-.5)<.065
  })
  if(centrados.length!==1)return null
  const {ids,centro3D,diametros,error}=centrados[0]
  const isla=new Set(ids),leer=superficie(pos,tri,pos.length/3,{x,y,z,w,h},[],.23)
  if(!leer)return null
  let visibles=0
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const q=leer(.098*i,.098*j)
    if(q&&isla.has(q.a)&&Math.abs(q.d-z)<.23*w)visibles++
  }
  if(visibles<5)return null
  return {centro3D,diametros,error,visibles,vertices:ids.length}
}
