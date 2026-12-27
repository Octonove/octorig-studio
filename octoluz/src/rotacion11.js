// SPDX-License-Identifier: MIT
// Redirigir el pie durante el vuelo antes de resolver el momento del mortal.
import {resolverPoseNativa} from './motion.js'
import {centroDinamico,giroBalistico} from './dinamica05.js'

function medir(rig,planes,giro,f){
 resolverPoseNativa(rig,planes[f])
 const cm=centroDinamico(rig)
 const eje=cm.clone().set(1,0,0)
 const pies=rig.limbs.map(({leg:[a,b,c]})=>{
  const rodilla=b.p.clone().sub(a.p).angleTo(c.p.clone().sub(b.p))*180/Math.PI
  const p=c.p.clone().sub(cm).applyAxisAngle(eje,giro.angulos[f]).add(cm)
  return {p,rodilla}
 })
 return {cm,pies}
}

function proyectar(rig,m,cm){
 resolverPoseNativa(rig,m)
 const delta=cm.clone().sub(centroDinamico(rig)),local=delta.toArray().map(x=>x/rig.scale)
 const mover=v=>v.map((x,j)=>x+local[j])
 m.root=mover(m.root)
 for(const pie of m.feet)pie.p=mover(pie.p)
 for(const mano of m.hands){
  if(mano.muñeca)mano.muñeca=mano.muñeca.clone().add(delta)
  if(mano.anclaCarga)mano.anclaCarga=mano.anclaCarga.clone().add(delta)
 }
}

const paso=(g,f)=>(g.angulos[f]-g.angulos[f-1])*180/Math.PI

// Las dos claves de apoyo quedan intactas. Sólo se sustituyen claves interiores
// de vuelo si los dos pies frenan y la última velocidad de giro no aumenta.
export function giro11(rig,planes,inicio,fin,fps=24,eje='x'){
 if(!Number.isFinite(fps)||!['x','y'].includes(eje))throw Error('Reloj o eje de giro inválido')
 const original=giroBalistico(rig,planes,inicio,fin,fps,eje)
 if(eje!=='x'||fin-inicio<12)return original
 const n=Math.min(Math.round(fps/3),Math.floor((fin-inicio)*.4))
 if(n<4)return original
 if(planes.slice(fin-n+1,fin).some(m=>m.hands.some(h=>h.pesoApoyo||h.anclaCarga)))return original
 try{
  return desplegar(rig,planes,inicio,fin,fps,original,n)
 }finally{
  // Mantener la misma pose de salida del solver de 0.10.
  resolverPoseNativa(rig,planes[fin])
 }
}

function desplegar(rig,planes,inicio,fin,fps,original,n){
 const base=Array.from({length:n+1},(_,d)=>medir(rig,planes,original,fin-d))
 const x=base[0].cm.clone().set(1,0,0)
 const velocidad=antes=>base[0].pies.map(({p},i)=>p.clone().sub(antes.pies[i].p).multiplyScalar(fps))
 const v=velocidad(base[1])
 if(v.some(a=>a.y>=0)||base[0].cm.y>=base[1].cm.y)return original
 const correccion=v.map(a=>a.clone().set(0,Math.max(-2.3*rig.scale,a.y*.28),0)
   .applyAxisAngle(x,-original.angulos[fin-1]))
 const ultimo=paso(original,fin)
 // Al estirar sólo las piernas aumenta el giro al recogerlas. La anticipación
 // del tronco compensa este efecto sin imponer un par externo en el aire.
 for(const fraccion of [.74,.91,1.08]){
  const prueba=planes.slice()
  for(let d=1;d<n;d++){
   const f=fin-d,m=planes[f]
   // d(1-d/n)^3 vale cero en contacto y entra con dos derivadas nulas.
   const peso=d*((n-d)/(n-1))**3
   const feet=m.feet.map((pie,i)=>({...pie,p:pie.p.map((p,j)=>p+correccion[i].getComponent(j)*peso/(fps*rig.scale))}))
   const torso=m.torso.slice()
   torso[0]-=Math.min(16,fraccion*ultimo*peso)
   const p=prueba[f]={...m,feet,hands:m.hands.map(h=>({...h})),torso}
   proyectar(rig,p,base[d].cm)
  }
  let giro
  try{
   giro=giroBalistico(rig,prueba,inicio,fin,fps,'x')
  }catch(error){
   // El vuelo original ya se resolvió. Una silueta tentativa puede requerir
   // más tiempo de giro del disponible. Otros errores deben propagarse.
   if(/^Dinámica · (Cambio de silueta|La duración impide)/.test(error.message))continue
   throw error
  }
  if(giro.minimoGrados<=0||giro.maximoGrados>Math.min(30,original.maximoGrados*1.05)||
     paso(giro,fin)>Math.min(ultimo,paso(giro,fin-1)))continue
  const serie=base.map((_,d)=>medir(rig,prueba,giro,fin-d))
  const final=velocidad(serie[1])
  if(final.some((a,i)=>a.y>=0||a.length()>=v[i].length()))continue
  const error=Math.max(...serie.map(({cm},d)=>cm.distanceTo(base[d].cm)))
  if(error>1e-7||serie.some(({pies},d)=>d>0&&pies.some(({p,rodilla},i)=>
    p.y<=base[0].pies[i].p.y||rodilla<25||Math.abs(rodilla-serie[d-1].pies[i].rodilla)>38)))continue
  for(let d=1;d<n;d++)planes[fin-d]=prueba[fin-d]
  return {...giro,despliegue:{fraccion,errorCentroM:error,ultimoAntesGrados:ultimo,ultimoGrados:paso(giro,fin),
    entradaMps:v.map(p=>p.length()),salidaMps:final.map(p=>p.length())}}
 }
 return original
}
