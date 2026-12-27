// SPDX-License-Identifier: MIT
// En escaneos verticales la proyección frontal superpone manos y muslos.
// Una sección por debajo de la unión de las mangas da tres etiquetas
// estables. El frente de distancia se propaga sobre la superficie.
const suave=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t))
const lados=['Left','Right']
export function identificarBandas(p,h,fit,inferior){
  if(!fit.palmasVerticales||fit.anatomica||fit.manos?.length||p.length>900000)return
  const partes=inferior(.53)
  const tronco=partes.find(q=>q.min[1]<.14&&q.min[0]<-.052&&q.max[0]>.052&&q.max[1]>.51)
  if(!tronco)return
  const manos=[]
  for(const [k,lado] of lados.entries()){
    const s=k?-1:1,g=fit.regions[lado]
    const libres=partes.filter(q=>q!==tronco&&q.min[1]>.33&&q.min[1]<.454&&q.max[1]>.517&&
      q.ids.length>=80&&q.tam[0]<.106&&q.tam[2]<.155&&s*q.centro[0]>.075&&
      Math.abs(s*q.centro[0]-g.wristX)<.049)
    if(libres.length!==1)return
    manos.push(libres[0])
  }
  // Con manos simétricas en profundidad se conserva la solución vertical
  // anterior. La separación de bandas resuelve el solapamiento durante un paso.
  if(Math.abs(manos[0].centro[2]-manos[1].centro[2])<.045)return
  const etiquetas=new Uint8Array(p.length/3)
  for(const i of tronco.ids)etiquetas[i]=1
  for(const [k,mano] of manos.entries()){
    const s=k?-1:1
    for(const i of mano.ids)etiquetas[i]=k+2
    // Excluir los dedos al estimar el eje de la cabeza femoral.
    const cadera=fit.joints.find(j=>j.name===lados[k]+'UpLeg').position
    const fila=tronco.ids.filter(i=>Math.abs(p[i*3+1]-cadera[1])<.019*h&&s*p[3*i]>=0)
    if(fila.length<24)continue
    for(const eje of [0,2]){
      const valores=fila.map(i=>p[i*3+eje]).sort((a,b)=>a-b)
      const medio=.5*(valores[Math.floor(.035*valores.length)]+valores[Math.floor(.965*valores.length)])
      if(Math.abs(medio-cadera[eje])<.08*h)cadera[eje]=medio
    }
  }
  fit.bandas=etiquetas
}

export function interpolarBandas(p,h,{raw,tri},fit,{indices,weights}){
  const etiquetas=fit.bandas,n=p.length/3
  const soldadas=new Map(),clave=new Uint32Array(n)
  const tronco=new Float32Array(n).fill(1),brazo=new Float32Array(n).fill(1)
  for(let i=0;i<n;i++){
    const y=p[3*i+1]/h
    clave[i]=i
    if(y<.29||y>.81)continue
    const key=p[i*3]+'/'+p[i*3+1]+'/'+p[i*3+2]
    if(!soldadas.has(key))soldadas.set(key,i)
    const j=clave[i]=soldadas.get(key)
    if(etiquetas[i]===1||Math.abs(p[i*3])<.038*h)tronco[j]=0
    if(etiquetas[i]>1)brazo[j]=0
  }
  const enlaces=[]
  const indice=i=>clave[raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)]
  for(let k=0;k<tri.count;k++){
    const i=indice(k),j=indice(k%3===2?k-2:k+1)
    if(i===j||p[i*3+1]/h<.48||p[i*3+1]/h>.794)continue
    const d=Math.hypot(...[0,1,2].map(a=>p[i*3+a]-p[j*3+a]))/h
    if(d<.047)enlaces.push(i,j,d)
  }
  // Relajación bidireccional de la distancia geodésica en un radio acotado.
  for(const d of [tronco,brazo])for(let t=0;t<46;t++){
    let cambios=0
    for(let k=0;k<enlaces.length;k+=3){
      const i=enlaces[k],j=enlaces[k+1],l=enlaces[k+2]
      if(d[i]+l+1e-7<d[j]){d[j]=d[i]+l;cambios++}
      else if(d[j]+l+1e-7<d[i]){d[i]=d[j]+l;cambios++}
    }
    if(!cambios)break
  }
  const id=n=>fit.joints.findIndex(j=>j.name===n)
  const huesos=lados.map(l=>['Arm','ForeArm','Hand','UpLeg','Leg'].map(n=>id(l+n)))
  const total=[0,0]
  for(let i=0;i<n;i++){
    const x=p[3*i]/h,y=p[3*i+1]/h,j=clave[i]
    if(y<.29||y>.77||Math.min(tronco[j],brazo[j])>.38)continue
    const k=+(x<0),[a,f,m,u,r]=huesos[k]
    const d=suave(.5+(tronco[j]-brazo[j])/.19)
    const membre=fit.manos?.length&&etiquetas[j]>1?1:d*suave((Math.abs(x)-.038)/.048)
    const c=suave((y-fit.joints[f].position[1]/h+.045)/.09)
    const w=suave((y-fit.joints[m].position[1]/h+.032)/.064)
    const z=suave((y-.375)/.178)
    const centro=suave(Math.abs(x)/.048)
    const pierna=(1-z)*(1-(1-centro)*suave((y-.33)/.062))
    const tibia=1-suave((y-fit.joints[r].position[1]/h+.075)/.15)
    const spine=suave((y-.526)/.13),alto=suave((y-.619)/.135)
    const t=suave((y-.29)/.052)*(1-suave((y-.66)/.11))
    const mapa=new Map()
    const dar=(b,peso)=>{if(peso>0)mapa.set(b,(mapa.get(b)||0)+peso)}
    const mano=membre*t,resto=t-mano
    dar(m,mano*(1-w));dar(f,mano*w*(1-c));dar(a,mano*w*c)
    dar(u,resto*pierna*(1-tibia));dar(r,resto*pierna*tibia)
    dar(0,resto*(1-pierna)*(1-spine));dar(1,resto*(1-pierna)*spine*(1-alto));dar(2,resto*(1-pierna)*spine*alto)
    for(let b=4*i;b<4*i+4;b++)dar(indices[b],weights[b]*(1-t))
    const lista=[...mapa].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const suma=lista.reduce((s,[id,w])=>s+w,0)
    for(let b=0;b<4;b++){
      indices[4*i+b]=lista[b]?.[0]??0
      weights[4*i+b]=(lista[b]?.[1]??0)/suma
    }
    total[k]++
  }
  return lados.map((lado,k)=>({lado,cambiados:total[k],metodo:'bandas geodésicas'}))
}
