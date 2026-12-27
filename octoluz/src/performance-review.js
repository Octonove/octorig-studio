// SPDX-License-Identifier: MIT
// Pruebas visuales a pose corporal fija. Se reconstruyen las primitivas desde
// la salida, incluidas las formas dispersas y la nueva cavidad. El observador
// recibe solamente tres planos RGB. No recibe el GLB ni las anclas del rig.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {abrirGLB,verificar} from './face-glb.js'
import {texture,project,preview} from './face-view.js'
import {residuoLuminoso} from './eye-residuo.js'
const tam=512
export function pruebasRGB(bytes,height,animal,frames,angulo=0,elevacion=0,aislar=false){
 const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0]
 const clip=doc.animations[0],sam=clip.samplers[clip.channels.find(c=>c.target.path==='weights').sampler]
 const w=leer(sam.output,'SCALAR'),n=m.weights.length
 const inicio=bytes.byteOffset+28+bytes.readUInt32LE(12)
 let origenZ=0
 const planos=frames.map(()=>null)
 function vista(ref,tipo,count){
   const b=doc.bufferViews[ref.bufferView],offset=(ref.byteOffset??0)+(b.byteOffset??0)
   verificar(offset+4*count<=bytes.length+bytes.byteOffset-inicio,'Datos de gesto truncados')
   return new tipo(bytes.buffer,inicio+offset,count)
 }
 for(const p of m.primitives){
   const a=p.attributes,pos=leer(a.POSITION,'VEC3'),uv=a.TEXCOORD_0==null?null:leer(a.TEXCOORD_0,'VEC2')
   const map=uv&&texture(bytes,doc,p)
   const tri=leer(p.indices,'SCALAR',[5121,5123,5125]),tipo=doc.accessors[a.COLOR_0]?.type
   const color=tipo?leer(a.COLOR_0,tipo):null
   for(const [k,f] of frames.entries()){
     const xyz=pos.slice()
     for(const [j,t] of p.targets.entries()){
       const canal=m.extras?.targetNames?.[j]??''
       // Controles independientes en las vistas de diagnóstico. El fotograma
       // original permanece incluido en la ficha frontal y en la película.
       if(aislar&&!/^CierreMandibula/.test(canal)&&(k===0||!(k===1?/^(Parpadeo|ArcoOcular)/:/^(Apertura|Redondeo|ArcoMandibula|CierreMandibula|Lengua|Estirar|Labiodental|Sellado)/).test(canal)))continue
       const v=w[f*n+j],s=doc.accessors[t.POSITION]?.sparse
       if(!s||!v)continue
       verificar(s.indices.componentType===5125,'Índices no admitidos en revisión')
       const ids=vista(s.indices,Uint32Array,s.count),d=vista(s.values,Float32Array,3*s.count)
       for(let i=0;i<ids.length;i++)for(let u=0;u<3;u++)xyz[3*ids[i]+u]+=d[3*i+u]*v
     }
     if(angulo||elevacion){
       const c=Math.cos(angulo),s=Math.sin(angulo),ce=Math.cos(elevacion),se=Math.sin(elevacion)
       let zmax=-Infinity
       for(let j=2;j<xyz.length;j+=3)if(xyz[j-1]>height*.45)zmax=Math.max(zmax,xyz[j])
       if(p===m.primitives[0]&&k===0)origenZ=zmax-height*.146
       for(let j=0;j<xyz.length;j+=3){
         const x=xyz[j],y=xyz[j+1]-height*.76,z=xyz[j+2]-origenZ
         const d=x*s+z*c
         xyz[j]=x*c-z*s
         xyz[j+1]=y*ce-d*se+height*.76
         xyz[j+2]=d*ce+y*se+origenZ
       }
     }
     const plano=project({pos:xyz,uv,map,tri,color,stride:tipo==='VEC4'?4:3},
       {cx:0,top:height*1.03,span:height*(animal?.75:.294),rows:tam,cols:tam})
     const rgb=preview(plano)
     if(!planos[k])planos[k]={rgb,z:plano.z}
     else for(let i=0;i<plano.z.length;i++)if(plano.z[i]>planos[k].z[i]){
       planos[k].z[i]=plano.z[i]
       for(let c=0;c<3;c++)planos[k].rgb[3*i+c]=rgb[3*i+c]
     }
   }
 }
 return planos.map(p=>p.rgb)
}
export function revisar(bytes,height,animal,cara){
 const frames=[0,cara.frameCierre||50,cara.frameBoca||60]
 const planos=pruebasRGB(bytes,height,animal,frames,0,0,!animal)
 const multi=animal?[planos,...[-.32,0,.32].map(a=>pruebasRGB(bytes,height,true,frames,a,-.27,true))]:[planos]
 const proceso=spawnSync(process.env.OCTOLUZ_PYTHON||'python',['-B',fileURLToPath(new URL('../extras/observador.py',import.meta.url))],
   {input:Buffer.concat(multi.flat()),windowsHide:true,timeout:20000,maxBuffer:16384})
 verificar(proceso.status===0,'Revisor de imagen no disponible')
 const v=JSON.parse(proceso.stdout)
 if(animal){
   const [base,cerrada]=multi[v.vista??0]
   const par=v.destellos=residuoLuminoso(base,cerrada)
   // Con corona de iris contrastada, los máximos fuera de ambas órbitas
   // siguen en la traza, pero no describen pigmento del ojo.
   const anillo=v.metodo==='Iris lateral y trufa'||v.metodo==='Pupila, corona y hocico'||v.metodo==='Órbitas compactas y perfil nasal'
   const oculares=anillo&&par?par.filter(p=>v.centros.slice(0,2).some(([x,y])=>
     (v.metodo==='Órbitas compactas y perfil nasal'?
       Math.hypot(p.x-x,1.4*(p.y-y))<.15*v.distancia:
       Math.hypot(p.x-x,p.y-y)<.26*v.distancia))):par
   if(anillo&&par)v.destellosFueraDeOrbita=par.length-oculares.length
   if(oculares?.length){
     const resto=Math.max(...oculares.map(x=>x.quedan/x.muestras))
     v.penalizacion+=resto
     if(resto>.15)v.alertas.push('Persistencia de pigmento brillante durante el cierre')
   }
 }
 const cruces=cara.orbitalAudit.issues.length,exposicion=cara.orbitalAudit.issues.some(x=>/visible|expuesta/.test(x))
 const ausentes=Math.max(0,cara.anatomy.eyes.length-cara.mirada.length)+Math.max(0,cara.anatomy.eyes.length-cara.canales.filter(x=>x.startsWith('Parpadeo')).length)
 return {...v,frames,cruces,exposicion,ausentes,ajuste:cara.ajusteFacial,
   coste:20*cruces+12*ausentes+4*v.alertas.length+v.penalizacion}
}
export function alternativa(v){
 if(!v.cruces&&!v.ausentes&&!v.alertas.length)return null
 const ojo=v.ojos?.some(o=>!o.cierre)
 return {apertura:v.boca?.visible?1:1.26,radioOcular:v.ausentes ? .91 : v.exposicion ? 1.10 : v.cruces ? .91 : ojo ? 1.13 : 1,margenOcular:v.cruces?.018:0}
}
