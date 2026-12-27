// SPDX-License-Identifier: MIT
// En una arcada fija y otra rígida, la proyección de cualquier vértice
// es cuadrática en la apertura. Una separación en toda la curva también
// separa cualquier segmento lineal interpolado entre muestras del GLB.
const producto=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const diferencia=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const ejes=[]
for(let x=0;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
  if(x===0&&(y<0||y===0&&z<=0))continue
  const n=Math.hypot(x,y,z)
  ejes.push([x/n,y/n,z/n])
}
ejes.sort((a,b)=>Math.max(...b)-Math.max(...a))
function extremo(c,n){
  const u=producto(c.d,n),a=producto(c.q,n)
  if(a<0&&u>0&&u<-2*a)return -.5*u/a
  return u+a>0?1:0
}
function punto(c,t){
  return [0,1,2].map(k=>c.p[k]+t*(c.d[k]+c.q[k]*t))
}
function soporte(c,n){
  const t=extremo(c,n)
  return producto(c.p,n)+t*(producto(c.d,n)+t*producto(c.q,n))
}
// Buscar una dirección adicional de separación. Los iterados aproximan
// el punto más cercano a cero en la diferencia de envolventes. Únicamente
// se acepta un plano cuando separa todos los vértices durante todo el barrido.
export function separados(fija,movil,margen){
  let n=diferencia(fija[0],movil[0].p)
  for(let paso=0;paso<96;paso++){
    let a=fija[0],b=movil[0]
    for(const v of fija)if(producto(v,n)<producto(a,n))a=v
    for(const v of movil)if(soporte(v,n)>soporte(b,n))b=v
    const s=diferencia(a,punto(b,extremo(b,n)))
    if(producto(s,n)>margen*Math.sqrt(producto(n,n)))return true
    const r=diferencia(n,s),l=producto(r,r)
    if(!l)return false
    const t=Math.max(0,Math.min(1,producto(n,r)/l))
    if(!t)return false
    n=n.map((x,i)=>x-t*r[i])
  }
  return false
}
function caras(tri,tabla){
  return tri.map(ids=>{
    const v=ids.map(i=>tabla.get(i))
    const inf=ejes.map((_,j)=>Math.min(v[0].inf[j],v[1].inf[j],v[2].inf[j]))
    const sup=ejes.map((_,j)=>Math.max(v[0].sup[j],v[1].sup[j],v[2].sup[j]))
    return {inf,sup,p:v.map(x=>x.p)}
  }).sort((a,b)=>a.inf[0]-b.inf[0])
}
export function barridoDental(pos,conjunto){
  const {alta,baja,ancho,superior,inferior}=conjunto
  const margen=.001*ancho
  const origen=i=>[pos[3*i],pos[3*i+1],pos[3*i+2]]
  const arriba=caras(superior,new Map(alta.ids.map(i=>{
    const p=origen(i),s=ejes.map(n=>producto(p,n))
    return [i,{inf:s,sup:s,p}]
  })))
  const abajo=baja.ids.map(i=>[i,origen(i)])
  const negativos=ejes.map(n=>n.map(x=>-x))
  return mover=>{
    const tabla=new Map()
    for(const [i,v] of abajo){
      const [b,,c,a]=mover(i,v)
      const p=v.map((x,j)=>x+a[j]),d=b.map((x,j)=>x-a[j]+4*c[j]),q=c.map(x=>-4*x)
      const curva={p,d,q}
      tabla.set(i,{p:curva,inf:negativos.map(n=>-soporte(curva,n)),sup:ejes.map(n=>soporte(curva,n))})
    }
    const bajas=caras(inferior,tabla)
    let inicio=0,refinados=0
    for(const r of bajas){
      while(inicio<arriba.length&&arriba[inicio].sup[0]+margen<r.inf[0])inicio++
      candidato:for(let j=inicio;j<arriba.length;j++){
        const a=arriba[j]
        if(a.inf[0]>r.sup[0]+margen)break
        for(let k=0;k<ejes.length;k++)if(a.sup[k]+margen<r.inf[k]||r.sup[k]+margen<a.inf[k])continue candidato
        if(++refinados>12000||!separados(a.p,r.p,margen))return {libre:false,refinados}
      }
    }
    return {libre:true,refinados,margen}
  }
}
