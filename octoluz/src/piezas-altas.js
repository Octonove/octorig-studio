// SPDX-License-Identifier: MIT
// El mástil de una guitarra, una espada o una antena que asoma sobre los hombros quedaba
// repartido por altura entre el hombro y la cabeza, y se doblaba al mover el cuello.
import {islas} from './body-islands.js'

// Trozos de la malla que quedan unidos por encima de un plano. Medidas en alturas del cuerpo.
export function sobre(p,T,h,y){
  const t=[]
  for(let k=0;k<T.length;k+=3)if(p[3*T[k]+1]>y*h&&p[3*T[k+1]+1]>y*h&&p[3*T[k+2]+1]>y*h)t.push(T[k],T[k+1],T[k+2])
  return islas(p,t,h).filter(a=>a.ids.length>2)
}

// Una pieza unida a los hombros y apartada de la cabeza se mueve entera con su base.
export function fijarPiezas(p,h,T,joints,{indices,weights}){
  const hueso=n=>joints.findIndex(j=>j.name===n),alto=n=>joints[hueso(n)].position[1]/h
  const cabeza=[hueso('Neck'),hueso('Head')],mano=joints.flatMap((j,k)=>/ForeArm|Hand/.test(j.name)?[k]:[])
  const peso=(i,huesos)=>[0,1,2,3].reduce((s,k)=>s+(huesos.includes(indices[4*i+k])?weights[4*i+k]:0),0)
  const media=(ids,f)=>ids.reduce((s,i)=>s+f(i),0)/ids.length
  const eje=joints[cabeza[0]].position,piezas=[],hechas=new Set()
  const cuerpo=new Set(islas(p,T,h).sort((a,b)=>b.ids.length-a.ids.length)[0].ids)
  for(let n=Math.ceil(100*Math.max(alto('LeftArm'),alto('RightArm')))-1;n<=100*alto('Head')+4;n++){
    const y0=n*h/100
    for(const a of sobre(p,T,h,n/100)){
      const fuera=[0,2].map(k=>Math.max(a.min[k]-eje[k]/h,eje[k]/h-a.max[k],0))
      if(a.tam[1]<.05||Math.hypot(...fuera)<.05||hechas.has(a.ids[0])||!cuerpo.has(a.ids[0])||
        media(a.ids,i=>peso(i,cabeza))<.3||media(a.ids,i=>peso(i,mano))>.2)continue
      for(const i of a.ids)hechas.add(i)
      // Recta de la pieza, para seguirla por debajo del corte donde toca la ropa o el pelo.
      const punto=ids=>[0,1,2].map(k=>media(ids,i=>p[3*i+k])),pie=a.ids.filter(i=>p[3*i+1]<y0+.02*h)
      const c=punto(pie),q=punto(a.ids.filter(i=>p[3*i+1]>y0+a.tam[1]*h/2)),largo=Math.hypot(...q.map((v,k)=>v-c[k])),d=q.map((v,k)=>(v-c[k])/largo)
      const lejos=i=>{const v=[0,1,2].map(k=>p[3*i+k]-c[k]),t=v.reduce((s,x,k)=>s+x*d[k],0);return Math.hypot(...v.map((x,k)=>x-t*d[k]))}
      const radio=1.15*Math.max(...pie.map(lejos)),bajo=[]
      for(let i=0;i<p.length/3;i++)if(p[3*i+1]<=y0&&p[3*i+1]>y0-.1*h&&cuerpo.has(i)&&lejos(i)<radio)bajo.push(i)
      // Lo que cuelga de la espalda va con el torso, aunque se mueva el brazo de ese lado.
      const reparto=new Map(),espalda=a.centro[2]<eje[2]/h-.04
      if(!espalda)for(const i of [...pie,...bajo.filter(i=>p[3*i+1]>y0-.03*h)])for(let k=4*i;k<4*i+4;k++)
        if(weights[k]&&!cabeza.includes(indices[k]))reparto.set(indices[k],(reparto.get(indices[k])??0)+weights[k])
      if(!reparto.size)reparto.set(hueso('Spine2'),1)
      const total=[...reparto.values()].reduce((s,v)=>s+v)
      const mezclar=(i,u)=>{
        const w=new Map([...reparto].map(([b,v])=>[b,u*v/total])),propio=1-peso(i,cabeza)
        for(let k=4*i;k<4*i+4;k++)if(u<1&&weights[k]&&!cabeza.includes(indices[k]))w.set(indices[k],(w.get(indices[k])??0)+(1-u)*weights[k]/propio)
        const orden=[...w].sort((a,b)=>b[1]-a[1]).slice(0,4),suma=orden.reduce((s,o)=>s+o[1],0)
        for(let k=0;k<4;k++){indices[4*i+k]=orden[k]?.[0]??0;weights[4*i+k]=orden[k]?orden[k][1]/suma:0}
      }
      for(const i of a.ids)mezclar(i,1)
      for(const i of bajo)mezclar(i,peso(i,cabeza)>.98?1:Math.max(0,1-(y0-p[3*i+1])/(.08*h)))
      piezas.push({altura:n/100,vertices:a.ids.length+bajo.length,huesos:[...reparto.keys()].map(k=>joints[k].name)})
    }
  }
  return piezas
}
