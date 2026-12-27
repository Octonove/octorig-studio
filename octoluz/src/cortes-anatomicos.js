// SPDX-License-Identifier: MIT
// Intersecciones de triángulos con planos paralelos. Cada fila conserva los
// contornos separados incluso si uno de sus dos perfiles oculta al otro.
export function cortar(p,h,{tri,raw},{eje=1,desde=.015,hasta=.89,paso=.005}={}){
  const n=Math.floor((hasta-desde)/paso)+1
  const filas=Array.from({length:n},(_,i)=>({nivel:desde+paso*i,nodos:new Map()}))
  const a=eje===0?1:0,b=eje===2?1:2
  const id=i=>3*raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)
  // Una costura UV no separa un brazo. Unir sólo los extremos del corte
  // que coinciden espacialmente al redondear a una millonésima de estatura.
  function nodo(f,i,j,y){
    const t=(y-p[i+eje])/(p[j+eje]-p[i+eje])
    const x=(p[i+a]+t*(p[j+a]-p[i+a]))/h,z=(p[i+b]+t*(p[j+b]-p[i+b]))/h
    const llave=Math.round(x*1e6)*4194304+Math.round(z*1e6)
    let o=f.nodos.get(llave)
    if(!o){
      o={x,z,padre:null}
      f.nodos.set(llave,o)
    }
    while(o.padre){
      if(o.padre.padre)o.padre=o.padre.padre
      o=o.padre
    }
    return o
  }
  let cruces=0
  for(let i=0;i<tri.count;i+=3){
    const v=id(i),w=id(i+1),u=id(i+2)
    const r=p[v+eje],s=p[w+eje],t=p[u+eje]
    const inicio=Math.max(0,Math.ceil((Math.min(r,s,t)/h-desde)/paso))
    const fin=Math.min(n,Math.ceil((Math.max(r,s,t)/h-desde)/paso))
    for(let k=inicio;k<fin;k++){
      if(++cruces>700000)return []
      const f=filas[k],y=f.nivel*h
      const x=r<=y,z=s<=y,d=t<=y
      if(x===z&&x===d)continue
      const uno=x!==z?nodo(f,v,w,y):nodo(f,v,u,y)
      const dos=z!==d?nodo(f,w,u,y):nodo(f,v,u,y)
      if(uno!==dos)uno.padre=dos
    }
  }
  return filas.map(({nivel,nodos})=>{
    const partes=new Map()
    for(const o of nodos.values()){
      let i=o
      while(i.padre)i=i.padre
      if(i!==o)o.padre=i
      if(!partes.has(i))partes.set(i,{x0:o.x,x1:o.x,z0:o.z,z1:o.z,n:0})
      const q=partes.get(i)
      q.x0=Math.min(q.x0,o.x);q.x1=Math.max(q.x1,o.x)
      q.z0=Math.min(q.z0,o.z);q.z1=Math.max(q.z1,o.z)
      q.n++
    }
    const contornos=Array.from(partes.values()).filter(o=>o.n>=3).map(o=>({...o,
      x:(o.x0+o.x1)/2,y:nivel,z:(o.z0+o.z1)/2,ancho:o.x1-o.x0,fondo:o.z1-o.z0}))
    return {nivel,contornos}
  })
}
