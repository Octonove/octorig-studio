// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {superficie} from './body-dedos.js'
import {colocarDedos} from './dedos.js'

const V=()=>new Vector3()
const acotar=x=>Math.max(0,Math.min(1,x))
const suave=x=>{const t=acotar(x);return t*t*(3-2*t)}
const nombres=['Thumb','Index','Middle','Ring','Pinky']

// La distancia al codo avanza por una palma oblicua sin imponer que
// las uñas apunten a un eje global. Cada componente sigue aristas reales.
function rama(raiz,nivel){
  const g=new Set([raiz])
  for(const a of g)for(const b of a.vecinos)if(b.r>=nivel)g.add(b)
  return g
}
function secciones(region,nivel){
  const restantes=new Set()
  for(const n of region)if(n.r>=nivel)restantes.add(n)
  const grupos=[]
  while(restantes.size){
    const g=rama(restantes.values().next().value,nivel)
    for(const n of g)restantes.delete(n)
    if(g.size>=8)grupos.push(g)
  }
  return grupos
}
function extremo(g){
  let mejor
  for(const n of g)if(!mejor||n.r>mejor.r)mejor=n
  return mejor
}
// Centroide de la sección interpolando radios en las aristas de corte.
// Cada cruce se cuenta una vez, aunque la textura duplique vértices.
function centro(g,nivel){
  const puntos=[]
  for(const a of g)if(a.r>=nivel)for(const b of a.vecinos)if(b.r<nivel)
    puntos.push(a.p.clone().lerp(b.p,(a.r-nivel)/(a.r-b.r)))
  if(puntos.length<3)return
  return puntos.reduce((v,p)=>v.add(p),V()).divideScalar(puntos.length)
}

function analizar(nodos,codo,muneca){
  if(nodos.length>18000)return
  const radio=muneca.distanceTo(codo)
  for(const n of nodos)n.r=n.p.distanceTo(codo)
  const vistos=new Set()
  for(const raiz of nodos){
    if(raiz.r<radio-.049||vistos.has(raiz))continue
    const region=rama(raiz,radio-.049)
    for(const n of region)vistos.add(n)
    if(region.size<110)continue
    const fin=extremo(region).r
    if(fin-radio<.058||fin-radio>.151)continue
    const mano=resolver(region,fin,radio)
    if(mano&&mano.centro.distanceTo(muneca)<.046)return mano
  }
}

function resolver(region,fin,radio){
  let largos,pulgar,simultaneos=0,cortesPulgar=0
  for(let r=fin-.004;r>=fin-.079;r-=.002){
    const partes=secciones(region,r)
    if(partes.length>5)return
    if(!largos||partes.length===4){
      if(partes.length!==4)continue
      const candidatos=partes.map(g=>({g,r,punta:extremo(g)}))
      if(largos&&!largos.every(d=>partes.some(g=>g.has(d.punta))))return
      largos=candidatos
      simultaneos++
      continue
    }
    const palma=partes.find(g=>largos.every(d=>g.has(d.punta)))
    if(!palma||partes.length!==2)continue
    const g=partes.find(a=>a!==palma)
    if(pulgar&&!g.has(pulgar.punta))return
    pulgar={g,r,punta:extremo(g)}
    cortesPulgar++
  }
  if(!pulgar||simultaneos<2||cortesPulgar<2)return
  const dorsal=fin-largos[0].r
  if(dorsal<.022||dorsal>.069||largos[0].r-pulgar.r<.009)return
  // El dorso mide la distancia proyectada, muy sensible al giro de
  // la mano. Combinar el extremo medido con la muñeca propuesta por
  // el ajuste del brazo y exigir una sección interior en esa superficie.
  const estimacion=fin-Math.min(.127,Math.max(.078,dorsal*2.52))
  const base=.70*estimacion+.30*radio
  if(base<radio-.026||base>radio+.036)return
  const palma=rama(largos[0].punta,base)
  if(!palma.has(pulgar.punta))return
  const origen=centro(palma,base)
  if(!origen)return
  for(const d of [pulgar,...largos]){
    const largo=d.punta.r-d.r
    if(largo<.011)return
    const muestras=[0,.42,.75,.96].map(t=>centro(d.g,d.r+t*largo))
    if(muestras.some(p=>!p))return
    const [a,b,c,e]=muestras
    // Metacarpianos dentro de la palma, antes de la comisura de piel.
    d.puntos=d===pulgar?[a.clone().lerp(origen,.32),a,b,e]:
      [a.clone().lerp(origen,.10),a.clone().lerp(b,.82),c,e]
    if(d.puntos.some((p,i,l)=>i&&p.distanceTo(l[i-1])<.002))return
  }
  const pul=pulgar.puntos[1]
  largos.sort((a,b)=>a.puntos[0].distanceTo(pul)-b.puntos[0].distanceTo(pul))
  const eje=largos[3].puntos[0].clone().sub(largos[0].puntos[0])
  if(eje.length()<.019||eje.length()>.075)return
  eje.normalize()
  if(largos.some((a,i)=>i&&a.puntos[0].clone().sub(largos[i-1].puntos[0]).dot(eje)<.004))return
  return {centro:origen,base,region,ramas:[pulgar,...largos],simultaneos,cortesPulgar}
}

