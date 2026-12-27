// SPDX-License-Identifier: MIT
// Prueba geométrica independiente del detector de perfiles. Cada recta
// atraviesa la malla completa en ambos sentidos. La paridad sólo vota si
// los dos sentidos son compatibles. No etiqueta el órgano encerrado.
function intervalos(p,t,v,eje,escala){
  const y=(eje+1)%3,z=(eje+2)%3
  const cortes=[]
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2]
    const ay=p[a+y],by=p[b+y],cy=p[c+y]
    if(v[y]<Math.min(ay,by,cy)||v[y]>Math.max(ay,by,cy))continue
    const az=p[a+z],bz=p[b+z],cz=p[c+z]
    if(v[z]<Math.min(az,bz,cz)||v[z]>Math.max(az,bz,cz))continue
    const det=(by-ay)*(cz-az)-(bz-az)*(cy-ay)
    if(!det)continue
    const u=((v[y]-ay)*(cz-az)-(v[z]-az)*(cy-ay))/det
    const w=((by-ay)*(v[z]-az)-(bz-az)*(v[y]-ay))/det
    if(u<0||w<0||u+w>1)continue
    cortes.push((1-u-w)*p[a+eje]+u*p[b+eje]+w*p[c+eje]-v[eje])
  }
  cortes.sort((a,b)=>a-b)
  const cruces=cortes.filter((q,i)=>!i||q-cortes[i-1]>escala*1e-7)
  if(cruces.length%2)return
  let mover=Infinity
  for(let j=0;j<cruces.length;j+=2){
    const a=cruces[j],b=cruces[j+1]
    if(a<0&&b>0)return {dentro:true}
    const margen=Math.min((b-a)*.45,.0022*escala)
    if(margen<.0002*escala)continue
    const objetivo=a>=0?a+margen:b-margen
    if(Math.abs(objetivo)<Math.abs(mover))mover=objetivo
  }
  return {dentro:false,mover}
}
function situar(p,t,v,escala){
  const ejes=[0,1,2].map(k=>intervalos(p,t,v,k,escala))
  const dentro=ejes.filter(o=>o?.dentro).length
  const fuera=ejes.filter(o=>o?.dentro===false).length
  return {estado:dentro>=2?'dentro':fuera>=2?'fuera':'indeterminados',ejes}
}

export function medirVolumen(p,h,{tri,raw},fit,{centrar=false}={}){
  const {joints}=fit
  const total=joints.length
  const salida={total,dentro:0,fuera:[],indeterminados:[],recolocados:[]}
  if(tri.count>1800000){
    salida.indeterminados=joints.map(j=>j.name)
    salida.omitido='Más de 600 000 triángulos'
    return salida
  }
  const t=Uint32Array.from({length:tri.count},(_,i)=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4))
  for(const j of joints){
    let {estado,ejes}=situar(p,t,j.position,h)
    // Sólo los ejes de falanges con bifurcación medida y los pivotes de
    // puntera admiten este recentrado. Conservar huesos largos y malla.
    if(centrar&&estado==='fuera'){
      const dedo=j.name.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/)
      const mano=dedo&&fit.manos?.find(m=>m.lado===dedo[1])
      if(mano||j.name.endsWith('ToeBase')){
        const propuestas=ejes.map((e,k)=>({k,delta:e?.mover}))
          .filter(a=>Math.abs(a.delta)<h*.0065).sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta))
        for(const {k,delta} of propuestas){
          const nuevo=j.position.slice()
          nuevo[k]+=delta
          if(situar(p,t,nuevo,h).estado!=='dentro')continue
          if(mano){
            const d=['Thumb','Index','Middle','Ring','Pinky'].indexOf(dedo[2])
            const [x,y,z]=nuevo.map(v=>v/h),n=Number(dedo[3])-1
            const perfil=mano.dedos[d]
            const local=mano.horizontal?[mano.s*x,y,z]:[-y,mano.s*x,z]
            if(local[0]<=(perfil[n-1]??mano.muneca)[0]+.001||local[0]>=perfil[n+1][0]-.001)continue
            perfil[n]=local
          }
          j.position=nuevo
          salida.recolocados.push({hueso:j.name,eje:k,delta})
          estado='dentro'
          break
        }
      }
    }
    if(estado==='dentro')salida.dentro++
    else salida[estado].push(j.name)
  }
  return salida
}
