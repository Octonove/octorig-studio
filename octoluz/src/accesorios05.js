// SPDX-License-Identifier: MIT
import {Matrix4,Vector3} from 'three'
import {abrirGLB,verificar} from './face-glb.js'
import {texture} from './face-view.js'
import {cadena} from './secundario.js'
import {prepararPielParkour} from './auditar-parkour.js'
import {corregirPliegues,auditoriaFinal} from './eye-cierre05.js'

const tramo=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)))
const suave=(t)=>t*t*(3-2*t)
const evaluar=e=>e.avisos.length===0&&e.vistas.length===5&&e.vistas.every(v=>v.residuo<=.09&&v.muestras>=45)

function ojosFinales(bytes){
 const salida={bytes,informe:{estado:'sin paneles compatibles'}}
 const antes=auditoriaFinal(bytes)
 if(!antes)return salida
 if(antes.every(evaluar))return {bytes,informe:{estado:'conservado',antes,despues:antes}}
 // El presupuesto es un intento de reconstrucción sobre los pliegues 33.
 // No se acepta un arreglo que rompa otro ojo.
 let candidato
 try{candidato=corregirPliegues(bytes)}
 catch(e){return {bytes,informe:{estado:'revisar',antes,motivo:e.message}}}
 const despues=auditoriaFinal(candidato.bytes)
 const correcto=despues?.length===antes.length&&despues.every(evaluar)
 return {bytes:correcto?candidato.bytes:bytes,informe:{estado:correcto?'corregido':'revisar',antes,
   reconstruccion:candidato.resumen,despues:correcto?despues:antes,descartado:correcto?undefined:despues}}
}

// Recalcular los modos de movimiento de la ropa y la nuca a partir de
// sus anclajes en el esqueleto final. No reutilizar la caminata de origen.
function secundarios(io,m,p,clip,bytes,frames,fps){
 const nombres=m.extras.targetNames
 const modos=['Tejido','Caida','Cabello'].filter(n=>nombres.includes(n))
 if(!modos.length)return {estado:'sin campos secundarios identificables'}
 const posicion=io.doc.accessors[p.attributes.POSITION],h=posicion.max[1]-posicion.min[1]
 const piel=prepararPielParkour(bytes,frames,fps)
 const anclas=['Hips','Head'].map(n=>{
   const i=piel.nombres.indexOf(n)
   verificar(i>=0,'Falta anclaje '+n)
   return {i,local:new Vector3().setFromMatrixPosition(piel.huesos[i].inv.clone().invert()),trayectoria:[]}
 })
 const M=new Matrix4()
 for(let f=0;f<=frames;f++){
  piel.clave(f,f,0)
  for(const a of anclas)a.trayectoria.push(a.local.clone().applyMatrix4(M.fromArray(piel.matrices,16*a.i)).toArray())
 }
 const tela=cadena(anclas[0].trayectoria,fps,h,{largo:.22,perdida:5,rigidez:37})
 const nuca=cadena(anclas[1].trayectoria,fps,h,{largo:.096,perdida:6,rigidez:54})
 const c=clip.channels.find(c=>c.target.path==='weights'),s=clip.samplers[c.sampler]
 const v=io.leer(s.output,'SCALAR').slice(),N=nombres.length
 verificar(v.length===(frames+1)*N,'Reloj secundario incompatible')
 const campos={}
 for(const nombre of modos){
  const k=nombres.indexOf(nombre)
  const forma=io.doc.accessors[p.targets[k].POSITION]
  const max=Math.hypot(...forma.max.map((x,j)=>Math.max(Math.abs(x),Math.abs(forma.min[j]))))
  let pico=0,modificadas=0
  for(let f=0;f<=frames;f++){
   const j=f*N+k
   const x=nombre==='Tejido'?tela.serie[f][0]/(.036*h):nombre==='Caida'?tela.serie[f][1]/(.006*h):nuca.serie[f][0]/(.018*h)
   const nuevo=Math.min(1,Math.max(0,x))
   if(Math.abs(v[j]-nuevo)>1e-6)modificadas++
   v[j]=nuevo;pico=Math.max(pico,nuevo)
  }
  campos[nombre]={vertices:forma.sparse?.count??forma.count,modificadas,pesoMaximo:pico,cotaMm:1000*max*pico}
 }
 const resto=io.doc.animations
 io.doc.animations=[]
 s.output=io.atributo(v,'SCALAR',{sustituir:s.output})
 io.doc.animations=resto
 return {estado:'calculado',metodo:'cadenas amortiguadas de tres segmentos, seis subpasos por clave',campos,
  contactosForro:{tela:tela.contactos,nuca:nuca.contactos},limite:'Cabello y tejido son campos de influencia de nuca y ropa. Incluyen material adyacente y no identifican todos los objetos ni simulan hebras.'}
}

