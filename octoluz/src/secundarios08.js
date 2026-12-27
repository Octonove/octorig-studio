// SPDX-License-Identifier: MIT
// Modos locales de inercia. El GLB guarda desplazamientos en el espacio de
// reposo y las rotaciones de la piel los transportan al mundo con cada hueso.
import {Vector3,Matrix4,Quaternion} from 'three'
import {abrirGLB,verificar} from './face-glb.js'
import {prepararPielParkour} from './auditar-parkour.js'
import {sparse} from './contacto-3d.js'
import {islasMetalicas} from './accesorios05.js'
import {texture} from './face-view.js'
const V=(...x)=>new Vector3(...x)
const suave=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)}
const ventana=(x,a,b,c,d)=>suave(x,a,b)*suave(x,d,c)

// Integrar el desplazamiento del material respecto al ancla. La gravedad
// del reposo ya está en la forma original. Se resta sólo en ese sistema.
export function oscilador08(anclas,fps,{hz,perdida,radio,ganancia}){
 verificar(Number.isFinite(fps)&&fps>=12&&hz>0&&hz<=10&&perdida>0&&radio>0&&ganancia>0,'Oscilador inválido')
 const omega=2*Math.PI*hz,dt=1/(8*fps),x=V(),v=V(),pesos=[]
 let saturaciones=0
 for(const [f,{p,q}] of anclas.entries()){
  const a=f&&f+1<anclas.length?anclas[f-1].p.clone().add(anclas[f+1].p).addScaledVector(p,-2).multiplyScalar(fps*fps):V()
  const g=V(0,-9.81,0)
  const fuerza=g.clone().sub(a).applyQuaternion(q.clone().invert()).sub(g).clampLength(0,48).multiplyScalar(ganancia)
  for(let paso=0;paso<8;paso++){
   v.addScaledVector(fuerza,dt).addScaledVector(x,-omega*omega*dt).multiplyScalar(Math.exp(-2*perdida*omega*dt))
   x.addScaledVector(v,dt)
   if(x.length()>radio){
    x.setLength(radio)
    v.addScaledVector(x,-Math.max(0,v.dot(x))/(radio*radio))
    saturaciones++
   }
  }
  verificar(Number.isFinite(x.lengthSq()),'Inercia no finita')
  pesos.push(x.clone().divideScalar(radio))
 }
 return {pesos,saturaciones}
}

function detectarMetal(bytes,io,p,P,J,W,nombres){
 const {doc,leer}=io,a=p.attributes,mat=doc.materials?.[p.material]?.pbrMetallicRoughness,ref=mat?.metallicRoughnessTexture
 const metal=new Float32Array(P.length/3),placas=new Float32Array(metal.length)
 if(!ref||a.TEXCOORD_0===undefined||ref.texCoord||ref.extensions)return {metal,placas}
 const mapa=texture(bytes,{...doc,materials:[{pbrMetallicRoughness:{baseColorTexture:ref}}]},{material:0})
 if(!mapa)return {metal,placas}
 const uv=leer(a.TEXCOORD_0,'VEC2'),T=leer(p.indices,'SCALAR',[5125,5123])
 for(let i=0;i<metal.length;i++){
  const x=Math.floor((uv[2*i]%1+1)%1*mapa.w),y=Math.floor((uv[2*i+1]%1+1)%1*mapa.h)
  metal[i]=(mat.metallicFactor??1)*mapa.pixels[3*(x+mapa.w*y)+2]/255
 }
 const {piezas,alias,borde}=islasMetalicas(P,T,metal)
 for(const pieza of piezas){
  if(pieza.ids.length<100||pieza.metal<.75)continue
  for(const i of pieza.ids){
   if(borde[alias[i]])continue
   for(let j=4*i;j<4*i+4;j++)if(/^(Left|Right)ForeArm$/.test(nombres[J[j]]))
    placas[i]=suave(W[j],.82,.99)
  }
 }
 return {metal,placas}
}

