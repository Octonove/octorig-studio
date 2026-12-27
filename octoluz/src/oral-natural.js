// SPDX-License-Identifier: MIT
// Una lengua expuesta ya pertenece a un aparato oral. Verificar la pieza,
// la caída de profundidad y la transición cromática antes de evitar el corte.
import {islas} from './body-islands.js'
import {suave} from './face-voice.js'
const mediana=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
const rosa=([r,g,b])=>r>85&&r>g*1.25&&b>.83*g&&b>.37*r&&b<r*.93
function color(g,i){
  const u=g.uv[2*i],v=g.uv[2*i+1],m=g.map
  const p=m?3*(Math.floor((u%1+1)%1*m.w)+m.w*Math.floor((v%1+1)%1*m.h)):0
  return [0,1,2].map(j=>(m?m.pixels[p+j]:255)*Math.max(0,g.color?.[i*g.stride+j]??1)**(1/2.2))
}
function dominante(g,ids,es){
  let n=0,s=0
  for(let i=0;i<ids.length;i+=Math.ceil(ids.length/60)){n++;s+=Number(es(color(g,ids[i])))}
  return s>.67*n
}
export function gargantaAbierta(g,v,d,[nx,ny,nz]){
  const piezas=islas(g.pos,g.tri,d)
  const opciones=piezas.filter(({centro:c,tam:[a,b,f],min,max,ids})=>
    ids.length>=24&&a>.12&&a<.82&&f>.6*a&&f<3.6&&b>.39*a&&b<2&&
    Math.abs(c[0]-nx/d)<.23&&min[1]<ny/d-.22&&max[1]>ny/d-.96&&
    max[2]>nz/d-1.25&&max[2]<nz/d+.36&&dominante(g,ids,rosa))
  if(opciones.length!==1)return
  const pieza=opciones[0],x0=pieza.centro[0]*d,w=pieza.tam[0]*d
  const u=v.cols/2+(x0-v.cx)*v.px,t=Math.round((v.top-ny)*v.px),dp=d*v.px
  const votos=[]
  for(let a=-4;a<=4;a++){
    const x=Math.round(u+a*w*v.px/20)
    for(let y=Math.max(2,Math.round(t+.1*dp));y<Math.min(v.rows-3,t+1.3*dp);y++){
      const i=3*((y+2)*v.cols+x)
      if(!rosa(v.rgb.subarray(i,i+3)))continue
      const sup=v.point(x,y-1),inf=v.point(x,y+2)
      if(sup[2]<nz-.42*d||sup[2]-inf[2]<.12*d||inf[2]<pieza.min[2]*d||inf[2]>(pieza.max[2]+.03)*d)continue
      votos.push({a,sup,inf});break
    }
  }
  if(votos.length<5)return
  const y=mediana(votos.map(o=>o.sup[1]))
  const grupo=votos.filter(o=>Math.abs(o.sup[1]-y)<.12*d)
  if(grupo.length<5)return
  const {sup}=grupo.sort((a,b)=>Math.abs(a.a)-Math.abs(b.a))[0]
  const ancho=Math.max(.4*d,Math.min(.86*d,2.1*w))
  return {center:sup,width:ancho,height:.38*ancho,gap:.11*ancho,curve:0,kind:'jaw',confidence:.78,
    evidence:{semantic:'lengua expuesta',meridianos:grupo.length,semilla:pieza.ids[0]}}
}

