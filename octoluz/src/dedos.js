// SPDX-License-Identifier: MIT
// En el sistema local de la mano, u crece hacia las puntas y v hacia el
// dorso. Una palma puede ocupar la misma altura que la ropa del muslo.
const nombres=['Thumb','Index','Middle','Ring','Pinky']
const acotar=(v,a,b)=>Math.max(a,Math.min(v,b))
const mezclar=(a,b,t)=>a+(b-a)*t
const suave=(a,b,v)=>{const t=acotar((v-a)/(b-a),0,1);return t*t*(3-2*t)}
const menor=(lista,coste)=>lista.reduce((a,b)=>a&&coste(a)<=coste(b)?a:b,null)
const interpolar=(a,b,t)=>a.map((x,i)=>mezclar(x,b[i],t))

export function reconstruirMano(filas,muneca,fin){
  const [u0,v0,z0]=muneca,largo=fin-u0
  if(!(largo>.060&&largo<.150))return
  const zona=filas.filter(f=>f.u>u0&&f.u<=fin+.001).map(f=>({
    u:f.u,partes:f.partes.filter(p=>Math.abs(p.v-v0)<.086&&Math.abs(p.z-z0)<.080&&p.ancho<.082&&p.fondo<.099)
  }))
  if(zona.some(f=>f.partes.length>16))return
  const muestras=zona.flatMap(f=>f.partes)
  // Una bifurcación cerca de la eminencia tenar distingue el pulgar
  // de los cuatro dedos largos. Exigir persistencia en varios cortes.
  const pares=[]
  for(const {u,partes} of zona){
    if(u<u0+.30*largo||u>u0+.79*largo||partes.length<2)continue
    for(const a of partes)for(const b of partes){
      if(a.fondo>.033&&a.fondo<.087&&b.fondo<.026&&b.ancho<.026&&
         b.v<a.v-.006&&b.z>a.z+.008&&b.z<a.z+.065)pares.push({palma:a,pulgar:b})
    }
  }
  const pulgares=pares.map(q=>q.pulgar).sort((a,b)=>a.u-b.u)
  const referencia=menor(pares,p=>Math.abs(p.palma.u-u0-.55*largo))?.palma
  const puntas=zona.filter(f=>f.u>fin-.34*largo)
  const cuenta=Math.max(0,...puntas.map(f=>f.partes.length))
  if(!referencia||pulgares.length<2||cuenta<2||cuenta>5)return
  const intervalo=referencia.fondo/4
  const ajustar=(q,z)=>{
    const r=Math.min(.003,q.fondo*.46)
    return [q.u,q.v,acotar(z,q.z0+r,q.z1-r)]
  }
  const dedos=[]
  const pulgar=pulgares.at(-1)
  const inicio=[u0+.21*largo,v0-.007,z0+.014]
  const medio=[pulgares[0].u,pulgares[0].v,pulgares[0].z],extremo=[pulgar.u,pulgar.v,pulgar.z]
  if(extremo[0]-inicio[0]<.018)return
  dedos.push([inicio,interpolar(inicio,medio,.79),interpolar(medio,extremo,.61),extremo])
  for(let i=0;i<4;i++){
    const z=referencia.z1-(i+.50)*intervalo
    const base=ajustar(referencia,z)
    const candidatos=muestras.filter(p=>p.u>referencia.u&&p.v>referencia.v-.050&&p.v<referencia.v+.034&&
      p.fondo<.032&&Math.abs(p.z-z)<intervalo*1.10)
    const anterior=dedos[i]?.at(-1)?.[2]
    const compatibles=i?candidatos.filter(p=>ajustar(p,z)[2]<anterior-.49*intervalo):candidatos
    const punta=menor(compatibles,p=>Math.abs(p.z-z)*.88+Math.abs(fin-p.u)+.2*Math.abs(p.v-referencia.v))
    if(!punta||punta.u-base[0]<.013)return
    const tope=ajustar(punta,z)
    // El límite del plano puede atravesar dos yemas fusionadas en una
    // sola isla. Seguir la curvatura en vez de crear huecos inexistentes.
    const posiciones=[base]
    for(const t of [.45,.78]){
      const [u,v,w]=interpolar(base,tope,t)
      const l=menor(muestras.filter(p=>p.u>base[0]&&p.u<tope[0]&&p.z1>w-.005&&p.z0<w+.005),
        p=>Math.abs(p.u-u)+.28*Math.abs(p.v-v))
      const punto=l?[u,mezclar(v,l.v,.62),mezclar(w,ajustar(l,w)[2],.56)]:[u,v,w]
      if(i)punto[2]=Math.min(punto[2],dedos[i][posiciones.length][2]-.42*intervalo)
      posiciones.push(punto)
    }
    posiciones.push(tope)
    dedos.push(posiciones)
  }
  return {dedos,cuenta,pulgar:pares.length}
}

