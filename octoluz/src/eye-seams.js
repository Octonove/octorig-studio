// SPDX-License-Identifier: MIT
// Reconstruir conectividad geométrica al analizar un atlas dividido sin
// tocar índices, normales ni UV de la malla. No soldar por proximidad.
export function coserUV(pos,tri,uv,normales,grupos){
  if(!uv||!normales||pos.length>3*180000)return 0
  const n=pos.length/3,clave=new Map(),misma=new Float64Array(n),repetida=new Set()
  const raiz=k=>{while(grupos[k]!==k){grupos[k]=grupos[grupos[k]];k=grupos[k]}return k}
  for(let i=0;i<n;i++){
    const p=pos[3*i]+','+pos[3*i+1]+','+pos[3*i+2]
    if(!clave.has(p))clave.set(p,i)
    else repetida.add(clave.get(p))
    misma[i]=clave.get(p)
  }
  const pares=new Map(),grapas=new Map()
  // Coincidencia exacta en ambos extremos, orientación opuesta, normales
  // compatibles y cambio de coordenadas UV en los dos vértices.
  const mismo=(i,j)=>i!==j&&(uv[2*i]!==uv[2*j]||uv[2*i+1]!==uv[2*j+1])&&
    normales[3*i]*normales[3*j]+normales[3*i+1]*normales[3*j+1]+normales[3*i+2]*normales[3*j+2]>.93
  for(let i=0;i<tri.length;i+=3)for(let k=0;k<3;k++){
    const a=tri[i+k],b=tri[i+(k+1)%3],u=misma[a],v=misma[b]
    if(u===v||!repetida.has(u)||!repetida.has(v))continue
    const id=Math.min(u,v)*n+Math.max(u,v)
    if(!pares.has(id))pares.set(id,[])
    pares.get(id).push([a,b])
  }
  for(const aristas of pares.values()){
    if(aristas.length!==2)continue
    const [[a,b],[c,d]]=aristas
    if(misma[a]!==misma[d]||!mismo(a,d)||!mismo(b,c))continue
    const A=raiz(a),B=raiz(c)
    if(A===B)continue
    const id=Math.min(A,B)*n+Math.max(A,B)
    const puntos=grapas.get(id)??new Set()
    puntos.add(misma[a]);puntos.add(misma[b]);grapas.set(id,puntos)
  }
  let uniones=0
  for(const [id,puntos] of grapas)if(puntos.size>=4){
    const a=raiz(Math.floor(id/n)),b=raiz(id%n)
    if(a!==b){grupos[b]=a;uniones++}
  }
  return uniones
}