// Determinar islas metálicas por el canal azul PBR. Las costuras UV
// coincidentes quedan en el mismo grupo e influyen de manera idéntica.
export function islasMetalicas(P,T,metal){
 const n=P.length/3,clave=i=>P[i*3]+':'+P[i*3+1]+':'+P[i*3+2]
 const indice=new Map(),alias=new Uint32Array(n),padre=new Uint32Array(n),suma=new Float64Array(n),cuenta=new Uint32Array(n)
 for(let i=0;i<n;i++){
  const k=clave(i)
  if(!indice.has(k))indice.set(k,i)
  const a=indice.get(k)
  alias[i]=a;padre[i]=i;suma[a]+=metal[i];cuenta[a]++
 }
 const media=i=>suma[i]/cuenta[i]
 const buscar=i=>{while(padre[i]!==i){padre[i]=padre[padre[i]];i=padre[i]}return i}
 function unir(a,b){a=buscar(a);b=buscar(b);padre[Math.max(a,b)]=Math.min(a,b)}
 const activos=new Uint8Array(n),borde=new Uint8Array(n)
 for(let k=0;k<T.length;k+=3){
  const a=alias[T[k]],b=alias[T[k+1]],c=alias[T[k+2]]
  if(Math.min(media(a),media(b),media(c))<.61){borde[a]=borde[b]=borde[c]=1;continue}
  unir(a,b);unir(b,c);activos[a]=activos[b]=activos[c]=1
 }
 const piezas=new Map()
 for(let i=0;i<n;i++)if(activos[alias[i]]){
  const id=buscar(alias[i])
  if(!piezas.has(id))piezas.set(id,{ids:[],metal:0})
  const q=piezas.get(id)
  q.ids.push(i);q.metal+=media(alias[i])
 }
 return {piezas:[...piezas.values()].map(q=>({...q,metal:q.metal/q.ids.length})),alias,borde}
}

function placas(io,m,p,bytes){
 const {doc,leer}=io,mat=doc.materials?.[p.material]?.pbrMetallicRoughness,ref=mat?.metallicRoughnessTexture
 if(!ref||p.attributes.TEXCOORD_0===undefined||ref.texCoord||ref.extensions)return {estado:'sin mapa de metal compatible'}
 const mapa=texture(bytes,{...doc,materials:[{pbrMetallicRoughness:{baseColorTexture:ref}}]},{material:0})
 if(!mapa)return {estado:'textura de metal ilegible'}
 const a=p.attributes,uv=leer(a.TEXCOORD_0,'VEC2'),P=leer(a.POSITION,'VEC3'),T=leer(p.indices,'SCALAR',[5125,5123])
 const W=leer(a.WEIGHTS_0,'VEC4').slice(),J=leer(a.JOINTS_0,'VEC4',[5121,5123])
 const nombres=doc.skins[0].joints.map(i=>doc.nodes[i].name),metal=new Float32Array(P.length/3)
 for(let i=0;i<metal.length;i++){
  const x=Math.floor((uv[2*i]%1+1)%1*mapa.w),y=Math.floor((uv[2*i+1]%1+1)%1*mapa.h)
  metal[i]=(mat.metallicFactor??1)*mapa.pixels[3*(x+mapa.w*y)+2]/255
 }
 const {piezas,alias,borde}=islasMetalicas(P,T,metal),datos=[]
 let total=0
 for(const q of piezas){
  if(q.ids.length<100||q.metal<.75)continue
  const sumas=new Float64Array(nombres.length)
  for(const i of q.ids)for(let k=4*i;k<4*i+4;k++)sumas[J[k]]+=W[k]/q.ids.length
  const ancla=sumas.indexOf(Math.max(...sumas)),hueso=nombres[ancla]
  let fijados=0,transicion=0
  if(sumas[ancla]>=.8&&/^(Left|Right)(ForeArm|Arm|Leg|UpLeg)$/.test(hueso)){
   for(const i of q.ids){
    if(borde[alias[i]])continue
    for(let k=4*i;k<4*i+4;k++)if(J[k]===ancla&&W[k]>.85){
     const u=suave(tramo(W[k],.85,.966))
     if(u===1)fijados++;else transicion++
     for(let j=4*i;j<4*i+4;j++)W[j]=W[j]*(1-u)+(j===k?u:0)
     break
    }
   }
  }
  total+=fijados+transicion
  datos.push({hueso,metal:q.metal,influencia:sumas[ancla],vertices:q.ids.length,fijados,transicion})
 }
 if(total)io.atributo(W,'VEC4',{sustituir:a.WEIGHTS_0,target:34962})
 return {estado:total?'núcleos vinculados':'sin anclajes inequívocos',piezas:datos,limite:'Solo el núcleo de los paneles metálicos con hueso dominante. Se conservan zonas mixtas, bordes y accesorios soldados sin evidencia suficiente.'}
}

export function accesorios(bytes,informe={}){
 const io=abrirGLB(bytes),m=io.doc.meshes[0],p=m.primitives[0],clip=io.doc.animations.find(c=>c.name==='parkour')
 verificar(clip&&m.extras?.targetNames,'Se requiere una toma de parkour con canales de rostro')
 const frames=io.doc.accessors[clip.samplers[0].input].count-1
 const ropa=secundarios(io,m,p,clip,bytes,frames,informe.fps??24)
 const metal=placas(io,m,p,bytes)
 const salida=ojosFinales(io.cerrar())
 return {bytes:salida.bytes,informe:{schema:'octorig.accesorios/1',ropa,metal,ojos:salida.informe}}
}
