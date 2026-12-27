// SPDX-License-Identifier: MIT
import {ramasBajas} from './superficies32.js'

// Las mangas en pose A pueden acercarse a una prenda sin pertenecer a ella.
// Reconstruir sólo el parche que cambia bruscamente de cadena esquelética.
export function protegerMangas(p,h,{tri,raw},fit,{indices,weights}){
  if(fit.pose!=='A'||!tri?.count||tri.count>1800000||p.length>900000)return
  const lados=['Left','Right']
  const puntos=n=>lados.map(l=>fit.joints.find(j=>j.name===l+n)?.position.map(v=>v/h))
  const brazos=puntos('Arm'),manos=puntos('Hand'),codos=puntos('ForeArm')
  if([...brazos,...manos,...codos].some(v=>!v))return
  const techo=Math.min(...brazos.map(b=>b[1]))-.06
  if(manos.some((v,i)=>Math.abs(v[0])<.17||v[1]>techo-.11||v[1]<.28||codos[i][1]<v[1]+.045))return
  const t=Uint32Array.from({length:tri.count},(_,k)=>raw.readUIntLE(tri.start+k*tri.stride,tri.size??4))
  const cadenas=fit.joints.map(j=>/^(Left|Right)(Hand|ForeArm|Arm|Shoulder)/.test(j.name)?(j.name.startsWith('Left')?1:2):0)
  const n=p.length/3,brazo=new Float64Array(n)
  for(let i=0;i<n;i++)for(let k=4*i;k<4*i+4;k++)if(cadenas[indices[k]])brazo[i]+=weights[k]
  const aristas=[]
  for(let k=0;k<t.length;k++){
    const a=t[k],b=t[k%3===2?k-2:k+1]
    if(Math.max(p[3*a+1],p[3*b+1])>h*(techo-.036))continue
    const cambio=Math.abs(brazo[a]-brazo[b])
    if(cambio<.045)continue
    const d=Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2])/h
    if(d>.00005&&cambio/d>36)aristas.push([a,b])
  }
  if(!aristas.length)return
  const {rama,componentes}=ramasBajas(p,h,t,manos,techo)
  const activas=new Set()
  for(const [a,b] of aristas)if(rama[a]&&rama[a]===rama[b])activas.add(rama[a])
  if(!activas.size)return
  // No modificar dedos ni poner pesos en el vacío. Interpolar desde la propia
  // rama hasta las muestras que han perdido casi toda su influencia de brazo.
  const parche=new Set(),vecinos=new Map()
  for(let i=0;i<n;i++){
    if(!activas.has(rama[i]))continue
    const y=p[3*i+1]/h
    if(y>=techo-.027||y<manos[rama[i]-1][1]+.028||brazo[i]>=.99999)continue
    parche.add(i);vecinos.set(i,new Set())
  }
  if(!parche.size||parche.size>25000)return
  for(let k=0;k<t.length;k++){
    const a=t[k],b=t[k%3===2?k-2:k+1]
    if(a===b||rama[a]!==rama[b])continue
    vecinos.get(a)?.add(b);vecinos.get(b)?.add(a)
  }
  const canal=i=>[0,1,2,3].map(d=>4*i+d).filter(k=>cadenas[indices[k]]===rama[i]&&weights[k]>0)
  const sinResolver=new Set()
  for(const i of parche){
    const seleccion=canal(i),suma=seleccion.reduce((s,k)=>s+weights[k],0)
    if(suma<.05){sinResolver.add(i);continue}
    for(let k=4*i;k<4*i+4;k++)weights[k]=cadenas[indices[k]]===rama[i]?weights[k]/suma:0
  }
  const faltantes=sinResolver.size
  for(let paso=0;paso<24&&sinResolver.size;paso++){
    const nuevos=[]
    for(const i of sinResolver){
      const frecuencias=new Map()
      for(const j of vecinos.get(i)){
        if(sinResolver.has(j))continue
        for(const k of canal(j))frecuencias.set(indices[k],(frecuencias.get(indices[k])??0)+weights[k])
      }
      const pares=[...frecuencias].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const total=pares.reduce((s,q)=>s+q[1],0)
      if(!total)continue
      nuevos.push(i)
      for(let d=0;d<4;d++){
        indices[4*i+d]=pares[d]?.[0]??0
        weights[4*i+d]=(pares[d]?.[1]??0)/total
      }
    }
    if(!nuevos.length)break
    for(const i of nuevos)sinResolver.delete(i)
  }
  return {metodo:'componente libre bajo la axila',techo,componentes,
    lados:[...activas].map(i=>lados[i-1]),cambiados:parche.size-sinResolver.size,
    interpolados:faltantes-sinResolver.size,pendientes:sinResolver.size}
}
