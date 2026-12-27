// SPDX-License-Identifier: MIT
// Preparación conservadora de un escaneo en apoyo asimétrico.
// No leer anotaciones, nombres de piezas, texturas ni datos del ensayo.
import {islas} from './body-islands.js'
import {interpolarBandas} from './body-bandas.js'

const suave=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t))
function tramo(p,indices,k,h){
 let min=Infinity,max=-Infinity
 for(const i of indices){
   const q=p[i+k]/h
   min=Math.min(min,q);max=Math.max(max,q)
 }
 return {min,max,ancho:max-min,centro:(min+max)*.5}
}
function pies(p,h){
 const miembros=[[],[]]
 for(let i=0;i<p.length;i+=3)if(p[i+1]<.37*h)miembros[+(p[i]<0)].push(i)
 const perfil=[]
 for(const parte of miembros){
   const y=tramo(p,parte,1,h).min
   if(y<-.00001||y>.068)return
   const base=parte.filter(i=>p[i+1]/h<y+.052)
   const pierna=parte.filter(i=>p[i+1]/h>y+.11&&p[i+1]/h<y+.23)
   const x=tramo(p,base,0,h),z=tramo(p,base,2,h),caña=tramo(p,pierna,0,h)
   if(base.length<18||pierna.length<12||x.ancho<.022||x.ancho>.126||z.ancho<.073||z.ancho>.231||
     Math.abs(x.centro)<.022||Math.abs(x.centro)>.186||caña.ancho<.017||caña.ancho>.139)return
   perfil.push({parte,y,z,caña})
 }
 const [a,b]=perfil
 if(Math.abs(a.z.ancho-b.z.ancho)>.067||a.caña.min-b.caña.max<.004)return
 return perfil
}

// En una pose vertical estrecha exigir dos pies, dos cañas y cabeza
// diferenciada antes de prescindir de la envergadura típica de una pose A.
export function verticalEstrecha(p,h){
 if(!pies(p,h))return false
 const cabeza=[],pecho=[]
 for(let i=0;i<p.length;i+=3){
   const y=p[i+1]/h
   if(y>.9)cabeza.push(i)
   if(y>.69&&y<.82)pecho.push(i)
 }
 const a=tramo(p,cabeza,0,h),b=tramo(p,pecho,0,h)
 return cabeza.length>28&&pecho.length>28&&a.ancho>.054&&a.ancho<.162&&b.ancho>.172&&b.ancho>1.38*a.ancho&&Math.abs(a.centro-b.centro)<.061
}

export function asentarPaso(p,h,n,modelo){
 const t=pies(p,h)
 if(!t)return
 const [a,b]=t,delta=a.z.centro-b.z.centro
 if(Math.abs(delta)<.049&&Math.max(a.y,b.y)<.004)return
 if(Math.abs(delta)>.282)return
 const {raw,tri}=modelo
 // Una unión entre las piernas por debajo de la rodilla o una planta
 // cruzada deja indeterminada la pertenencia. Evitar deformar esa malla.
 let limite=.37
 const indice=i=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)*3
 for(let j=0;j<tri.count;j+=3){
   const i=indice(j),u=indice(j+1),v=indice(j+2)
   if((p[i]<0)===(p[u]<0)&&(p[i]<0)===(p[v]<0))continue
   limite=Math.min(limite,Math.min(p[i+1],p[u+1],p[v+1])/h)
 }
 if(limite<.26)return
 const centro=(a.z.centro+b.z.centro)*.5
 const ajustes=[]
 for(const [k,{parte,y,z}] of t.entries()){
   const inicio=y+.078,dy=-y,dz=Math.abs(delta)>=.049?centro-z.centro:0
   if(!dy&&!dz)continue
   const anchura=limite-inicio
   if(Math.abs(dz)>.58*anchura)return
   ajustes.push({lado:k?'Right':'Left',parte,inicio,anchura,dy,dz})
 }
 const resumen=[]
 for(const {lado,parte,inicio,anchura,dy,dz} of ajustes){
   let vertices=0
   for(const i of parte){
     const u=(p[i+1]/h-inicio)/anchura
     if(u>=1)continue
     const f=1-suave(u),d=u>0?-6*u*(1-u)/anchura:0
     p[i+1]+=dy*f*h
     p[i+2]+=dz*f*h
     if(n&&d){
       // Transpuesta inversa del jacobiano de la deformación local.
       const ny=(n[i+1]-dz*d*n[i+2])/(1+dy*d)
       const l=Math.hypot(n[i],ny,n[i+2])||1
       n[i]/=l;n[i+1]=ny/l;n[i+2]/=l
     }
     vertices++
   }
   resumen.push({lado,vertices,vertical:h*dy,profundidad:h*dz})
 }
 return {limite,ajustes:resumen}
}

