// SPDX-License-Identifier: MIT
// Coordenadas adquiridas antes del rig. La guía conserva el punto de superficie
// en tres vistas para descartar que un rayo haya caído en el cuello o en el fondo.
import {project,preview,png} from './face-view.js'
const distancia=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
export function vistasLabio(v,guardar){
 const {cuadro,p,alto,geo:g}=v
 const centro=p.point(384,384),z0=Number.isFinite(centro[2])?centro[2]:0
 return [-34,0,34].map(grados=>{
   const a=grados*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
   const girar=([x,y,z])=>[cuadro.cx+c*(x-cuadro.cx)+s*(z-z0),y,z0+c*(z-z0)-s*(x-cuadro.cx)]
   let vista=p
   if(grados){
     const pos=new Float32Array(g.pos.length)
     for(let k=0;k<pos.length;k+=3)pos.set(girar(g.pos.subarray(k,k+3)),k)
     vista=project({...g,pos},cuadro)
   }
   if(guardar)guardar(grados,png(768,768,preview(vista)))
   return punto=>{
     const u=girar(punto),x=Math.round((u[0]-cuadro.cx)*vista.px+384),y=Math.round((vista.top-u[1])*vista.px)
     if(x<0||y<0||x>=768||y>=768)return false
     const z=vista.z[y*768+x]
     return Number.isFinite(z)&&Math.abs(u[2]-z)<Math.max(.003*alto,3/vista.px)
   }
 })
}
export function superficieLabial(v,centro,extremos,cuatro){
 const [a,d]=extremos,w=distancia(a,d)
 const u=(centro[0]-a[0])/(d[0]-a[0])
 if(!(u>.23&&u<.77&&d[0]>a[0]&&w>v.alto*.009&&w<v.alto*(cuatro?.195:.058)
    &&Math.abs(a[1]-d[1])<.31*w&&Math.abs((a[1]+d[1])/2-centro[1])<.27*w))throw Error('Comisuras incompatibles con la abertura')
 const proyecciones=vistasLabio(v)
 const visibles=[centro,a,d].map(p=>proyecciones.filter(f=>f(p)).length)
 if(visibles[0]<2||Math.min(...visibles)<1)throw Error('Labio sin apoyo de profundidad')
 return {ancho:d[0]-a[0],curva:(a[1]+d[1])/2-centro[1],visibles}
}
export function revisarCostura(datos,bordes,m,formas,j,interior,info,arco){
 const pos=datos.POSITION.a,w=m.width
 const pares=[...new Map(bordes.flat().map(x=>[x[0],x])).values()]
 const activos=pares.filter(([u])=>Math.abs(pos[3*u]-m.center[0])<w*.27)
 const mediana=a=>a.length?a.sort((x,y)=>x-y)[Math.floor(a.length/2)]:null
 const med=[],errores=new Set()
 if(info.oclusion?.rechazo)errores.add(info.oclusion.rechazo)
 if(info.oclusion?.despues?.minimo<0)errores.add('Cruce de coronas entre aperturas')
 if(activos.length<3)errores.add('Costura central insuficiente')
 const eje=activos.map(([u])=>distancia(pos.slice(3*u,3*u+3),m.center)/w)
 if(eje.length&&Math.min(...eje)>.21)errores.add('El corte se desvía del labio')
 for(const t of [0,.25,.5,.75,1]){
  const delta=(i,k,mapas)=>t*(mapas[2*j].get(i)?.[k]||0)+4*t*(1-t)*(mapas[arco]?.get(i)?.[k]||0)
  const aperturas=activos.map(([a,b])=>(delta(a,1,formas)-delta(b,1,formas))/w)
  const ancho=mediana(aperturas)
  if(aperturas.some(x=>x<-.001))errores.add('Inversión de labios')
  if(t===1&&!(ancho>.01))errores.add('Apertura insuficiente')
  let margen=null
  if(info.arcadas?.length===2){
   // Muestras en seis columnas de coronas opuestas. Comparar en el marco
   // del arco, compensando su curvatura. Señalar invasión, sin certificar CCD.
   const bandas=info.arcadas.map(([inicio,n],r)=>{
    const y=Array.from({length:6},()=>[])
    for(let i=inicio;i<inicio+n;i++){
     const x=interior.xyz[3*i]+delta(i,0,interior.delta)
     const h=interior.xyz[3*i+1]+delta(i,1,interior.delta)-(m.curve||0)*4*((x-m.center[0])/w)**2
     y[Math.min(5,Math.floor((i-inicio)*6/n))].push(h)
    }
    return y.map(a=>r?Math.max(...a):Math.min(...a))
   })
   margen=Math.min(...bandas[0].map((x,i)=>(x-bandas[1][i])/w))
   if(margen<-.004)errores.add('Solape vertical de coronas')
  }
  med.push({t,apertura:ancho,margenDental:margen})
 }
 return {metodo:'costura y coronas en reposo y cuatro aperturas',pares:pares.length,centrales:activos.length,muestras:med,alertas:[...errores]}
}
