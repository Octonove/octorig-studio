// SPDX-License-Identifier: MIT
// Incidencias de aristas del cuerpo antes de las formas faciales. Los pesos
// se vuelven a aplicar en intervalos de cuatro fotogramas y se comparan con la malla en reposo.
import {comprobarPaso} from './ajuste-031.js'
import {abrirGLB} from './face-glb.js'
import {riesgoCorporal} from './supervision.js'
import {Matrix4,Quaternion,Vector3} from 'three'
export function elastico(bytes,r){
    const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0],clip=doc.animations[0]
    const pos=leer(p.attributes.POSITION,'VEC3'),tri=leer(p.indices,'SCALAR',[5121,5123,5125])
    const raiz=leer(clip.samplers[clip.channels.find(c=>c.target.path==='translation').sampler].output,'VEC3')
    const cuadros=Array.from({length:Math.ceil(r.tiempo.frames/4)},(_,i)=>i*4)
    const imagen=[[],[]]
    const peso=leer(p.attributes.WEIGHTS_0,'VEC4'),hueso=leer(p.attributes.JOINTS_0,'VEC4',[5121,5123])
    const piel=doc.skins[0],inversas=leer(piel.inverseBindMatrices,'MAT4')
    const nodos=piel.joints.map((i,k)=>({...doc.nodes[i],id:i,mat:new Matrix4(),inversa:new Matrix4().fromArray(inversas,k*16),final:new Matrix4()}))
    for(const n of nodos){
      n.padre=nodos.find(k=>k.children?.includes(n.id))
      const c=clip.channels.find(c=>c.target.node===n.id&&c.target.path==='rotation')
      n.pista=leer(clip.samplers[c.sampler].output,'VEC4')
    }
    let edges=0,outliers=0,maximo=0,pico=null
    const v=new Vector3(),q=new Vector3(),escala=new Vector3(1,1,1)
    const pose=new Float32Array(pos.length)
    for(const [index,f] of cuadros.entries()){
      for(const n of nodos){
        const rot=new Quaternion().fromArray(n.pista,f*4).normalize()
        n.mat.compose(n.padre?v.fromArray(n.translation):v.fromArray(raiz,3*f),rot,escala)
        if(n.padre)n.mat.premultiply(n.padre.mat)
        n.final.multiplyMatrices(n.mat,n.inversa)
      }
      for(let i=0;i<pos.length/3;i++){
        v.set(0,0,0)
        for(let k=i*4;k<i*4+4;k++)if(peso[k])v.addScaledVector(q.fromArray(pos,3*i).applyMatrix4(nodos[hueso[k]].final),peso[k])
        v.toArray(pose,3*i)
      }
      // Dos siluetas ortográficas. Proyección sin mirar la trayectoria ni los marcadores.
      for(let lado=0;lado<2;lado++){
        const a=new Uint8Array(384*112),escala=88/r.rig.height
        for(let i=0;i<pose.length;i+=3){
          const x=Math.round(pose[i+lado*2]*escala)+(lado?98:192),y=100-Math.round(pose[i+1]*escala)
          if(x<1||x>=383||y<1||y>=111)continue
          for(const d of [-384,0,384])a.fill(1,y*384+x-1+d,y*384+x+2+d)
        }
        imagen[lado].push(a)
      }
      for(let k=0;k<tri.length;k++){
        const a=3*tri[k],b=3*tri[k%3===2?k-2:k+1]
        const len=v.fromArray(pos,a).distanceTo(q.fromArray(pos,b))
        if(len<.0001)continue
        const ratio=v.fromArray(pose,a).distanceTo(q.fromArray(pose,b))/len
        if(ratio>maximo){maximo=ratio;pico={f,a:v.fromArray(pos,a).toArray(),b:q.fromArray(pos,b).toArray()}}
        if(ratio>2)outliers++
        edges++
      }

    }
    const riesgo=outliers/edges>.001||maximo>8
    const vistas=imagen.map(v=>silhueta(v,384))
    return {cuadros,edges,outliers,maximo,pico,riesgo,vistas}
}
export function silhueta(serie,w){
 let anterior=null,salto=0,area=0,centro=0,min=Infinity,max=0,cambios=0
 for(const a of serie){
   let suma=0,n=0,delta=0
   for(let i=0;i<a.length;i++){
     if(a[i]){suma+=i%w;n++}
     if(anterior&&a[i]!==anterior[i])delta++
   }
   if(!n)return {alerta:true,vacia:true}
   if(anterior){
     const u=delta/(n+area)
     salto=Math.max(salto,u);cambios+=u
   }
   anterior=a;area=n;centro=suma/n;min=Math.min(min,centro);max=Math.max(max,centro)
 }
 const recorrido=max-min,media=cambios/Math.max(1,serie.length-1)
 return {recorrido,salto,media,alerta:salto>.62||media<.002}
}
export function juzgar(mov,r){
 const modelo=elastico(mov.bytes,r),riesgos=riesgoCorporal(r.rig,mov.report),causas=[...riesgos.causas]
 const {outliers,edges,maximo,vistas,riesgo}=modelo
 if(riesgo)causas.push('Distensión de piel')
 if(vistas.some(v=>v.alerta))causas.push('Discontinuidad o bloqueo de silueta')
 if(mov.report.maxAngulo>=22)causas.push('Rotación excesiva')
 if(mov.report.interaccion?.disponible===false)causas.push('Agarre no disponible')
 const coste=riesgos.coste+causas.length*10+Math.min(5,maximo*.16)+Math.min(4,1000*outliers/edges)+
   vistas.reduce((s,v)=>s+(v.salto??1),0)+mov.report.maxAngulo*.025
 return {...modelo,causas,coste}
}
export async function elegirMovimiento(animar,bytes,op,rig){
 const preparar=async (intensidad,cambio={})=>{
   const mov=await animar(bytes,{...op,...cambio,intensidad})
   const lectura=juzgar(mov,{tiempo:op,rig})
   return {mov,lectura:{...lectura,intensidad}}
 }
 const a=await preparar(op.intensidad),intentos=[a.lectura]
 let seleccion=0,mov=a.mov
 if(a.lectura.causas.length&&op.intensidad>.61){
   const b=await preparar(Math.max(.6,op.intensidad*.74))
   intentos.push(b.lectura)
   if(b.lectura.coste<a.lectura.coste-.01&&b.lectura.causas.every(c=>a.lectura.causas.includes(c))){
     mov=b.mov;seleccion=1
   }
 }
 // Si el ciclo ampliado consume el margen de la articulación, volver a resolver
 // la cadena sin la reserva de rescate y conservar la misma actuación.
 if(rig.pose==='Q'&&op.rescate&&comprobarPaso(a.mov.report,mov.report).length){
   const trote=op.accion==='correr'
   const c=await preparar(trote?Math.max(.6,op.intensidad*.965):op.intensidad,{ritmo:trote,rescate:false})
   const veto=comprobarPaso(a.mov.report,c.mov.report)
   const nuevos=c.lectura.causas.filter(k=>!a.lectura.causas.includes(k))
   intentos.push({...c.lectura,metodo:'paso sin ampliación de rescate',veto:[...veto,...nuevos]})
   if(!veto.length&&!nuevos.length){mov=c.mov;seleccion=intentos.length-1}
 }
 mov.report.inspeccion={intentos,seleccion}
 return mov
}