// Trabajar sólo con manos que permanecen topológicamente distinguibles
// en una banda por debajo de la axila. Una manga soldada al torso no
// aporta evidencia suficiente para separar estas dos superficies.
export function brazosVerticales(p,h,{raw,tri},fit,{indices,weights}){
 if(fit.bandas&&!fit.manos?.length)return interpolarBandas(p,h,{raw,tri},fit,{indices,weights})
 if(fit.pose!=='vertical'||fit.anatomica||p.length>900000)return []
 const caras=[]
 for(let i=0;i<tri.count;i+=3){
   const t=[0,1,2].map(j=>raw.readUIntLE(tri.start+(i+j)*tri.stride,tri.size??4))
   if(t.every(k=>p[3*k+1]/h>.29&&p[3*k+1]/h<.668))caras.push(...t)
 }
 if(!caras.length)return []
 const piezas=islas(p,caras,h).filter(q=>q.ids.length>=22&&q.tam[0]<.106&&q.tam[1]>.11&&q.tam[2]<.177)
 const nombres=fit.joints.map(j=>j.name)
 const resumen=[]
 for(const [lado,s] of [['Left',1],['Right',-1]]){
   const ids=['Arm','ForeArm','Hand'].map(v=>nombres.indexOf(lado+v))
   if(ids.some(i=>i<0))continue
   const [,codo,mano]=ids.map(i=>fit.joints[i].position.map(v=>v/h))
   if(codo[1]-mano[1]<.07)continue
   const validas=piezas.filter(a=>Math.min(a.min[0]*s,a.max[0]*s)>.056&&
     Math.abs(a.centro[0]-mano[0])<.048&&Math.abs(a.centro[2]-mano[2])<.065&&
     a.min[1]>.305&&a.min[1]<mano[1]-.027&&a.max[1]>mano[1]+.057)
   if(validas.length!==1)continue
   let cambiados=0
   for(const i of validas[0].ids){
     const y=p[3*i+1]/h,t=1-suave((y-.585)/.077)
     if(t<=0)continue
     const huesos=new Map(),add=(k,v)=>huesos.set(k,(huesos.get(k)||0)+v)
     let mover=0
     for(let j=4*i;j<4*i+4;j++){
       const k=indices[j],peso=weights[j]
       if(!peso)continue
       const resto=/Arm|Hand|Shoulder/.test(nombres[k])?0:peso*t
       add(k,peso-resto);mover+=resto
     }
     if(mover<=.001)continue
     const m=1-suave((y-mano[1]+.024)/.048),c=suave((y-codo[1]+.034)/.068)
     add(ids[0],mover*(1-m)*c);add(ids[1],mover*(1-m)*(1-c));add(ids[2],mover*m)
     const top=[...huesos].sort((a,b)=>b[1]-a[1]).slice(0,4)
     const total=top.reduce((a,b)=>a+b[1],0)
     for(let k=0;k<4;k++){
       indices[i*4+k]=top[k]?.[0]??0
       weights[i*4+k]=(top[k]?.[1]??0)/total
     }
     cambiados++
   }
   if(cambiados)resumen.push({lado,cambiados})
 }
 return resumen
}
