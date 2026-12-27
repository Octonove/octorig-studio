// SPDX-License-Identifier: MIT
// Contactos en el espacio de la cabeza, antes de aplicar el esqueleto.
// Los tres canales de reacción están expresados en unidades relativas a la boca.
import {esferas,esferaTriangulo,proyectarFinal} from './ccd.js'

function estadistica(){
  return {pruebas:0,contactos:0,intermedios:0,primero:null,limites:0}
}
function anotar(s,c,f){
  s.pruebas++
  if(!c)return
  s.contactos++
  if(c.t>1e-7&&c.t<1-1e-7)s.intermedios++
  if(s.primero===null||f+c.t<s.primero)s.primero=f+c.t
}
function punto(p,i,w){
  const q=p.local.slice(i*3,i*3+3)
  for(let k=0;k<p.formas.length;k++)if(w[k]){
    const v=p.formas[k],t=w[k]/p.unidad
    for(let d=0;d<3;d++)q[d]+=v[i*3+d]*t
  }
  return q
}
export function labios(ext,inicio,pesos,canal){
  const s=estadistica()
  s.pares=(ext.ids.length-inicio)/2
  // Centros a media unidad hacia el interior de cada labio. La corrección
  // preserva el orden vertical incluso con desplazamiento lateral de la piel.
  let peor=0
  for(let i=inicio;i<ext.ids.length;i+=2){
    const borde=(j,w,signo)=>{
      const p=punto(ext,j,w)
      p[1]+=.5*signo
      return p
    }
    let a=borde(i,pesos[0],1),b=borde(i+1,pesos[0],-1)
    const radio=ext.formas[canal][3*i+1]/ext.unidad
    for(let f=1;f<pesos.length;f++){
      const w=pesos[f],u=borde(i,w,1),v=borde(i+1,w,-1)
      const hit=esferas(a,u,.5,b,v,.5)
      anotar(s,hit,f-1)
      const d=1+v[1]-u[1]
      // En la primera clave las formas secundarias están en reposo.
      if(d>1e-7&&radio>1e-6){
        const normal=hit?proyectarFinal(hit)[1]:0
        const ajuste=Math.max(d,normal)/(2*radio)
        if(ajuste>1.00001)s.limites++
        const x=Math.min(1,ajuste),nuevo=w[canal]+x
        const avance=Math.min(1,nuevo)-w[canal]
        w[canal]+=avance
        u[1]+=avance*radio;v[1]-=avance*radio
      }
      peor=Math.max(peor,1+v[1]-u[1])
      a=u;b=v
    }
  }
  s.deficitMax=peor
  return s
}

