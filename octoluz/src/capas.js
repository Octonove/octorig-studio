// SPDX-License-Identifier: MIT
import {abrirGLB,verificar} from './face-glb.js'
import {actuacion,suave,voiceEnvelope} from './face-voice.js'
import {actuar} from './actuar.js'
import {huella} from './personaje.js'
const oral={Mandibula:0,Sellar:1,Redondear:2,Estirar:3,Morder:4,Lengua:5,Apertura1:0,Redondeo1:2,ArcoMandibula1:6,Lengua1:5,Labiodental:4,Sellado:1}
function una(lista,mensaje){
 verificar(lista.length===1,mensaje)
 return lista[0]
}
function canal(io,clip,nodo){
 const a=una(io.doc.animations.filter(a=>a.name===clip),'Clip inexistente o ambiguo')
 const c=una(a.channels.filter(c=>c.target.path==='weights'&&(nodo===undefined||c.target.node===nodo)),'Se requiere una sola pista facial. Indica el índice del nodo')
 const s=a.samplers[c.sampler],m=io.doc.meshes[io.doc.nodes[c.target.node].mesh]
 const nombres=m.extras?.targetNames,t=io.leer(s.input,'SCALAR'),v=io.leer(s.output,'SCALAR')
 verificar(nombres?.length>0&&new Set(nombres).size===nombres.length&&v.length===t.length*nombres.length&&
  t.length>=2&&t.every((u,i)=>Number.isFinite(u)&&u>=0&&(!i||u>t[i-1]))&&v.every(Number.isFinite)&&
  (s.interpolation??'LINEAR')==='LINEAR','Pista de pesos irregular o no lineal')
 return {a,c,s,m,nombres,t,v}
}
export function redoblar(b,{clip,nodo,marcas,wav,inicio=0,fps=24}){
 const io=abrirGLB(b),{a,c,s,nombres,t,v}=canal(io,clip,nodo)
 const campos=nombres.map(n=>Object.hasOwn(oral,n)?oral[n]:-1)
 verificar(campos.includes(0),'No hay canal de apertura reconocido')
 const energy=wav?voiceEnvelope(wav,fps):undefined
 const {valores,duracion,tiempos}=actuacion({duration:marcas.duration,mouthCues:marcas.mouthCues,energy,pulso:energy},fps)
 verificar(inicio>=0&&inicio+duracion<=t.at(-1)+1e-5,'La voz no cabe. Extiende primero la actuación')
 const nuevo=v.slice(),N=nombres.length
 let n=0,cambios=0
 for(let f=0;f<t.length;f++){
  const u=t[f]-inicio
  while(n+1<tiempos.length&&tiempos[n+1]<=u)n++
  const j=Math.min(n+1,tiempos.length-1)
  const r=n===j?0:(u-tiempos[n])/(tiempos[j]-tiempos[n])
  const muestra=d=>u<0||u>duracion?0:valores[n*11+d]*(1-r)+valores[j*11+d]*r
  const labio=Array.from({length:6},(_,d)=>muestra(d))
  // La incisión del orco necesita holgura al llevar el labio al diente.
  if(nombres.includes('Mandibula')){
   labio[0]=Math.max(Math.min(1,labio[0]*1.13),labio[4]*.146)
  }
  labio.push(labio[0]**2)
  for(const [k,d] of campos.entries())if(d>=0){
   const i=f*N+k
   nuevo[i]=labio[d]
   if(nuevo[i]!==v[i])cambios++
  }
 }
 // Nunca se escribe sobre un accessor compartido por otro personaje o clip.
 const salida=io.atributo(nuevo,'SCALAR')
 if(a.channels.filter(x=>x.sampler===c.sampler).length===1)s.output=salida
 else c.sampler=a.samplers.push({...s,output:salida})-1
 const bytes=io.cerrar({conservarVistas:true}),final=canal(abrirGLB(bytes),clip,c.target.node)
 verificar(v.every((x,i)=>campos[i%N]!==-1||x===final.v[i]),'Cambió un canal protegido')
 verificar(cambios>0&&nuevo.some((v,i)=>campos[i%N]===0&&v>.01),'La sustitución no produjo habla muestreable')
 return {bytes,informe:{origen:huella(b),salida:huella(bytes),nodo:c.target.node,clip,inicio,duracion,cambios,
  orales:nombres.filter((_,i)=>campos[i]>=0),protegidos:nombres.filter((_,i)=>campos[i]<0),claves:t.length}}
}
export function capaCorporal(bytes,informe){
 const io=abrirGLB(bytes),{doc}=io
 const a=doc.animations[0],node=doc.nodes.findIndex(n=>n.mesh!==undefined&&n.skin!==undefined)
 const m=doc.meshes[doc.nodes[node].mesh],ficha=m.extras.octorig
 verificar(ficha?.perfil==='orco'&&ficha.tejidos?.length===4&&m.weights.length===17,'Usa el personaje compatible con esta acción')
 const N=m.weights.length,v=new Float32Array(N*informe.claves)
 const {habla,fin}=informe
 for(let i=0;i<informe.claves;i++){
  const r=(i-habla)/(fin-habla)
  const pico=(t,a,b,c)=>suave(a,b,t)*suave(c,b,t)
  // El ojo anticipa la sonrisa. El segundo acento termina en una mirada
  // sostenida y conserva la tensión incluso después de la última sílaba.
  const enfado=suave(.315,.51,r)*(.84+.16*pico(r,.715,.86,1.06))*(1-.28*suave(1.03,1.22,r))
  const sonrisa=suave(42,59,i)*suave(.41,.19,r)*(1-.18*pico(r,.025,.084,.162))
  const mirada=.84*suave(21,27,i)-.66*pico(r,.19,.28,.395)-.71*suave(.41,.5,r)
  const gesto=[Math.max(pico(i,28,30,34),pico(i,45,47,51),pico(r,.392,.412,.448)),
   .09+.78*pico(i,29,43,65)+.42*sonrisa+.23*pico(r,-.03,.095,.34),
   .32*pico(i,6,11,23),mirada,
   .46*pico(i,31,48,68)+.34*pico(r,.12,.205,.39),sonrisa,
   .22*(1-sonrisa)*(1-enfado)+enfado]
  if(i>fin&&informe.frames-fin>72){
   // Escucha la réplica y acaba sorprendido. La mandíbula se reserva al diálogo.
   const oir=(i-fin)/(informe.frames-fin)
   gesto[0]=Math.max(gesto[0],pico(oir,.074,.086,.102),pico(oir,.858,.871,.899))
   gesto[1]=.17+.77*suave(.75,.94,oir)
   gesto[2]=.57*suave(.425,.51,oir)
   gesto[3]=.45*suave(.045,.1,oir)*suave(.5,.42,oir)
   gesto[4]=.84*suave(.02,.26,oir)
   gesto[6]*=1-.91*suave(.1,.45,oir)
  }
  v.set(gesto.map(x=>Math.max(0,Math.min(x,1))),N*i+6)
  for(const t of ficha.tejidos)v[N*i+m.extras.targetNames.indexOf(t.nombre)]=suave(24,110,informe.flexion[t.articulacion][i])
 }
 const input=a.samplers[0].input
 verificar(io.leer(input,'SCALAR').length===informe.claves,'Muestreo incompatible')
 a.channels.push({target:{node,path:'weights'},sampler:a.samplers.push({input,output:io.atributo(v,'SCALAR'),interpolation:'LINEAR'})-1})
 return io.cerrar()
}
export function interpretar(b,wav,marcas,total){
 const fps=24,habla=65,fin=habla+Math.ceil(marcas.duration*fps),frames=total??fin+30
 const {bytes,informe}=actuar(b,{fps,habla,fin,frames})
 const cuerpo=capaCorporal(bytes,informe)
 const voz=redoblar(cuerpo,{clip:'taberna',wav,marcas,inicio:habla/fps,fps})
 return {bytes:voz.bytes,informe:{...informe,personaje:huella(b),voz:voz.informe,boca:medirBoca(voz.bytes)}}
}
// Separación proyectada en el eje vertical local, antes del skinning.
// No se usa como prueba de colisión volumétrica.
export function medirBoca(b,clip='taberna'){
 const io=abrirGLB(b),{m,t,v,nombres}=canal(io,clip),p=m.primitives[0],N=nombres.length
 const {primero,labios}=m.extras.octorig,xyz=io.leer(p.attributes.POSITION,'VEC3')
 const puntos=Array.from({length:labios/2},(_,j)=>primero+2*j)
 const base=b.byteOffset+28+b.readUInt32LE(12)
 const deltas=p.targets.map(r=>{
  const a=io.doc.accessors[r.POSITION],s=a.sparse
  if(!s)return puntos.map(()=>0)
  function leer(item,t,n){
   const w=io.doc.bufferViews[item.bufferView],offset=item.byteOffset??0
   verificar(n*4+offset<=w.byteLength&&s.indices.componentType===5125,'Forma dispersa no compatible')
   return new t(b.buffer,base+(w.byteOffset??0)+offset,n)
  }
  const ids=leer(s.indices,Uint32Array,s.count),d=leer(s.values,Float32Array,s.count*3)
  const dy=i=>{const j=ids.indexOf(i);return j<0?0:d[3*j+1]}
  return puntos.map(i=>dy(i)-dy(i+1))
 })
 let minima=Infinity,cruces=0,abierto=0
 const serie=Array.from(t,(_,f)=>{
  let alto=0
  for(const [j,i] of puntos.entries()){
   let y=xyz[3*i+1]-xyz[3*i+4]
   for(let k=0;k<N;k++)y+=v[f*N+k]*deltas[k][j]
   y*=1000
   minima=Math.min(minima,y)
   if(y<-.01)cruces++
   if(Math.abs(xyz[i*3])<.012)alto=Math.max(alto,y)
  }
  if(alto>1.5)abierto++
  return alto
 })
 const mayor=Math.max(...serie)
 return {pares:puntos.length,muestras:t.length,cruces,minima,abierto,mayor,frame:serie.indexOf(mayor),serie}
}
