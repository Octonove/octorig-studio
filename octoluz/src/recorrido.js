// SPDX-License-Identifier: MIT
import {Matrix4,Vector3,Quaternion} from 'three'
import {abrirGLB} from './face-glb.js'
const exigir=(v,s)=>{if(!v)throw Error('Pista · '+s)}
// Une triángulos por aristas en el sistema de la escena, incluso con costuras UV.
// Se exigen tapas rectangulares con hasta 10 grados de balanceo lateral.
export function explorar(bytes,{circuito=false}={}){
 const {doc,leer}=abrirGLB(bytes),vistos=new Set(),grupos=[],bordes=new Map()
 let triangulos=0
 const clave=p=>p.toArray().map(x=>Math.round(x*1e5)).join(',')
 function raiz(i){while(grupos[i].padre!==i)i=grupos[i].padre;return i}
 function visitar(id,M){
  exigir(!vistos.has(id)&&vistos.size<2048,'Jerarquía inválida')
  vistos.add(id)
  const n=doc.nodes[id]
  exigir(n&&n.skin===undefined&&!doc.animations?.length,'Se necesita un entorno estático')
  const mat=M.clone().multiply(n.matrix?new Matrix4().fromArray(n.matrix):
   new Matrix4().compose(new Vector3(...(n.translation||[0,0,0])),new Quaternion(...(n.rotation||[0,0,0,1])),new Vector3(...(n.scale||[1,1,1]))))
  if(n.mesh!==undefined)for(const p of doc.meshes[n.mesh].primitives){
   exigir((p.mode??4)===4,'Se requieren triángulos')
   const pos=leer(p.attributes.POSITION,'VEC3'),ix=p.indices==null?null:leer(p.indices,'SCALAR',[5121,5123,5125]),len=ix?.length??pos.length/3
   triangulos+=len/3;exigir(Number.isInteger(triangulos)&&triangulos<=800000,'Exceso o falta de triángulos')
   for(let j=0;j<len;j+=3){
    const t=[0,1,2].map(k=>new Vector3().fromArray(pos,3*(ix?ix[j+k]:j+k)).applyMatrix4(mat))
    const [a,b,c]=t
    exigir(t.every(q=>Number.isFinite(q.x+q.y+q.z)),'Índice fuera de rango')
    const normal=b.clone().sub(a).cross(c.clone().sub(a))
    if(normal.y<=2e-8||Math.abs(normal.z)>normal.y*.0001)continue
    const giro=Math.atan2(-normal.x,normal.y)
    if(Math.abs(giro)>Math.PI/18+.00001)continue
    const area=normal.y*.5
    const g=grupos.length
    grupos.push({padre:g,t,area,giro})
    const v=t.map(clave)
    for(let k=0;k<3;k++){
     const e=[v[k],v[(k+1)%3]].sort().join(';')+':'+Math.round(giro*1e4)
     if(bordes.has(e))grupos[raiz(g)].padre=raiz(bordes.get(e))
     else bordes.set(e,g)
    }
   }
  }
  for(const hijo of n.children||[])visitar(hijo,mat)
 }
 for(const i of doc.scenes[doc.scene??0].nodes)visitar(i,new Matrix4())
 const planos={}
 for(const [i,{t,area}] of grupos.entries()){
  const p=planos[raiz(i)]??={min:[Infinity,0,Infinity],max:[-Infinity,t[0].y,-Infinity],area:0}
  for(const v of t)for(const k of [0,2]){
   p.min[k]=Math.min(p.min[k],v.getComponent(k));p.max[k]=Math.max(p.max[k],v.getComponent(k))
  }
  p.area+=area
 }
 if(circuito){
  const candidatos=Object.values(planos).filter(({min:a,max:b,area})=>b[1]>.12&&b[0]-a[0]>.75&&b[2]-a[2]>.14&&area/((b[0]-a[0])*(b[2]-a[2]))>.96)
  return {triangulos,superficies:Object.keys(planos).length,candidatos}
 }
 const tapas=Object.values(planos).filter(({min:a,max:b,area})=>a[0]<-.46&&b[0]>.46&&b[1]>.22&&b[1]<4&&b[2]-a[2]>.055&&Math.abs((b[2]+a[2])/2)<.9&&Math.abs(area/((b[0]-a[0])*(b[2]-a[2]))-1)<.001)
 for(const p of tapas){
  const tri=grupos[Object.keys(planos).find(k=>planos[k]===p)]
  const {giro,t}=tri
  if(Math.abs(giro)<.00001)continue
  const xc=(p.min[0]+p.max[0])/2,w=(p.max[0]-p.min[0])/Math.cos(giro)
  p.max[1]=t[0].y+(xc-t[0].x)*Math.tan(giro)
  p.min[0]=xc-w/2;p.max[0]=xc+w/2;p.giro=giro;p.area/=Math.cos(giro)
 }
 const libres=tapas.filter(p=>!tapas.some(q=>q.max[1]>p.max[1]&&q.min[2]<p.max[2]&&q.max[2]>p.min[2]))
 return {triangulos,superficies:Object.keys(planos).length,candidatos:libres}
}
export function recorrido(bytes,orden,recorridoX=0){
 const s=orden.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 exigir(!/\b(no|sin|nunca|left|izquierda|ambas|backflip|feet|pies|cabeza|never|without|don't|two|dos|voltereta|flip|gira|backwards)\b/.test(s),'Acción incompatible con el salto a una mano derecha')
 const requisitos=[/\b(corre|correr|run|sprint)\b/,/\b(saltar?|salva|supera|vault|jump)\b/,/\b(mano|hand|palm)\b/,/\b(aterriza|cae|land)\b/,/\b(habla|di|dice|speak|say|talk)\b/]
 let ultimo=-1
 for(const re of requisitos){const i=s.search(re);exigir(i>ultimo,'Especifica carrera, salto, mano, aterrizaje y habla en orden');ultimo=i}
 const {candidatos}=explorar(bytes)
 exigir(candidatos.length===1,'Se necesita una única tapa inequívoca frente al corredor')
 const muro=candidatos[0],frames=138
 const eje=(muro.min[0]+muro.max[0])/2
 exigir(Math.abs(eje)<=.65,'Barrera demasiado apartada de la calle de carrera')
 exigir(Number.isFinite(recorridoX)&&Math.abs(recorridoX)<=.22,'Desplazamiento excesivo')
 if(recorridoX)muro.desplazamientos=Array.from({length:frames+1},(_,f)=>{
  const t=Math.max(0,Math.min(1,(f-25)/24))
  return [recorridoX*(t*t*(3-2*t)-.5),0,0]
 })
 return {orden,apoyo:{efector:'RightHand',uso:'apoyo',fase:'carga',inicio:36,finExclusivo:40,referencia:'tapa local',libertadTangencial:false},acciones:['carrera','salto lateral','palma derecha','recepción','réplica'],fps:24,frames,habla:68,fin:126,muro}
}
