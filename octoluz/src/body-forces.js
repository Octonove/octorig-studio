// SPDX-License-Identifier: MIT
const g=9.81
const cruz=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
export function contorno(puntos){
  const lista=puntos.slice().sort((a,b)=>a.x-b.x||a.z-b.z)
  const mitad=arr=>{
    const pila=[]
    for(const p of arr){
      while(pila.length>1&&cruz(pila.at(-2),pila.at(-1),p)<=0)pila.pop()
      pila.push(p)
    }
    pila.pop()
    return pila
  }
  return [...mitad(lista),...mitad(lista.reverse())]
}

// Descomposición no negativa del centro de presión en el polígono.
// Cada vértice conserva la identificación de su pata. Si la presión está
// fuera no hay reparto factible y se declara, sin recortar el resultado.
export function distribuir(puntos,p,n){
  const borde=contorno(puntos)
  if(borde.length<3)return null
  const cuenta=Array(n).fill(0)
  for(const a of borde)cuenta[a.pata]++
  const numero=cuenta.filter(Boolean).length
  const centro={x:0,z:0}
  for(const a of borde){
    centro.x+=a.x/(numero*cuenta[a.pata])
    centro.z+=a.z/(numero*cuenta[a.pata])
  }
  for(const [i,a] of borde.entries()){
    const b=borde[(i+1)%borde.length],area=cruz(centro,a,b)
    if(area<=1e-14)continue
    const u=cruz(centro,p,b)/area,v=cruz(centro,a,p)/area,w=1-u-v
    if(Math.min(u,v,w)<-1e-9)continue
    const partes=cuenta.map(q=>q?Math.max(0,w)/numero:0)
    partes[a.pata]+=Math.max(0,u)
    partes[b.pata]+=Math.max(0,v)
    const suma=partes.reduce((x,y)=>x+y)
    return partes.map(f=>f/suma)
  }
  return null
}

// Dinámica inversa puntual desde las claves del GLB, sin filtro temporal.
// No se conoce la masa del modelo. Las reacciones se dan en N/kg.
export function medirFuerzas(filas,fps,patas){
  const muestras=[]
  const resumen={minNormal:null,maxNormal:null,friccionNecesaria:0,sinCompresion:0,sinReparto:0}
  for(let i=1;i<filas.length-1;i++){
    const {c,soporte}=filas[i]
    const a=filas[i+1].c.clone().add(filas[i-1].c).addScaledVector(c,-2).multiplyScalar(fps**2)
    const normal=g+a.y
    resumen.minNormal=Math.min(resumen.minNormal??normal,normal)
    resumen.maxNormal=Math.max(resumen.maxNormal??normal,normal)
    let apoyo=null,presion=null
    if(normal>0){
      resumen.friccionNecesaria=Math.max(resumen.friccionNecesaria,Math.hypot(a.x,a.z)/normal)
      const p=c.clone().addScaledVector(a,-c.y/normal)
      presion=[p.x,p.z]
      apoyo=distribuir(soporte,p,patas.length)?.map(t=>normal*t)??null
    }else resumen.sinCompresion++
    if(!apoyo)resumen.sinReparto++
    muestras.push({frame:i,reaccion:[a.x,normal,a.z],presion,normalPorPata:apoyo})
  }
  return {unidades:'N/kg',patas,resumen,muestras}
}