// Caras candidatas y esferas ligadas a las superficies generadas por
// face-lids y face-cavity. El orden de rejilla es el de face-surface.
function caras({tri,ids},zona){
  const lista=[]
  for(let i=0;i<tri.length;i+=3){
    if(zona.has(ids[tri[i]])||zona.has(ids[tri[i+1]])||zona.has(ids[tri[i+2]]))
      lista.push([tri[i],tri[i+1],tri[i+2]])
  }
  return lista
}
function muestras(int,perfil){
  const ojos=[],dientes=[]
  for(let i=0;i<int.ids.length;i++)if(int.ids[i]===7){
    for(const j of [3,5,7])dientes.push({i:i+19*j,r:.48})
    i+=19*11-1
  }
  let base=int.ids.indexOf(15)
  if(base>=0)for(const lado of [-1,1]){
    const ojo=perfil.regions.eyes.find(o=>o.side===lado)
    if(ojo.covered)continue
    for(const signo of [-1,1]){
      for(const col of [10,16,20,24,28,32,38])for(const j of [0,4,8,11]){
        const i=base+(signo<0?16-j:j)*49+col
        if(int.ids[i]===15)ojos.push({i,r:ojo.width*.006/int.unidad})
      }
      base+=49*17
    }
  }
  return {ojos,dientes}
}
function barrer(ext,int,pesos,canal,grupo,lista,ocular,aplicar){
  const s=estadistica(),signo=ocular?1:-1
  s.muestras=grupo.length;s.triangulos=lista.length
  if(!grupo.length||!lista.length)return s
  const propuesta=Float64Array.from(pesos,w=>w[canal])
  function pose(w){
    const cache=new Map()
    for(const cara of lista)for(const i of cara)if(!cache.has(i))cache.set(i,punto(ext,i,w))
    return {cache,centros:grupo.map(m=>punto(int,m.i,w))}
  }
  let actual
  for(let f=1;f<pesos.length;f++){
    const a=pesos[f-1],b=pesos[f]
    // En reposo los pliegues de los párpados quedan enterrados a propósito.
    if(ocular&&!a[6]&&!b[6]){actual=null;continue}
    const anterior=actual??pose(a)
    actual=pose(b)
    const cajas=grupo.map(({r},j)=>{
      const p=anterior.centros[j],q=actual.centros[j]
      return {p,q,r,lo:p.map((x,k)=>Math.min(x,q[k])-r),hi:p.map((x,k)=>Math.max(x,q[k])+r)}
    })
    for(const cara of lista){
      const t0=cara.map(i=>anterior.cache.get(i)),t1=cara.map(i=>actual.cache.get(i))
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
      for(const t of [t0,t1])for(const v of t)for(let k=0;k<3;k++){
        lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k])
      }
      for(const c of cajas){
        if(lo[0]>c.hi[0]||hi[0]<c.lo[0]||lo[1]>c.hi[1]||hi[1]<c.lo[1]||lo[2]>c.hi[2]||hi[2]<c.lo[2])continue
        const hit=esferaTriangulo(c.p,c.q,c.r,t0,t1)
        anotar(s,hit,f-1)
        if(!hit||!aplicar)continue
        // Separación orientada. La cota máxima de los seis extremos
        // encierra también el triángulo durante el intervalo completo.
        const frente=signo>0?hi[2]-Math.min(c.p[2],c.q[2]):Math.max(c.p[2],c.q[2])-lo[2]
        const despl=Math.max(signo*proyectarFinal(hit)[2],frente+c.r+.003)
        for(const [j,w] of [[f-1,a],[f,b]]){
          // En las claves adyacentes de reposo la geometría del
          // pliegue tiene área nula. Puede adelantarse sin abrir el ojo.
          const maximo=1
          const unidad=Math.abs(int.formas[canal][3*grupo[0].i+2])/int.unidad
          if(w[canal]+despl/unidad>maximo)s.limites++
          propuesta[j]=Math.max(propuesta[j],Math.min(maximo,w[canal]+despl/unidad))
        }
      }
    }
  }
  if(aplicar)for(let j=0;j<pesos.length;j++)pesos[j][canal]=propuesta[j]
  return s
}
export function revisarParpados(ext,int,perfil,pesos,canal){
  return barrer(ext,int,pesos,canal,muestras(int,perfil).ojos,caras(ext,new Set([2,3,5])),true,false)
}

export function resolver(ext,int,perfil,datos,pesos,primerCanal){
  const sello=labios(ext,ext.ids.length-datos.verticesLabios,pesos,primerCanal)
  const {ojos,dientes}=muestras(int,perfil)
  function procesar(canal,grupo,ids,ocular){
    const lista=caras(ext,new Set(ids))
    const inicio=barrer(ext,int,pesos,canal,grupo,lista,ocular,true)
    const segunda=inicio.contactos?barrer(ext,int,pesos,canal,grupo,lista,ocular,true):null
    return {...inicio,segunda:segunda?.contactos??0,restantes:segunda?.contactos?
      barrer(ext,int,pesos,canal,grupo,lista,ocular,false).contactos:0}
  }
  return {intervalos:pesos.length-1,labios:sello,dientes:procesar(primerCanal+1,dientes,[6,11],false),
    parpados:procesar(primerCanal+2,ojos,[2,3,5],true)}
}

