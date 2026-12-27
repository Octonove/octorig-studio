// SPDX-License-Identifier: MIT
import {Vector3} from 'three'

const nombres=['Index','Middle','Ring','Pinky']
const V=(...coords)=>new Vector3(...coords)
const media=lista=>lista.reduce((v,p)=>v.add(p),V()).divideScalar(lista.length)

// Grafo de la superficie, sin recortar el GLB ni confundir una costura UV
// con un hueco. La proyección longitudinal crece hacia las yemas.
export function superficie(p,h,{tri,raw},origen,eje,radio){
  const soldados=new Map(),vertices=new Map(),v=V()
  for(let i=0;i<p.length;i+=3){
    v.fromArray(p,i).divideScalar(h).sub(origen)
    if(v.lengthSq()>radio*radio)continue
    const key=v.toArray().map(x=>Math.round(x*1e6)).join('/')
    let nodo=soldados.get(key)
    if(!nodo){
      nodo={i:i/3,indices:[],p:v.clone().add(origen),u:v.dot(eje),vecinos:new Set()}
      soldados.set(key,nodo)
    }
    nodo.indices.push(i/3)
    vertices.set(i/3,nodo)
  }
  const nodo=k=>vertices.get(raw.readUIntLE(tri.start+k*tri.stride,tri.size??4))
  const unir=(a,b)=>{
    if(!a||!b||a===b)return
    a.vecinos.add(b)
    b.vecinos.add(a)
  }
  for(let k=0;k<tri.count;k+=3){
    const a=nodo(k),b=nodo(k+1),c=nodo(k+2)
    unir(a,b);unir(b,c);unir(c,a)
  }
  return [...soldados.values()]
}

function ramas(semillas,corte){
  const vistos=new Map()
  return semillas.map(n=>{
    if(!n||n.u<corte)return null
    if(vistos.has(n))return vistos.get(n)
    const rama=new Set([n])
    for(const a of rama){
      vistos.set(a,rama)
      for(const b of a.vecinos)if(b.u>=corte)rama.add(b)
    }
    return rama
  })
}

// Sólo una rama que nace en la misma superficie de palma y persiste
// distalmente es evidencia de separación. Un accesorio suelto no cuenta.
function ramasDistales(nodos,puntas,largo,ancho){
  const semillas=puntas.map(p=>{
    let mejor=null,d=ancho
    for(const a of nodos){
      const r=a.p.distanceTo(p)
      if(r<d){mejor=a;d=r}
    }
    return mejor
  })
  const origenes=ramas(semillas,-Infinity)
  const votos=[0,0,0],muestras=[null,null,null,null]
  const vinculadas=origenes.map((g,i)=>!!g&&origenes.some((q,k)=>i!==k&&g===q))
  for(const proporcion of [.18,.28,.38,.48,.58,.68]){
    const nivel=largo*proporcion
    const grupos=ramas(semillas,nivel)
    const utiles=grupos.map((g,i)=>vinculadas[i]&&g&&g.size>=3&&semillas[i].u>nivel+.4*ancho)
    for(let i=0;i<3;i++){
      if(!utiles[i]||!utiles[i+1]||origenes[i]!==origenes[i+1])continue
      if(grupos.slice(0,i+1).some(g=>g&&grupos.slice(i+1).includes(g)))continue
      votos[i]++
    }
    grupos.forEach((g,i)=>{
      if(utiles[i])muestras[i]=g
    })
  }
  const grupos=[[nombres[0]]]
  votos.forEach((n,i)=>{
    if(n>=2)grupos.push([])
    grupos.at(-1).push(nombres[i+1])
  })
  return {votos,grupos,muestras,vinculadas}
}

// Ensayo de flexión aislada de la primera falange en reposo. Para cada
// vértice el giro afecta también a sus descendientes. Las muestras se
// eligen por conectividad, sin consultar los pesos del detector de dedos.
function flexion(nodos,bases,eje,ids,activos,{indices,weights},h){
  const v=V(),rotado=V()
  for(const a of nodos){
    a.delta??=V()
    a.delta.set(0,0,0)
    for(let j=4*a.i;j<4*a.i+4;j++){
      if(!weights[j])continue
      const dedo=activos.find(i=>indices[j]>=ids[i]&&indices[j]<=ids[i]+2)
      if(dedo===undefined)continue
      v.subVectors(a.p,bases[dedo])
      a.delta.addScaledVector(rotado.copy(v).applyAxisAngle(eje,Math.PI/15).sub(v),weights[j])
    }
  }
  let maximo=1
  for(const a of nodos)for(const b of a.vecinos){
    if(b.i>=a.i)continue
    const distancia=v.subVectors(a.p,b.p).length()
    if(distancia*h<.0001)continue
    maximo=Math.max(maximo,v.add(a.delta).sub(b.delta).length()/distancia)
  }
  return maximo
}

function rms(rama,h){
  let suma=0
  for(const a of rama)suma+=a.delta.lengthSq()
  return h*Math.sqrt(suma/rama.size)
}
function separadas(a,b){
  for(const p of a)if(b.has(p))return false
  return true
}

export function controlDedos(p,h,modelo,fit,resultado,mano){
  const {s,lado,horizontal,dedos}=mano
  const mundo=([u,v,z])=>horizontal?V(s*u,v,z):V(s*v,-u,z)
  const bases=dedos.slice(1).map(a=>mundo(a[0])),puntas=dedos.slice(1).map(a=>mundo(a[3]))
  const centro=media(bases),eje=media(puntas).sub(centro)
  const largo=eje.length(),ancho=bases[0].distanceTo(bases[3])/3
  if(!(ancho>0&&largo>0)||modelo.tri.count>1800000)return
  const nodos=superficie(p,h,modelo,centro,eje.normalize(),2*Math.max(largo,ancho*3))
  const {grupos,votos,muestras,vinculadas}=ramasDistales(nodos,puntas,largo,ancho)
  const individuales=grupos.filter(g=>g.length===1).map(g=>nombres.indexOf(g[0]))
  const along=mundo(dedos[2][2]).sub(mundo(mano.muneca)).normalize()
  const palm=V().crossVectors(along,bases[0].clone().sub(bases[3])).multiplyScalar(s)
  const giro=V().crossVectors(along,palm).normalize()
  const ids=nombres.map(n=>fit.joints.findIndex(j=>j.name===lado+'Hand'+n+'1'))
  const medir=activos=>flexion(nodos,bases,giro,ids,activos,resultado,h)
  const ensayos=[],aislados=nombres.map((dedo,i)=>{
    const maximo=medir([i])
    if(!individuales.includes(i)||!muestras[i])return maximo
    const propia=rms(muestras[i],h)
    // Los cortes retenidos pueden estar a alturas distintas. Excluir
    // de la comparación cualquier rama que solape el parche de prueba.
    const vecinas=muestras.filter(g=>g&&separadas(muestras[i],g)).map(g=>rms(g,h))
    const fuga=vecinas.length?Math.max(...vecinas):null
    ensayos.push({dedo,vertices:muestras[i].size,propia,fuga,
      localizada:fuga!==null&&propia>fuga&&propia>0})
    return maximo
  })
  const acoplados=grupos.map(g=>medir(g.map(n=>nombres.indexOf(n))))
  const independientes=ensayos.filter(e=>e.localizada).map(e=>e.dedo)
  return {grupos,votos,ensayos,independientes,grados:12,sinVinculo:nombres.filter((_,i)=>!vinculadas[i]),
    estiramiento:{aislados,acoplados},
    completo:independientes.length===nombres.length}
}
