// SPDX-License-Identifier: MIT
import {giro11} from './rotacion11.js'
import {resolverPoseNativa} from './motion.js'
import {centroDinamico,giroBalistico} from './dinamica05.js'

const grados=180/Math.PI
const paso=(g,f)=>(g.angulos[f]-g.angulos[f-1])*grados

function muestra(rig,m,a){
 resolverPoseNativa(rig,m)
 const cm=centroDinamico(rig),vertical=cm.clone().set(0,1,0)
 const pies=rig.limbs.map(({leg:[h,k,b]})=>{
  const rodilla=k.p.clone().sub(h.p).angleTo(b.p.clone().sub(k.p))*grados
  const p=b.p.clone().sub(cm).applyAxisAngle(vertical,a).add(cm)
  return {p,rodilla}
 })
 return {cm,pies}
}
function centrar(rig,m,cm){
 resolverPoseNativa(rig,m)
 const d=cm.clone().sub(centroDinamico(rig)),delta=d.toArray().map(x=>x/rig.scale)
 for(let j=0;j<3;j++){
  m.root[j]+=delta[j]
  for(const pie of m.feet)pie.p[j]+=delta[j]
 }
 for(const h of m.hands)if(h.muñeca)h.muñeca=h.muñeca.clone().add(d)
}

