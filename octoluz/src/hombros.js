// SPDX-License-Identifier: MIT
const suave=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
// Una hombrera alta y una yema levantada pueden compartir altura con el
// cuello. Limitar la influencia de este último a la zona axial del torso.
export function redistribuirHombros(p,h,{tri,raw},{pose,joints,regions,anatomica},{indices,weights}){
  if(!anatomica||!['T','vertical'].includes(pose))return
  const n=p.length/3,grupos=new Map(),vertices=new Array(n)
  const ids=new Map(joints.map((j,i)=>[j.name,i]))
  const cuello=ids.get('Neck'),cabeza=ids.get('Head')
  for(let i=0;i<n;i++){
    const x=Math.abs(p[3*i])/h,y=p[3*i+1]/h
    const lado=p[3*i]<0?'Right':'Left'
    const {shoulderX:sx,shoulderY:sy}=regions[lado]
    const horizontal=pose==='T'
    const region=horizontal?suave(sx*.39,sx*.88,x)*suave(sy-.06,sy+.015,y)*suave(sy+.14,sy+.08,y):
      suave(sx*.32,sx*.72,x)*suave(sy-.24,sy-.155,y)*suave(sy+.013,sy-.049,y)
    if(region<=0)continue
    const key=p[3*i]+'/'+p[3*i+1]+'/'+p[3*i+2]
    let q=grupos.get(key)
    if(!q){
      const base=new Float64Array(joints.length)
      for(let j=4*i;j<4*i+4;j++)base[indices[j]]+=weights[j]
      if(horizontal){
        const brazo=ids.get(lado+'Arm'),clavicula=ids.get(lado+'Shoulder')
        const u=suave(sx*.57,sx*1.48,x)
        const extra=(base[cuello]+base[cabeza])*region
        base[cuello]*=1-region
        base[cabeza]*=1-region
        base[clavicula]+=extra*(1-u)
        base[brazo]+=extra*u
      }
      q={i,region,base,vecinos:new Map(),anterior:base.slice(),temporal:base.slice()}
      grupos.set(key,q)
    }
    vertices[i]=q
  }
  // Segunda difusión local sobre el grafo soldado sólo para el cálculo.
  // El peso inverso por longitud evita cambios bruscos en aristas cortas.
  const id=i=>vertices[raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)]
  const arista=(a,b)=>{
    if(!a||!b||a===b||a.vecinos.has(b))return
    const i=3*a.i,j=3*b.i
    const d=Math.hypot(p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2])/h
    if(d>.039)return
    const w=1/(d+.001)
    a.vecinos.set(b,w)
    b.vecinos.set(a,w)
  }
  for(let i=0;i<tri.count;i+=3){
    const a=id(i),b=id(i+1),c=id(i+2)
    arista(a,b);arista(b,c);arista(c,a)
  }
  for(let k=0;k<8;k++){
    for(const a of grupos.values()){
      if(!a.vecinos.size)continue
      const u=a.region*.82
      let suma=0
      a.temporal.fill(0)
      for(const [b,r] of a.vecinos){
        suma+=r
        for(let j=0;j<a.base.length;j++)a.temporal[j]+=r*b.anterior[j]
      }
      for(let j=0;j<a.base.length;j++)a.temporal[j]=a.temporal[j]*u/suma+.12*a.anterior[j]+(.88-u)*a.base[j]
    }
    for(const q of grupos.values()){
      const tmp=q.anterior;q.anterior=q.temporal;q.temporal=tmp
    }
  }
  for(const [i,q] of vertices.entries())if(q){
    const campos=[]
    for(let j=0;j<q.anterior.length;j++)if(q.anterior[j]>1e-8)campos.push(j)
    campos.sort((a,b)=>q.anterior[b]-q.anterior[a])
    const ids=campos.slice(0,4)
    const suma=ids.reduce((v,j)=>v+q.anterior[j],0)
    if(!(suma>0))continue
    for(let k=0;k<4;k++){
      indices[4*i+k]=ids[k]??0
      weights[4*i+k]=k<ids.length?q.anterior[ids[k]]/suma:0
    }
  }
}
