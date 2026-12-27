// SPDX-License-Identifier: MIT
import {actuacion,suave,faceControls} from './face-voice.js'
import {factoresTejido} from './face-tissues.js'
export function intencion(cues,segundos){
 const ritmo=cues.mouthCues.filter(o=>o.value!=='X').length/segundos
 const vocales=cues.mouthCues.filter(o=>['C','D','E'].includes(o.value)).reduce((s,c)=>s+c.end-c.start,0)
 return ritmo>6.2||vocales/segundos>.32?'alegre':ritmo<4.2?'atento':'sereno'
}
// Expresiones locales en el espacio de la malla, antes del esqueleto.
// Los labios se refieren al plano de la comisura de cada boca por separado.
export function expresion(io,anatomia,cues,tiempo,animo,campos){
 const m=io.doc.meshes[0],p=m.primitives[0],pos=io.leer(p.attributes.POSITION,'VEC3')
 const formas=['Estirar','Labiodental','Sellado','Sonrisa','Ceja'].map(n=>({nombre:n,cambios:campos?.[n]??[]}))
 const n=pos.length/3
 const factor=factoresTejido(m.extras?.octoluzTissues,n)
 for(const i of m.extras?.octoluzOclusion??[])factor[i]=0
 for(const i of m.extras?.octoluzDientes??[])factor[i]=0
 const inferior=new Set()
 for(const q of m.primitives)if(q.extras?.octoluzOral){
   // Los dos extremos del vestíbulo proceden de una sola arista
   // partida. El orden inicial y final determina su lado en reposo.
   const anclajes=q.extras.anclajes.filter(c=>c[2]===1)
   for(let j=1;j<anclajes.length;j+=2)inferior.add(anclajes[j][1])
 }
 // Las cejas no levantan el panel móvil ni arrastran su línea de cierre.
 for(const o of m.extras?.octoluzOrbits||[])if(o.count)factor.fill(0,o.first,o.first+o.count)
 const campo=(k,i,x,y,z)=>{
   const f=factor[i]
   if(f*(Math.abs(x)+Math.abs(y)+Math.abs(z))>1e-8)formas[k].cambios.push([i,[x*f,y*f,z*f]])
 }
 // El hocico abierto por su surco trae sus propios gestos.
 const labios=campos?[]:anatomia.mouths.filter(o=>o.kind!=='radial')
 for(let i=0;i<n;i++){
   const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2]
   for(const a of labios){
      const w=a.width,u=(x-a.center[0])/w,v=(y-a.center[1]-(a.curve||0)*4*u*u)/w,d=(z-a.center[2])/w
      if(Math.abs(u)>.77||Math.abs(v)>.36||Math.abs(d)>.36)continue
      const t=w*(1-suave(.46,.77,Math.abs(u)))*(1-suave(.13,.36,Math.abs(v)))*(1-suave(.16,.36,Math.abs(d)))
      const extremo=suave(.14,.46,Math.abs(u))
      campo(0,i,t*.106*u,0,-.015*t*extremo)
      const abajo=inferior.has(i)?1:suave(0,.086,-v)
      const morder=abajo*(1-suave(.19,.42,Math.abs(u)))
      campo(1,i,0,.045*t*morder,-.054*t*morder)
      const gap=Math.min(.128,Math.max(0,(a.gap||0)/w))
      campo(2,i,0,-t*Math.sign(v)*Math.min(Math.abs(v)*.77,gap*.46)*(1-extremo),.019*t*(1-extremo))
      campo(3,i,.064*t*u,.062*t*extremo,.009*t*extremo)
      break
   }
   for(const a of anatomia.eyes){
     const u=(x-a.center[0])/a.width,v=(y-a.center[1])/a.height,d=(z-a.center[2])/a.width
     if(Math.abs(u)>.88||v<.55||v>2.3||Math.abs(d)>.42)continue
     const w=suave(.55,1.14,v)*(1-suave(1.33,2.3,v))*(1-suave(.28,.88,Math.abs(u)))*(1-suave(.18,.42,Math.abs(d)))
     campo(4,i,0,w*a.height*.185,w*a.height*.014)
     break
   }
 }
 const activas=formas.filter(o=>o.cambios.length).slice(0,128-m.weights.length)
 const base=m.weights.length
 for(const {nombre,cambios} of activas){
   for(const q of m.primitives){
     let campo=q===p?cambios:[]
     if(q.extras?.octoluzOral){
       const desplazamientos=new Map(cambios)
       for(const [k,id,t] of q.extras.anclajes){
         const v=desplazamientos.get(id)
         if(v)campo.push([k,v.map(x=>x*t)])
       }
     }
     q.targets.push({POSITION:io.forma(io.doc.accessors[q.attributes.POSITION].count,campo)})
   }
   m.weights.push(0);m.extras.targetNames.push(nombre)
 }
 const {valores}=actuacion(cues,tiempo.fps),maximos={}
 return {maximos,aplicar(f,salida,inicio,cierre){
   const k=f*faceControls.length
   const fase=suave(tiempo.inicioVoz-7,tiempo.inicioVoz+5,f)*(1-suave(tiempo.finVoz-3,tiempo.finVoz+10,f))
   const intensidad=animo==='alegre' ? .86 : animo==='atento' ? .09 : .32
   const mordida=Math.min(valores[k+4],1.85*valores[k]*(1-valores[k+1]))
   const v={Estirar:valores[k+3],Labiodental:mordida,Sellado:valores[k+1]*fase,
      Sonrisa:fase*intensidad*(.72+.28*Math.sin(f/12)),Ceja:valores[k+7]*(1-.93*cierre)*(animo==='atento'?1.18:.91)}
   for(const [j,{nombre}] of activas.entries()){
      const a=Math.max(0,Math.min(1,v[nombre]))
      salida[inicio+base+j]=a
      maximos[nombre]=Math.max(a,maximos[nombre]??0)
   }
 }}
}