// Campo continuo cercano al esqueleto de cada dedo. El operador comparte
// las cuatro plazas de influencia del GLB entre palma y falanges.
export function pesarDedos(pos,h,{joints,manos},{weights,indices,metrics}){
  if(!manos)return
  for(const {lado,s,horizontal,muneca,dedos,orientada,radial} of manos){
    if(radial)continue
    const mano=joints.findIndex(j=>j.name===lado+'Hand')
    const bases=nombres.map(n=>joints.findIndex(j=>j.name===lado+'Hand'+n+'1'))
    const perfiles=dedos.map(([a,b,c,d])=>[a,b,c,d])
    for(let i=0;i<pos.length/3;i++){
      const k=i*4
      if(s*pos[3*i]<0)continue
      const x=s*pos[3*i]/h,y=pos[3*i+1]/h,z=pos[3*i+2]/h
      const [u,v]=horizontal?[x,y]:[-y,x]
      if(horizontal&&orientada&&u>muneca[0]-.028&&u<muneca[0]+.155&&
           Math.abs(v-muneca[1])<.091&&Math.abs(z-muneca[2])<.093){
        // El pulgar elevado puede salir de la silueta vertical del
        // hombro. Mantener el tramo distal unido a la mano.
        const q=suave(muneca[0]-.028,muneca[0]+.023,u)
        indices.set([mano,mano-1,0,0],k)
        weights.set([q,1-q,0,0],k)
      }
      if(u<=muneca[0]||Math.abs(v-muneca[1])>.10||Math.abs(z-muneca[2])>.112)continue
      let peso=0
      const pares=[]
      for(let j=k;j<k+4;j++){
        const id=indices[j]
        if(id===mano||id>mano&&id<=mano+15)peso+=weights[j]
        else if(weights[j]>0)pares.push([id,weights[j]])
      }
      if(peso<=0)continue
      const distancias=[]
      for(const [j,perfil] of perfiles.entries()){
        const [a,b,c,d]=perfil
        const avance=suave(a[0]-.013,a[0]+.009,u)
        if(avance===0)continue
        const tramo=u<b[0]?0:u<c[0]?1:2
        const q=perfil[tramo],r=perfil[tramo+1]
        const t=acotar((u-q[0])/Math.max(r[0]-q[0],.0001),0,1)
        const dv=v-mezclar(q[1],r[1],t),dz=z-mezclar(q[2],r[2],t)
        const d2=dv*dv+dz*dz+Math.max(0,u-d[0])**2
        const escala=j===0?.006:.005
        const f=Math.exp(-.5*d2/(escala**2))
        if(f>.00001)distancias.push({j,f,avance,b:b[0],c:c[0]})
      }
      const total=distancias.reduce((s,p)=>s+p.f,0)
      if(!total)continue
      let resto=peso
      for(const {j,f,avance,b,c} of distancias){
        const id=bases[j],w=peso*avance*f/total
        const q=suave(b-.009,b+.009,u),r=suave(c-.007,c+.007,u)
        pares.push([id,w*(1-q)],[id+1,w*q*(1-r)],[id+2,w*q*r])
        resto-=w
      }
      pares.push([mano,Math.max(0,resto)])
      const fuertes=pares.sort((a,b)=>b[1]-a[1]).slice(0,4)
      const suma=fuertes.reduce((s,p)=>s+p[1],0)
      for(let j=0;j<4;j++){
        indices[k+j]=fuertes[j]?.[0]??0
        weights[k+j]=(fuertes[j]?.[1]??0)/suma
      }
    }
  }
  const sumas=new Float64Array(joints.length)
  for(let i=0;i<weights.length;i+=4){
    let total=0
    for(let j=i;j<i+4;j++){
      sumas[indices[j]]+=weights[j]
      total+=weights[j]
      if(weights[j]>0)metrics.minWeight=Math.min(metrics.minWeight,weights[j])
    }
    metrics.maxWeightError=Math.max(metrics.maxWeightError,Math.abs(1-total))
  }
  metrics.influence=Object.fromEntries(joints.map((j,i)=>[j.name,+sumas[i].toFixed(3)]))
  metrics.passive=joints.filter((j,i)=>sumas[i]<.001&&/Hand\w+[123]$/.test(j.name)).map(j=>j.name)
  metrics.unused=joints.filter((j,i)=>sumas[i]<.001&&!metrics.passive.includes(j.name)).map(j=>j.name)
}
export function colocarDedos({joints},h,mano){
  const {s,lado,horizontal,dedos}=mano
  for(const [i,n] of nombres.entries())for(let j=0;j<3;j++){
    const hueso=joints.find(a=>a.name===lado+'Hand'+n+(j+1))
    const [u,v,z]=dedos[i][j]
    hueso.position=(horizontal?[s*u,v,z]:[s*v,-u,z]).map(a=>a*h)
  }
}