// La superficie de la lengua forma una referencia entre los dos arcos.
// Ajustar la rotación de la mandíbula al eje transversal de su raíz.
export function mandibulaNativa(datos,tri,m,apertura,j){
  const p=datos.POSITION.a,w=m.width,[cx,cy,cz]=m.center
  const piezas=islas(p,tri,w),raiz=piezas.find(a=>a.ids.includes(m.evidence.semilla))
  if(!raiz||raiz.tam[2]<.2)throw Error('Lengua sin recorrido medible')
  const ids=new Set(raiz.ids),z0=raiz.min[2],fondo=raiz.tam[2]
  const niveles=Array.from({length:13},()=>[])
  const indice=z=>Math.max(0,Math.min(12,12*(z-z0)/fondo))
  for(const i of ids)niveles[Math.round(indice(p[3*i+2]/w))].push(p[3*i+1]/w)
  // La punta puede colgar por delante de los incisivos. Ajustar el dorso,
  // nunca promediar el tramo vertical con la cara superior de la lengua.
  const altura=niveles.map(a=>a.length?Math.max(...a):null)
  for(let i=0;i<altura.length;i++)if(altura[i]===null){
    const vecino=niveles.map((a,k)=>a.length?k:-1).filter(k=>k>=0).sort((a,b)=>Math.abs(a-i)-Math.abs(b-i))[0]
    altura[i]=altura[vecino]
  }
  function eje(z){
    const t=indice(z),a=Math.floor(t),b=Math.min(12,a+1)
    return altura[a]+(t-a)*(altura[b]-altura[a])
  }
  const g={uv:datos.TEXCOORD_0?.a??[],color:datos.COLOR_0?.a,stride:datos.COLOR_0?.d,map:datos.map}
  const abajo=new Map()
  let dientes=0
  for(const a of piezas){
    const [x,y,z]=a.centro
    if(a.ids.length<5||a.tam[1]<.04||Math.max(...a.tam)>.48||Math.abs(x-cx/w)>.72||
      z<z0||z>cz/w+.08||Math.abs(y-eje(z))>.42||!dominante(g,a.ids,([r,g,b])=>Math.min(r,g,b)>142&&Math.max(r,g,b)-Math.min(r,g,b)<65))continue
    dientes++
    for(const i of a.ids)abajo.set(i,y<eje(z)+.103)
  }
  const giro=.145*apertura
  const info={boca:j+1,metodo:'arcadas originales',dientes,lengua:[raiz.ids[0],raiz.ids.length],
     indicesContiguos:raiz.ids.at(-1)-raiz.ids[0]+1===ids.size,giroMaximo:giro}
  function mover(i,[x,y,z]){
    const u=(x-cx)/w,q=z/w-z0,r=y/w-altura[0]
    const punta=ids.has(i),dental=abajo.has(i)
    const lateral=1-suave(.46,.93,Math.abs(u))
    const peso=punta?1:dental?Number(abajo.get(i)):lateral*suave(.21,-.032,y/w-eje(z/w))*
      suave(-.89,-.34,y/w-eje(z/w))*suave(.3,.06,z/w-z0-fondo)
    const factor=w*peso*suave(.03,.46,q/fondo)
    const rotar=t=>[0,factor*((Math.cos(t)-1)*r-Math.sin(t)*q),factor*(Math.sin(t)*r+(Math.cos(t)-1)*q)]
    const abrir=rotar(giro),mitad=rotar(.5*giro)
    if(punta)abrir[2]+=.11*w*suave(.72,.96,q/fondo)*apertura
    const redondo=punta||dental?0:w*lateral*suave(-.61,-.3,(z-cz)/w)*suave(.19,.035,Math.abs(y-cy)/w)
    const puntaLibre=punta?w*suave(.62,.95,q/fondo)*suave(-.14,-.5,(y-cy)/w):0
    return [abrir,[-.11*u*redondo,0,.045*redondo],mitad.map((v,k)=>v-abrir[k]/2),[0,.12*puntaLibre,.035*puntaLibre]]
  }
  return {info,mover}
}

// Una costura justo en la silueta se abre sin arrastrar el mentón. Buscar
// el primer nivel que conserve labio inferior y soporte a ambos lados.
export function apoyoLabial(v,u,fin,dp,d,pico){
  const j=(v.top-pico.centro[1])*v.px
  if(fin-j>.082*dp||1.38*pico.ancho>.32*d)return
  for(let y=j;y>=j-.096*dp;y--){
    const z=v.point(u,y)[2]
    if(!Number.isFinite(z)||Math.abs(z-pico.centro[2])>.12*d)continue
    const limite=s=>{
      let a=0
      while(a<.26*dp&&Math.abs(v.point(u+s*a,y)[2]-z)<.14*d)a++
      return a
    }
    const iz=limite(-1),de=limite(1)
    if(fin-y<.10*dp||Math.min(iz,de)<.086*dp||iz+de<.235*dp)continue
    const centro=v.point(u+(de-iz)/2,y)
    if(Math.abs(centro[2]-z)>.06*d)continue
    return {centro,ancho:Math.min(.38*d,(iz+de)*1.14/v.px)/1.38,apoyo:(fin-y)/dp}
  }
}
