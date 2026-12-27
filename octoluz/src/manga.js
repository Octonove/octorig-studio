// SPDX-License-Identifier: MIT
// Corregir sólo cuando un sector lateral entero acompaña al tronco por
// error. El eje humano se mide después de recuperar codo y hombro.
export function vincularManga(p,h,joints,{weights:w,indices:id}){
  const n=new Map(joints.map((a,i)=>[a.name,i]))
  const torso=new Set(['Spine','Spine1','Spine2','Neck'].map(k=>n.get(k)))
  const resumen=[]
  const suave=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x))
  for(const [lado,s] of [['Right',-1],['Left',1]]){
    const j=n.get(lado+'Arm'),k=n.get(lado+'ForeArm')
    if(j==null||k==null)continue
    const a=joints[j].position,b=joints[k].position
    const eje=b.map((v,l)=>v-a[l]),largo=Math.hypot(...eje)
    if(eje[0]*s<.067*h||largo<.1*h||largo>.235*h||Math.abs(eje[1])>.88*largo)continue
    const candidatos=[]
    let fuera=0
    for(let i=0;i<p.length/3;i++){
      const lateral=s*(p[i*3]-a[0])/h
      if(lateral<-.014)continue
      const u=eje.map((_,m)=>p[3*i+m]-a[m])
      const t=u.reduce((v,x,m)=>v+x*eje[m],0)/(largo*largo)
      if(t<-.12||t>1.18)continue
      const d=Math.hypot(...u.map((v,m)=>v-t*eje[m]))/h
      const f=suave((lateral+.014)/.041)*suave((.074-d)/.028)*suave((t+.12)/.37)
      if(f<=0)continue
      let peso=0
      for(let m=i*4;m<i*4+4;m++)if(torso.has(id[m]))peso+=w[m]
      if(peso<.001)continue
      if(lateral>.035&&f>.8&&peso>.5)fuera++
      candidatos.push([i,f,t])
    }
    if(fuera<8)continue
    for(const [i,f,t] of candidatos){
      const suma=new Map()
      const mas=(b,v)=>suma.set(b,(suma.get(b)??0)+v)
      const flex=.5*suave((t-.68)/.34)
      for(let m=4*i;m<4*i+4;m++){
        const v=torso.has(id[m])?w[m]*f:0
        mas(id[m],w[m]-v);mas(j,v*(1-flex));mas(k,v*flex)
      }
      const top=[...suma].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const total=top.reduce((s,[,b])=>s+b,0)
      for(let m=0;m<4;m++){
        const [hueso,v]=top[m]??[0,0]
        id[i*4+m]=hueso;w[i*4+m]=v/total
      }
    }
    resumen.push({lado,fuera,vertices:candidatos.length})
  }
  return resumen
}
