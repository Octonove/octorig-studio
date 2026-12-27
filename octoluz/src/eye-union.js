// SPDX-License-Identifier: MIT
import {elevarBorde} from './eye-clearance.js'
const unitario=n=>{const s=Math.hypot(...n);return s>1e-8?n.map(x=>x/s):[0,0,1]}

// El anillo interior comparte índices con el párpado. El borde exterior
// se adapta a la primera superficie visible sin atravesar el globo.
export function unirPiel(datos,o,rejilla,caras,proyeccion,rayo,color,anclados,insertar){
  const pos=datos.POSITION.a,{x,y,z,w,h}=o
  const raiz=[...rejilla[0],...rejilla[1].slice(1,-1).reverse()]
  const interior=raiz.map(([id])=>({x:(pos[id*3]-x)/w,y:(pos[id*3+1]-y)/h,z:pos[id*3+2],id,fijo:true}))
  const informe={metodo:'banda-baricentrica/1',pruebas:0,completa:false,descartes:[]}
  const n=raiz.length
  const previo=interior.map(a=>a.z-rayo(a.x,a.y)?.d)
  if(previo.some(g=>!Number.isFinite(g)||g<0))return informe
  informe.huecoInicialMax=Math.max(...previo)
  informe.huecoInicialMedio=previo.reduce((a,b)=>a+b)/n
  const soporte=new Set()
  function resolver(escala){
    soporte.clear()
    const borde=interior.map(a=>{
      const u=a.x*escala,v=a.y*escala,q=rayo(u,v)
      if(!q||Math.abs(q.d-z)>1.12*w||o.aislado(q.a))return null
      return {x:u,y:v,z:q.d+.0004*w,q,extra:0}
    })
    if(borde.some(p=>!p))return 'superficie no disponible'
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      const a=interior[i],b=borde[i],c=borde[j],d=interior[j]
      if(!elevarBorde(a,b,c,proyeccion,pos,.00025*w,informe,soporte)||
         !elevarBorde(a,c,d,proyeccion,pos,.00025*w,informe,soporte))return 'apoyo sin margen'
    }
    const alto=Math.max(...borde.map(q=>q.extra))
    if(alto>.02*w)return 'desnivel '+(alto/w).toFixed(4)
    return borde
  }
  let borde
  for(const s of [1.105,1.055,1.025]){
    const p=resolver(s)
    if(typeof p==='string'){informe.descartes.push(p);continue}
    borde=p;informe.escala=s;break
  }
  if(!borde)return informe
  const fijados=new Set()
  for(const id of soporte){
    if(o.aislado(id)||Math.abs(pos[3*id+2]-z)>1.16*w)continue
    anclados.add(id);fijados.add(id)
  }
  informe.fijados=[...fijados]
  const inicio=pos.length/3,normal=datos.NORMAL?.a
  let donantes=0,perdida=0
  for(const [j,p] of borde.entries()){
    const {q}=p,base=interior[j].id
    const aportes=[[q.a,q.i],[q.b,q.j],[q.c,q.k]]
    for(const [a] of aportes)anclados.add(a)
    const interpolar=(atributo,d,k)=>aportes.reduce((s,[id,t])=>s+t*atributo[d*id+k],0)
    const N=normal?unitario([0,1,2].map(k=>interpolar(normal,3,k))):[0,0,1]
    const id=insertar(datos,base,base,0,[x+p.x*w,y+p.y*h,p.z+p.extra],N)
    if(datos.JOINTS_0){
      const J=datos.JOINTS_0.a,W=datos.WEIGHTS_0.a
      const pesos=new Map()
      for(const [a,t] of aportes)for(let k=0;k<4;k++){
        const hueso=J[4*a+k],peso=W[4*a+k]*t
        if(peso>0)pesos.set(hueso,(pesos.get(hueso)||0)+peso)
      }
      const lista=[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const total=lista.reduce((s,a)=>s+a[1],0)
      perdida=Math.max(perdida,1-total)
      if(total>0)for(let k=0;k<4;k++){
        J[4*id+k]=lista[k]?.[0]??0
        W[4*id+k]=(lista[k]?.[1]??0)/total
      }
    }
    if(color?.fundir(id,q,1)){
      donantes++
      for(let k=0;k<5;k++)color.fundir(raiz[j][k],q,.75*(1-k/5)**2)
    }
    if(normal){
      const puente=unitario(N.map((t,k)=>.46*t+.54*normal[3*base+k]))
      for(let k=0;k<3;k++)normal[3*base+k]=puente[k]
    }
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    caras.push(interior[i].id,inicio+i,inicio+j,interior[i].id,inicio+j,interior[j].id)
  }
  const huecos=borde.map(p=>p.z+p.extra-p.q.d)
  return {...informe,completa:true,anclajes:n,donantes,primero:inicio,perdidaPesos:Math.max(0,perdida),
    huecoFinalMax:Math.max(...huecos),huecoFinalMedio:huecos.reduce((a,b)=>a+b)/n}
}