// El campo de cabello anterior aporta una máscara posterior de nuca. La cara,
// los dedos y el calzado se excluyen incluso si sólo tienen peso parcial.
function nuca(bytes,io,p,m,N){
 const k=m.extras.targetNames.indexOf('Cabello'),v=new Float32Array(N)
 if(k<0)return v
 const par=sparse(bytes,io.doc,p.targets[k].POSITION,N)
 if(!par)return v
 const [ids,d]=par
 let max=0
 for(const [j,i] of ids.entries()){
  v[i]=Math.hypot(d[3*j],d[3*j+1],d[3*j+2]);max=Math.max(max,v[i])
 }
 if(max)for(const i of ids)v[i]/=max
 return v
}
const lados=['Left','Right']
function regiones(bytes,io,piel,m,p,h){
 const {P,J,W,N,lista}=piel.partes[0]
 const {metal,placas}=detectarMetal(bytes,io,p,P,J,W,piel.nombres)
 const pelo=nuca(bytes,io,p,m,N)
 const origen=k=>V().setFromMatrixPosition(piel.huesos[piel.nombres.indexOf(k)].inv.clone().invert())
 const grupo=(nombre,hueso,centro,radio,hz,perdida,ganancia)=>({
  nombre,hueso,centro,hz,perdida,ganancia,radio:radio*h,indice:piel.nombres.indexOf(hueso),campo:[],anclas:[]
 })
 const cintura=grupo('Cintura','Hips',origen('Hips'),.005,3.8,.51,.28)
 const cabello=grupo('Nuca','Head',origen('Head').add(V(0,h*.082,-h*.019)),.0046,4.7,.47,.29)
 const brazos=lados.map(l=>{
  const a=origen(l+'Arm'),b=origen(l+'ForeArm'),c=origen(l+'Hand')
  const musculo=grupo('Brazo'+l,l+'Arm',a.clone().lerp(b,.5),.0025,6.6,.64,.27)
  const brazal=grupo('Brazal'+l,l+'ForeArm',b.clone().lerp(c,.5),.0014,7.2,.56,.14)
  return {a,eje:b.clone().sub(a),musculo,brazal}
 })
 const mascaras=piel.nombres.map(n=>/Hand|Foot|Toe|Eye|Jaw/.test(n)?1:/^(Head|Neck)$/.test(n)?2:/^Hips$|UpLeg/.test(n)?3:/^LeftArm$/.test(n)?4:/^RightArm$/.test(n)?5:0)
 const w=new Float64Array(6),pos=V()
 for(let i=0;i<N;i++)if(lista[i]){
  pos.fromArray(P,i*3);w.fill(0)
  for(let j=4*i;j<4*i+4;j++)w[mascaras[J[j]]]+=W[j]
  if(w[1]>0)continue
  if(w[2]>.5&&pelo[i]>.01&&pos.z<cabello.centro.z+.011*h){
   cabello.campo.push([i,pelo[i]])
  }
  if(w[2]>0)continue
  const y=(pos.y-cintura.centro.y)/h
  const libre=suave(metal[i],.6,.25)
  const tela=ventana(y,-.105,-.051,.004,.066)*suave(w[3],.08,.72)*suave(Math.abs(pos.x-cintura.centro.x)/h,.168,.104)*libre
  if(tela>.003)cintura.campo.push([i,tela])
  for(const [k,{a,eje,musculo,brazal}] of brazos.entries()){
   if(placas[i]>.01)for(let j=4*i;j<4*i+4;j++){
    if(W[j]>.82&&piel.nombres[J[j]]===brazal.hueso)brazal.campo.push([i,placas[i]])
   }
   if(w[4+k]<.3||!libre)continue
   const radio=pos.clone().sub(a),u=radio.dot(eje)/eje.lengthSq()
   radio.addScaledVector(eje,-u)
   const influencia=libre*suave(w[4+k],.3,.92)*ventana(u,.06,.36,.62,.94)*suave(radio.length()/h,.007,.022)
   if(influencia>.002)musculo.campo.push([i,influencia,radio.normalize()])
  }
 }
 const candidatos=[cintura,cabello,...brazos.flatMap(a=>[a.musculo,a.brazal])]
 // Intersección de las máscaras sobre los vértices repetidos de una misma
 // posición. Si una copia pertenece a una región protegida, inmovilizar todas.
 const alias=new Uint32Array(N),cuenta=new Uint32Array(N),indice=new Map()
 for(let i=0;i<N;i++)if(lista[i]){
  const id=P[3*i]+':'+P[3*i+1]+':'+P[3*i+2]
  if(!indice.has(id))indice.set(id,i)
  alias[i]=indice.get(id);cuenta[alias[i]]++
 }
 for(const g of candidatos){
  const vistos=new Uint32Array(N),min=new Float64Array(N).fill(Infinity)
  for(const [i,w] of g.campo){vistos[alias[i]]++;min[alias[i]]=Math.min(w,min[alias[i]])}
  g.campo=g.campo.filter(([i])=>vistos[alias[i]]===cuenta[alias[i]])
  for(const q of g.campo)q[1]=min[alias[q[0]]]
 }
 return candidatos.filter(g=>g.campo.length>=16)
}