// Ajustar la llegada en el marco del cuerpo en rotación. Restaurar el centro
// de masa original y recomputar el giro, rechazando un cambio sin ventaja.
export function frenar13(rig,planes,inicio,fin,fps,tipo,base){
 const eje=centroDinamico(rig).set(...(tipo==='mortal'?[1,0,0]:[0,1,0]))
 const tobillos=(m,g,f)=>{
  resolverPoseNativa(rig,m[f])
  const cm=centroDinamico(rig)
  return rig.limbs.map(({leg})=>leg[2].p.clone().sub(cm).applyAxisAngle(eje,g.angulos[f]).add(cm))
 }
 const datos=(m,g)=>{
  const ancla=tobillos(m,g,fin)
  const des=tobillos(m,g,fin-1).map((p,i)=>ancla[i].clone().sub(p))
  return {des,pico:Math.max(...des.map(x=>x.length()))*fps}
 }
 const previa=datos(planes,base)
 let mejor=previa.pico,uso=base
 const n=Math.min(7,fin-inicio-1)
 // Una pirueta ya llega con el tórax contrarrotado. Limitar la
 // corrección adicional para no extender la pierna al tocar suelo.
 for(const peso of (tipo==='pirueta'?[.10,.19]:[.22,.36])){
  const ensayo=planes.slice()
  for(let i=1;i<n;i++){
   const f=fin-i,m=planes[f],w=peso*i*((n-i)/(n-1))**3
   resolverPoseNativa(rig,m)
   const cm=centroDinamico(rig)
   const feet=m.feet.map((p,j)=>{
    const d=previa.des[j].clone()
    d.y*=tipo==='pirueta'?.06:.31
    d.applyAxisAngle(eje,-base.angulos[f]).multiplyScalar(w/rig.scale)
    return {...p,p:p.p.map((x,k)=>x+d.getComponent(k))}
   })
   ensayo[f]={...m,feet,root:m.root.slice(),hands:m.hands.map(h=>({...h}))}
   centrar(rig,ensayo[f],cm)
  }
  let g
  try{g=tipo==='fondo'?base:giroBalistico(rig,ensayo,inicio,fin,fps,tipo==='pirueta'?'y':'x')}
  catch(e){if(!/^Dinámica · (Cambio de silueta|La duración impide)/.test(e.message))throw e;continue}
  const final=datos(ensayo,g)
  if(final.pico>=mejor||final.des.some((v,i)=>v.y>=0||v.length()>=previa.des[i].length()))continue
  if(g.maximoGrados>base.maximoGrados*1.12)continue
  mejor=final.pico
  uso={...g,despliegue:base.despliegue,freno13:{peso,antes:previa.pico,despues:mejor},ensayo}
 }
 if(uso.ensayo){
  for(let f=fin-n+1;f<fin;f++)planes[f]=uso.ensayo[f]
  delete uso.ensayo
 }
 return uso
}
export function giro12(rig,planes,inicio,fin,fps=24,eje='x'){
 const base=giro11(rig,planes,inicio,fin,fps,eje)
 if(eje!=='y'||fin-inicio<12)return base
 const n=Math.min(10,Math.round(fps/3),Math.floor((fin-inicio)*.46))
 if(n<4||planes.slice(fin-n+1,fin).some(m=>m.hands.some(h=>h.pesoApoyo||h.anclaCarga)))return base
 try{
  return desplegar(rig,planes,inicio,fin,fps,n,base)
 }finally{
  resolverPoseNativa(rig,planes[fin])
 }
}
function desplegar(rig,planes,inicio,fin,fps,n,base){
 const medir=(m,g)=>Array.from({length:n+1},(_,i)=>muestra(rig,m[fin-i],g.angulos[fin-i]))
 const antes=medir(planes,base)
 const v=poses=>poses[0].pies.map(({p},k)=>p.clone().sub(poses[1].pies[k].p).multiplyScalar(fps))
 const velocidades=v(antes)
 if(velocidades.some(a=>a.y>=0)||antes[0].cm.y>=antes[1].cm.y)return base
 const eje=antes[0].cm.clone().set(0,1,0)
 const ultimo=paso(base,fin)
 const variantes=[]
 for(const [freno,apertura,torax] of [[.53,.14,.41],[.62,.19,.54],[.68,.22,.61]]){
  const variante=planes.slice()
  for(let i=1;i<n;i++){
   const f=fin-i,m=planes[f],u=i/n
   // Adelantar el pie respecto del centro de masa para llegar con
   // menos velocidad horizontal. La corrección acaba en el ancla.
   const w=i*((1-u)/(1-1/n))**3
   const abrir=Math.sin(Math.PI*u)**2
   const feet=m.feet.map((pie,k)=>{
    const d=velocidades[k].clone()
    d.y*=.51*(1-u)**4
    d.clampLength(0,7*rig.scale).applyAxisAngle(eje,-base.angulos[f]).multiplyScalar(w*freno/(fps*rig.scale))
    return {...pie,p:pie.p.map((x,j)=>x+d.getComponent(j))}
   })
   const torso=m.torso.slice()
   torso[1]-=torax*ultimo*w
   // Separar los brazos y acompañar el frenado con rotación torácica.
   const hands=m.hands.map((h,k)=>{
    const target=h.target.slice()
    target[0]+=(k?-1:1)*apertura*abrir-.044*w
    target[2]+=(k?-1:1)*.052*w
    return {...h,target}
   })
   const q=variante[f]={...m,feet,root:m.root.slice(),torso,hands}
   centrar(rig,q,antes[i].cm)
  }
  let g
  try{
   g=giroBalistico(rig,variante,inicio,fin,fps,'y')
  }catch(e){
   if(/^Dinámica · (Cambio de silueta|La duración impide)/.test(e.message))continue
   throw e
  }
  const serie=medir(variante,g),salida=v(serie),residuo=Math.max(...serie.map(({cm},i)=>cm.distanceTo(antes[i].cm)))
  const final=paso(g,fin)
  const flexion=Math.min(...serie.flatMap(({pies})=>pies.map(p=>p.rodilla)))
  const pico=Math.max(...serie.slice(1).flatMap(({pies},i)=>pies.map((p,j)=>Math.abs(p.rodilla-serie[i].pies[j].rodilla))))
  if(residuo>1e-7||pico>38||flexion<23||g.minimoGrados<=0||g.maximoGrados>Math.min(31,1.22*base.maximoGrados)||final>ultimo)continue
  if(salida.some((a,i)=>a.y>=0||a.length()>=velocidades[i].length()))continue
  if(serie.slice(1).some(({pies})=>pies.some(({p},k)=>p.y<=antes[0].pies[k].p.y)))continue
  const datos={freno,apertura,torax,errorCentroM:residuo,ultimoAntesGrados:ultimo,ultimoGrados:final,entradaMps:velocidades.map(a=>a.length()),salidaMps:salida.map(a=>a.length())}
  const coste=final+.19*pico+datos.salidaMps.reduce((s,x)=>s+x,0)
  variantes.push({coste,variante,g,datos})
 }
 if(!variantes.length)return base
 const {g,datos,variante}=variantes.sort((a,b)=>a.coste-b.coste)[0]
 for(let i=1;i<n;i++)planes[fin-i]=variante[fin-i]
 return {...g,despliegue:datos}
}
