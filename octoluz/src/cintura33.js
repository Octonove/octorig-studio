// SPDX-License-Identifier: MIT
// Distinguir la manga de una pernera incluso si las dos se tocan en la
// proyección frontal. Una pose vertical por sí sola no demuestra manos bajas.
const lados=['Left','Right']
function suave(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// Barrido ascendente por la superficie. La duración de cada rama antes de
// unirse al cuerpo da una medida de cuánto recorrido libre tiene la mano.
export function ramasCintura(p,h,{raw,tri}){
  const n=p.length/3,vecinos=Array(n),padre=new Int32Array(n).fill(-1)
  const mapa=new Map(),orden=[]
  const conectar=(a,b)=>{
    if(a===b||!vecinos[a]||!vecinos[b])return
    vecinos[a].push(b);vecinos[b].push(a)
  }
  for(let i=0;i<n;i++){
    const k=3*i
    if(p[k+1]>.62*h)continue
    vecinos[i]=[];orden.push(i)
    const clave=p[k]+'/'+p[k+1]+'/'+p[k+2]
    if(mapa.has(clave))conectar(i,mapa.get(clave))
    else mapa.set(clave,i)
  }
  const indice=k=>raw.readUIntLE(tri.start+k*tri.stride,tri.size??4)
  for(let k=0;k<tri.count;k+=3){
    const a=indice(k),b=indice(k+1),c=indice(k+2)
    conectar(a,b);conectar(b,c);conectar(c,a)
  }
  const raiz=i=>{
    while(i!==padre[i]){padre[i]=padre[padre[i]];i=padre[i]}
    return i
  }
  const altura=i=>p[i*3+1]/h
  const grupos=[],ramas=[null,null]
  orden.sort((i,j)=>altura(i)-altura(j))
  let k=0
  for(let paso=0;paso<=27;paso++){
    const y=.35+paso*.01
    for(;k<orden.length&&altura(orden[k])<=y;k++){
      const i=orden[k],x=p[3*i]/h
      padre[i]=i
      grupos[i]={n:1,min:altura(i),max:altura(i),xmin:x,xmax:x}
      for(const j of vecinos[i]){
        if(padre[j]===-1)continue
        let a=raiz(i),b=raiz(j)
        if(a===b)continue
        if(grupos[a].n<grupos[b].n)[a,b]=[b,a]
        padre[b]=a
        const u=grupos[a],v=grupos[b]
        u.n+=v.n;u.min=Math.min(u.min,v.min);u.max=Math.max(u.max,v.max)
        u.xmin=Math.min(u.xmin,v.xmin);u.xmax=Math.max(u.xmax,v.xmax)
      }
    }
    const mejores=[null,null]
    for(let j=0;j<k;j++){
      const i=orden[j]
      if(padre[i]!==i)continue
      const g=grupos[i],lado=g.xmin>0?0:1
      if(g.n<28||g.min<.285||g.min>.512||g.max-g.min<.024||g.max<y-.016||
         (lado?-g.xmax:g.xmin)<.043||g.xmax-g.xmin>.172)continue
      if(!mejores[lado]||g.n>grupos[mejores[lado].i].n)mejores[lado]={i,y}
    }
    for(const [lado,m] of mejores.entries()){
      if(!m)continue
      const g=grupos[m.i],anterior=ramas[lado]
      if(anterior&&anterior.n>g.n)continue
      const ids=[]
      for(let j=0;j<k;j++)if(raiz(orden[j])===m.i)ids.push(orden[j])
      ramas[lado]={ids,n:ids.length,desde:g.min,hasta:y,libre:g.max-g.min>=.10}
    }
  }
  return ramas
}

export function protegerCintura(p,h,modelo,fit,{indices,weights,metrics},costuras){
  if(fit.pose!=='vertical'||fit.manos?.length||metrics.passive?.length!==30||
    metrics.mangas?.unidas?.length!==2||!modelo.tri?.count||
    modelo.tri.count>1800000||p.length>900000)return
  const id=Object.fromEntries(fit.joints.map((a,i)=>[a.name,i]))
  if(['Hips','Spine','Spine1','LeftUpLeg','RightUpLeg'].some(n=>id[n]===undefined))return
  const miembro=fit.joints.map(j=>/^(Left|Right)(Hand|ForeArm|Arm|Shoulder)$/.test(j.name))
  let total=0,sospechosos=0
  for(let i=0;i<p.length/3;i++){
    const y=p[3*i+1]/h
    if(y<.435||y>.545)continue
    total++
    let m=0,c=0
    for(let k=4*i;k<4*i+4;k++)if(miembro[indices[k]])m+=weights[k];else c+=weights[k]
    if(m>.12&&c>.12)sospechosos++
  }
  if(sospechosos<Math.max(20,total*.045))return
  const ramas=ramasCintura(p,h,modelo)
  if(ramas.every(a=>a?.libre))return
  // Si el barrido es inconcluyente y ya hay dos costuras validadas por
  // continuidad, no reemplazarlas por una estimación vertical sin semilla.
  if(!ramas.some(Boolean)&&!costuras?.rechazo&&costuras?.dominantes?.length===2&&
    costuras.dominantes.every(n=>n>=12))return
  const n=p.length/3,punta=new Float32Array(n)
  for(const a of ramas)if(a&&!a.libre){
    // Los dedos conservan influencia de muñeca. Se funde por completo en
    // la primera sección que vuelve a estar unida al resto del cuerpo.
    for(const i of a.ids)punta[i]=1-suave(a.desde,a.hasta-.004,p[i*3+1]/h)
  }
  let cambiados=0
  const limitados=lados.filter((_,k)=>!ramas[k]?.libre)
  for(let i=0;i<n;i++){
    const x=p[3*i]/h,y=p[3*i+1]/h
    if(y<.24||y>.72||ramas[x>0?0:1]?.libre)continue
    const mantener=Math.max(punta[i],suave(.565,.715,y))
    let fuga=0
    const destino=new Map()
    const sumar=(j,w)=>{if(w>0)destino.set(j,(destino.get(j)??0)+w)}
    for(let k=4*i;k<4*i+4;k++){
      const j=indices[k],w=weights[k]
      if(!miembro[j])sumar(j,w)
      else {fuga+=w*(1-mantener);sumar(j,w*mantener)}
    }
    if(fuga<1e-7)continue
    const muslo=1-suave(.31,.44,y),izq=suave(-.065,.065,x)
    const columna=suave(.505,.60,y),pecho=suave(.595,.692,y)
    sumar(id.LeftUpLeg,fuga*muslo*izq)
    sumar(id.RightUpLeg,fuga*muslo*(1-izq))
    sumar(id.Hips,fuga*(1-muslo)*(1-columna))
    sumar(id.Spine,fuga*columna*(1-pecho))
    sumar(id.Spine1,fuga*columna*pecho)
    const pares=[...destino].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const suma=pares.reduce((a,b)=>a+b[1],0)
    for(let j=0;j<4;j++){
      indices[4*i+j]=pares[j]?.[0]??0
      weights[4*i+j]=(pares[j]?.[1]??0)/suma
    }
    cambiados++
  }
  return {metodo:'continuidad de prendas en la cintura',sospechosos,total,cambiados,
    ramas:ramas.map(a=>a&&{desde:a.desde,hasta:a.hasta,n:a.n,libre:a.libre}),
    limitados,sinPalmas:ramas.every(a=>!a)}
}