export function secundarios08(bytes,r){
 const io=abrirGLB(bytes),{doc,leer}=io,m=doc.meshes[0],p=m.primitives[0],nombres=m.extras?.targetNames
 const clip=doc.animations?.find(c=>c.name==='parkour'),canal=clip?.channels.find(c=>c.target.path==='weights')
 verificar(canal&&nombres?.length&&doc.animations.length===1,'Faltan canales de interpretación únicos')
 verificar(!nombres.some(k=>k.startsWith('Inercia08')),'La inercia ya se ha calculado')
 const s=clip.samplers[canal.sampler],previo=leer(s.output,'SCALAR'),n=nombres.length
 const {frames,fps}=r,alto=doc.accessors[p.attributes.POSITION],h=alto.max[1]-alto.min[1]
 verificar(previo.length===n*(frames+1)&&m.weights.length===n&&m.primitives.every(q=>q.targets.length===n),'Reloj o formas incompatibles')
 const piel=prepararPielParkour(bytes,frames,fps)
 const campos=regiones(bytes,io,piel,m,p,h)
 const informe={metodo:'inercia-local/1',subpasos:8,campos:[],limite:'Influencia por pesos, posición y metal PBR. Aproxima tejido superficial y la región de nuca. No distingue hebras, músculos internos ni prendas soldadas.'}
 if(!campos.length)return {bytes,informe}
 verificar(3*campos.length+n<=128,'Faltan canales para la inercia')
 for(let f=0;f<=frames;f++){
  piel.clave(f,f,0)
  for(const g of campos){
   const M=new Matrix4().fromArray(piel.matrices,16*g.indice)
   g.anclas.push({p:g.centro.clone().applyMatrix4(M),q:new Quaternion().setFromRotationMatrix(M).normalize()})
  }
 }
 const ancho=n+3*campos.length,valores=new Float32Array(ancho*(frames+1))
 for(let f=0;f<=frames;f++)valores.set(previo.subarray(f*n,(f+1)*n),f*ancho)
 for(const g of campos){
  const {pesos,saturaciones}=oscilador08(g.anclas,fps,g)
  const base=nombres.length
  for(let j=0;j<3;j++){
   const eje=V().setComponent(j,1)
   // En el brazo, proyectar el desplazamiento sobre la normal radial de la
   // sección. Así hay compresión y expansión opuestas sin desplazar el hueso.
   const cambios=g.campo.map(([i,w,normal])=>{
    const v=normal?normal.clone().multiplyScalar(normal.dot(eje)):eje.clone()
    return [i,v.multiplyScalar(w*g.radio).toArray()]
   })
   for(const q of m.primitives)q.targets.push({POSITION:io.forma(doc.accessors[q.attributes.POSITION].count,p===q?cambios:[])})
   nombres.push('Inercia08'+g.nombre+'XYZ'[j]);m.weights.push(0)
   for(const nodo of doc.nodes)if(nodo.mesh===0&&nodo.weights)nodo.weights.push(0)
   for(const [f,peso] of pesos.entries())valores[f*ancho+base+j]=peso.getComponent(j)
  }
  const picos=pesos.map(x=>x.length()*1000*g.radio)
  informe.campos.push({zona:g.nombre,hueso:g.hueso,vertices:g.campo.length,hz:g.hz,perdida:g.perdida,ganancia:g.ganancia,
   canalInicial:base,saturaciones,limiteMm:g.radio*1000,picoModalMm:Math.max(...picos),clavePico:picos.indexOf(Math.max(...picos))})
 }
 // Las placas rígidas dejan a veces una influencia nula con índice residual.
 // Usar el índice canónico de glTF. No cambiar ningún peso ni influencia activa.
 informe.indicesSinPeso=0
 for(const q of m.primitives){
  const a=q.attributes,J=leer(a.JOINTS_0,'VEC4',[5121,5123]).slice(),W=leer(a.WEIGHTS_0,'VEC4')
  let cambios=0
  for(let j=0;j<J.length;j++)if(W[j]===0&&J[j]!==0){J[j]=0;cambios++}
  if(cambios)a.JOINTS_0=io.atributo(J,'VEC4',{sustituir:a.JOINTS_0,target:34962})
  informe.indicesSinPeso+=cambios
 }
 doc.animations=[]
 s.output=io.atributo(valores,'SCALAR',{sustituir:s.output})
 doc.animations=[clip]
 return {bytes:io.cerrar(),informe}
}
