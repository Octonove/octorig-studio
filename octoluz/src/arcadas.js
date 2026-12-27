// SPDX-License-Identifier: MIT
import {islas} from './body-islands.js'
import {suave} from './face-voice.js'

// Exigir dos piezas independientes que mezclan esmalte y encía, y una lengua
// más estrecha. Una mancha blanca, una barba o unos labios rojos no bastan.
export function arcadas(g,tri,m){
 const {map,POSITION:{a:p},TEXCOORD_0:uv,COLOR_0:col}=g
 if(!map&&!col)return null
 const [cx,cy,cz]=m.center,w=m.width
 const candidatos=islas(p,tri,w).filter(a=>a.ids.length>=22&&a.tam[0]>.24&&a.tam[0]<3.4&&a.tam[1]>.10&&a.tam[2]>.18&&
  Math.max(...a.tam)<5&&Math.abs(a.centro[0]-cx/w)<.52&&Math.abs(a.centro[1]-cy/w)<1.6&&Math.abs(a.max[2]-cz/w)<1.5)
 for(const a of candidatos){
  let esmalte=0,rojo=0
  for(const i of a.ids){
   const u=uv?.a[2*i]??0,v=uv?.a[2*i+1]??0
   const j=map?3*(Math.floor(((u%1+1)%1)*map.w)+map.w*Math.floor(((v%1+1)%1)*map.h)):0
   const [r,g,b]=[0,1,2].map(k=>(map?map.pixels[j+k]:255)*Math.max(0,col?.a[i*col.d+k]??1)**(1/2.2))
   if(Math.min(r,g,b)>145&&Math.max(r,g,b)-Math.min(r,g,b)<64)esmalte++
   if(r>83&&r>1.3*g&&r>1.27*b&&b>.45*g)rojo++
  }
  a.dental=esmalte>.12*a.ids.length&&rojo>.09*a.ids.length&&esmalte+rojo>.68*a.ids.length
  a.lingual=rojo>.74*a.ids.length&&!a.dental
  a.esmalte=esmalte
 }
 const dientes=candidatos.filter(a=>a.dental).sort((a,b)=>a.centro[1]-b.centro[1])
 if(dientes.length!==2)return null
 const [baja,alta]=dientes,D=(alta.tam[0]+baja.tam[0])/2
 const musculo=candidatos.filter(a=>a.lingual&&a.tam[0]<D&&a.tam[2]>.54*D&&a.max[2]<alta.max[2]+D*.1)
 if(musculo.length!==1||Math.abs(alta.tam[0]-baja.tam[0])>.31*D||alta.centro[1]-baja.centro[1]<.04*D||
    Math.abs(alta.centro[0]-baja.centro[0])>.18*D||Math.abs(alta.centro[2]-baja.centro[2])>.79*D)return null
 return {baja,alta,lengua:musculo[0],ancho:D*w}
}
export function abrirArcadas(datos,m,conjunto,apertura,j){
 const {baja,alta,lengua,ancho:w}=conjunto
 const [cx,cy,cz]=m.center
 const mandibula=new Set(baja.ids),maxilar=new Set(alta.ids),punta=new Set(lengua.ids)
 const z0=Math.min(lengua.min[2],baja.min[2])*m.width-.16*w,y0=cy+.34*w
 const giro=Math.min(.235,.26*w/Math.max(.5*w,cz-z0))*apertura
 const info={boca:j+1,metodo:'arcadas conservadas',ancho:w,dientes:2,unidadDental:'arcadas verificadas',
  esmalte:[baja.esmalte,alta.esmalte],lengua:[lengua.ids[0],lengua.ids.length],giroMaximo:giro,
  eje:[cx,y0,z0],inferior:baja.ids.length,superior:alta.ids.length}
 function mover(i,[x,y,z]){
  const u=(x-cx)/w,v=(y-cy)/w,q=(z-cz)/w,oral=punta.has(i),dental=mandibula.has(i)||maxilar.has(i)
  const r=y-y0,f=z-z0
  const zona=suave(.96,.43,Math.abs(u))*suave(-1.06,-.48,v)*suave(.65,.12,q)*suave(0,.52,f/w)
  const peso=mandibula.has(i)?1:maxilar.has(i)?0:oral?.85:zona*suave(.075,-.15,v+.38*q)
  const rotar=t=>[0,peso*((Math.cos(t)-1)*r-Math.sin(t)*f),peso*(Math.sin(t)*r+(Math.cos(t)-1)*f)]
  const abrir=rotar(giro),mitad=rotar(.5*giro)
  const labio=dental||oral?0:zona*suave(.5,.12,Math.abs(v))*suave(-.61,-.08,q)*w
  const puntaLibre=oral?w*suave(.36,.96,(z/m.width-lengua.min[2])/lengua.tam[2]):0
  return [abrir,[-.074*u*labio,0,.042*labio],mitad.map((v,k)=>v-abrir[k]/2),[0,.045*puntaLibre,.035*puntaLibre]]
 }
 // Medir la separación de las dos coronas nativas en celdas que se
 // enfrentan a lo largo de la mordida. Conservar los solapes de origen.
 const P=datos.POSITION?.a
 function distancias(t){
   const superior=new Map(),inferior=new Map()
   for(const [ids,tabla,extremo] of [[alta.ids,superior,Math.min],[baja.ids,inferior,Math.max]]){
    for(const i of ids){
     const p=P.slice(3*i,3*i+3)
     if(p[2]<cz-.55*w)continue
     const [a,,q]=mover(i,p)
     const [x,y,z]=p.map((s,k)=>s+t*a[k]+4*t*(1-t)*q[k])
     const llave=Math.round((x-cx)*18/w)+100*Math.round((z-cz)*18/w)
     tabla.set(llave,extremo(tabla.get(llave)??y,y))
    }
   }
   const separaciones=Array.from(superior.keys()).filter(k=>inferior.has(k)).map(k=>(superior.get(k)-inferior.get(k))/w)
   return {t,celdas:separaciones.length,inversiones:separaciones.filter(d=>d<-.01).length,mediana:separaciones.sort((a,b)=>a-b)[Math.floor(separaciones.length/2)]??null}
 }
 if(!P)return {info:{...info,control:{muestras:[],alertas:['Arcadas sin superficie medible']}},mover,contiene:i=>mandibula.has(i)||maxilar.has(i)||punta.has(i)}
 const muestras=[0,.25,.5,.75,1].map(distancias)
 const alertas=[]
 if(muestras[0].celdas<3)alertas.push('Mordida sin confirmar')
 if(muestras.some(r=>r.inversiones>muestras[0].inversiones))alertas.push('Solape nuevo de arcadas')
 info.control={metodo:'arcadas nativas por columnas de profundidad',muestras,alertas}
 return {info,mover,contiene:i=>mandibula.has(i)||maxilar.has(i)||punta.has(i)}
}