function asignar({base,ramas,region},lado,joints,{weights,indices}){
  const id=n=>joints.findIndex(j=>j.name===lado+n)
  const mano=id('Hand'),ante=id('ForeArm')
  const ids=nombres.map(n=>id('Hand'+n+'1'))
  const mapa=new Map()
  for(const [i,d] of ramas.entries())for(const n of d.g)mapa.set(n,i)
  const q=V(),eje=V(),vec=V()
  const campo=new Map()
  for(const n of region){
    if(n.r<base-.021)continue
    const mezcla=suave((n.r-base+.021)/.042)
    const pesos=[[ante,1-mezcla]]
    let resto=mezcla
    const indice=mapa.get(n)
    for(const [k,d] of ramas.entries()){
      if(indice!==undefined&&k!==indice)continue
      const [a,b,c]=d.puntos
      eje.subVectors(b,a).normalize()
      const avance=vec.subVectors(n.p,a).dot(eje)
      const distancia=q.copy(a).addScaledVector(eje,avance).distanceTo(n.p)
      const f=indice!==undefined?1:suave((.016-distancia)/.011)
      const w=resto*f*suave((avance+.008)/.017)
      if(!w)continue
      const t=suave((vec.subVectors(n.p,b).dot(eje)+.006)/.012)
      const u=suave((vec.subVectors(n.p,c).dot(eje)+.005)/.010)
      pesos.push([ids[k],w*(1-t)],[ids[k]+1,w*t*(1-u)],[ids[k]+2,w*t*u])
      resto-=w
    }
    pesos.push([mano,resto])
    campo.set(n,pesos)
  }
  // Difusión sobre la piel en la comisura. No comunica dedos vecinos
  // separados por aire. Las yemas conservan su pertenencia exclusiva.
  for(const [n,pesos] of campo){
    const mezcla=new Map(pesos)
    const propios=mapa.get(n)
    if(propios===undefined||n.r-ramas[propios].r<.008){
      for(const b of n.vecinos)if(campo.has(b)){
        for(const [id,peso] of campo.get(b))
          mezcla.set(id,(mezcla.get(id)??0)+peso/n.vecinos.size)
      }
    }
    const lista=[...mezcla].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const total=lista.reduce((s,[,f])=>s+f,0)
    for(const i of n.indices)for(let k=0;k<4;k++){
      indices[4*i+k]=lista[k]?.[0]??0
      weights[4*i+k]=(lista[k]?.[1]??0)/total
    }
  }
}

export function recuperarManos(p,h,modelo,fit,resultado){
  if(modelo.tri.count>1800000)return
  for(const [lado,s] of [['Left',1],['Right',-1]]){
    if(fit.manos?.some(m=>m.lado===lado))continue
    const hueso=n=>fit.joints.find(j=>j.name===lado+n)
    const muneca=V().fromArray(hueso('Hand').position).divideScalar(h)
    const codo=V().fromArray(hueso('ForeArm').position).divideScalar(h)
    const nodos=superficie(p,h,modelo,muneca,muneca.clone().sub(codo).normalize(),.166)
    const r=analizar(nodos,codo,muneca)
    if(!r)continue
    const horizontal=Math.abs(r.ramas[2].puntos[3].x-r.centro.x)>Math.abs(r.ramas[2].puntos[3].y-r.centro.y)
    const local=({x,y,z})=>horizontal?[s*x,y,z]:[-y,s*x,z]
    const m={s,lado,horizontal,muneca:local(r.centro),dedos:r.ramas.map(d=>d.puntos.map(local)),
      cuenta:4,pulgar:r.cortesPulgar,orientada:true,radial:{cortes:r.simultaneos,vertices:r.ramas.map(d=>d.g.size)}}
    hueso('Hand').position=r.centro.toArray().map(a=>a*h)
    colocarDedos(fit,h,m)
    asignar(r,lado,fit.joints,resultado)
    fit.manos??=[]
    fit.manos.push(m)
  }
}
