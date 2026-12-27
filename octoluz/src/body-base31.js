// SPDX-License-Identifier: MIT
// Segmentar antes de clasificar por signo. La puntera de una bota girada puede
// estar al otro lado de la línea media aunque no haya contacto entre las patas.
import {reconstruirPaso} from './postura32.js'
import {islas} from './body-islands.js'
import {medirVolumen} from './volumen-corporal.js'
const recortar=x=>Math.min(1,Math.max(0,x))
function banda(ids,p,h,lim){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 let n=0
 for(const i of ids)if(p[i*3+1]/h<lim){
   ++n
   for(let j=0;j<3;j++){
     const x=p[3*i+j]/h
     min[j]=Math.min(min[j],x);max[j]=Math.max(max[j],x)
   }
 }
 return {min,max,n,x:(min[0]+max[0])/2,z:(min[2]+max[2])/2,ancho:max[0]-min[0],largo:max[2]-min[2]}
}
function normal(n,k,x,y,z){
 if(!n)return
 const l=Math.hypot(x,y,z)||1
 n[k]=x/l;n[k+1]=y/l;n[k+2]=z/l
}
export function separarPaso(p,h,n,{raw,tri}){
 if(tri.count>1800000||p.length>900000)return
 let bajo=false
 for(let k=0;k<p.length;k+=3)if(Math.abs(p[k])<.016*h&&p[k+1]<.14*h){bajo=true;break}

 const t=[],at=i=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)
 for(let i=0;i<tri.count;i+=3){
   const a=at(i),b=at(i+1),c=at(i+2)
   if(Math.max(p[3*a+1],p[3*b+1],p[3*c+1])<.36*h)t.push(a,b,c)
 }
 const corregido=reconstruirPaso(p,h,n,t)
 if(corregido)return corregido
 if(!bajo)return
 const partes=islas(p,t,h).filter(q=>q.ids.length>=80&&q.min[1]<.035&&q.max[1]>.285)
 if(partes.length!==2)return
 partes.sort((a,b)=>a.centro[0]-b.centro[0])
 const botas=partes.map(m=>banda(m.ids,p,h,m.min[1]+.057))
 if(botas.some((m,i)=>m.n<28||m.ancho<.035||m.ancho>.135||m.largo<.096||m.largo>.223||
       m.x*(i?1:-1)<.022||Math.abs(m.x)>.145))return
 const desfase=botas[0].z-botas[1].z
 if(Math.abs(desfase)<.055||Math.abs(desfase)>.234||Math.max(botas[0].max[0],-botas[1].min[0])>.035)return
 const apoyo=botas.map((m,i)=>Math.max(0,.026+(i?-m.min[0]:m.max[0])))
 if(!apoyo.some(x=>x>.01)||Math.max(...apoyo)>.058)return
 const ajustes=[]
 for(const [i,pierna] of partes.entries()){
   const signo=i?1:-1,dx=apoyo[i]*signo,dy=-pierna.min[1],dz=desfase*.5*signo
   let vertices=0
   for(const v of pierna.ids){
     const k=3*v,u=recortar((p[k+1]/h-.081)/.248)
     if(u>=1)continue
     const f=(1-u)**2*(1+2*u),d=-6*u*(1-u)/.248
     p[k]+=h*dx*f;p[k+1]+=h*dy*f;p[k+2]+=h*dz*f
     if(n&&d)normal(n,k,n[k],(n[k+1]-d*(dx*n[k]+dz*n[k+2]))/(1+dy*d),n[k+2])
     vertices++
   }
   ajustes.push({lado:i?'Left':'Right',vertices,vertical:h*dy,lateral:h*dx,profundidad:h*dz})
 }
 return {metodo:'dos componentes de la pierna',limite:.329,ajustes}
}
// En escaneos de baja resolución, la suela conserva unos pocos puntos casi
// coplanares pero levantados en la puntera. Estimar una recta de soporte
// con puntos de talón y antepié. Una sola fila no determina un plano.
export function inclinarPies(p,h,n){
 const pares=[[],[]]
 for(let k=0;k<p.length;k+=3)if(p[k+1]<.146*h)pares[+(p[k]<0)].push(k)
 const resultado=[]
 for(const [lado,ids] of pares.entries()){
   const bajos=[...new Map(ids.filter(k=>p[k+1]<.048*h).map(k=>[p[k]+','+p[k+2],k])).values()]
   if(bajos.length<15||bajos.length>220)continue
   const y=k=>p[k+1]/h,z=k=>p[k+2]/h
   const z0=Math.min(...bajos.map(z)),z1=Math.max(...bajos.map(z)),l=z1-z0
   const talon=bajos.filter(k=>z(k)<z0+.31*l),punta=bajos.filter(k=>z(k)>z0+.63*l)
   const cerca=bajos.filter(k=>y(k)<.0036)
   if(!cerca.length||cerca.length>8||l<.095||l>.20||talon.length<3||punta.length<3)continue
   const min=a=>a.reduce((i,j)=>y(i)<y(j)?i:j)
   const a=min(talon),b=min(punta),m=(y(b)-y(a))/(z(b)-z(a))
   if(Math.abs(m)<.096||Math.abs(m)>.31||Math.min(y(a),y(b))>.002)continue
   const t=Math.min(...bajos.map(k=>y(k)-m*(z(k)-z0)))
   const suelo=k=>m*(z(k)-z0)+t
   // Evitar repliegues y el contacto ficticio de una pieza no identificada.
   if(ids.some(k=>{
     const u=recortar((y(k)-.045)/.101),off=suelo(k)
     return y(k)-off*(1-u)**2*(1+2*u)<-1e-8||1+off*6*u*(1-u)/.101<.2
   }))continue
   const contacto=bajos.filter(k=>y(k)-suelo(k)<.005)
   const ancho=g=>(Math.max(...g.map(k=>p[k]))-Math.min(...g.map(k=>p[k])))/h
   if(contacto.length<7||ancho(contacto)>.104||ancho(contacto.filter(k=>talon.includes(k)))<.02||
      ancho(contacto.filter(k=>punta.includes(k)))<.02)continue
   let maximo=0
   for(const k of ids){
     const u=recortar((y(k)-.045)/.101),f=(1-u)**2*(1+2*u),d=-6*u*(1-u)/.101
     const off=suelo(k),w=y(k)-off*f
     // Apoyar el residuo de escaneado, transformando también las normales.
     // Empalme con derivada continua en 0,5 y 2,0 % de altura.
     const e=recortar((w-.005)/.015),r=.17+.83*e*e*(3-2*e)
     const dy=r+w*.83*6*e*(1-e)/.015
     maximo=Math.max(maximo,Math.abs(y(k)-w*r)*h)
     p[k+1]=Math.max(0,w*r*h)
     if(n)normal(n,k,n[k],n[k+1]/((1-off*d)*dy),n[k+2]+n[k+1]*m*f/(1-off*d))
   }
   resultado.push({lado:lado?'Right':'Left',pendiente:m,muestras:contacto.length,maximo})
 }
 // Al inclinarse ambas plantas del mismo modo, el escáner puede haber
 // tomado el cuerpo completo en retroversión. Recuperar la base de pie
 // bajo el centro del tronco dejando cabeza, cadera y manos en su sitio.
 if(resultado.length===2&&Math.abs(resultado[0].pendiente-resultado[1].pendiente)<.06){
   const base=[],tronco=[]
   for(let k=0;k<p.length;k+=3){
     if(p[k+1]/h<.001)base.push(k/3)
     if(p[k+1]/h>.48&&p[k+1]/h<.63&&Math.abs(p[k])<.07*h)tronco.push(k/3)
   }
   const suela=banda(base,p,h,1),cuerpo=banda(tronco,p,h,1)
   const dz=cuerpo.z-suela.z
   if(cuerpo.n>=45&&cuerpo.largo>.08&&cuerpo.largo<.32&&Math.abs(dz)>.060&&Math.abs(dz)<.19&&dz*resultado[0].pendiente<0){
     const correccion=Math.max(-.136,Math.min(.136,dz))
     for(let k=0;k<p.length;k+=3){
       const u=recortar((p[k+1]/h-.061)/.345)
       if(u>=1)continue
       const f=(1-u)**2*(1+2*u),d=-6*u*(1-u)/.345
       p[k+2]+=h*correccion*f
       if(n&&d)normal(n,k,n[k],n[k+1]-correccion*d*n[k+2],n[k+2])
     }
     for(const a of resultado)a.profundidad=h*correccion
   }
 }
 return resultado
}

// Las mangas largas pueden desviar al exterior una sola cabeza de fémur.
// Buscar su eje en las secciones del muslo antes de unirse a la pelvis.
export function alinearCaderas(p,h,model,fit){
 const ajustes=[]
 for(const [lado,s] of [['Left',1],['Right',-1]]){
   const c=fit.joints.find(q=>q.name===lado+'UpLeg')
   const r=fit.joints.find(q=>q.name===lado+'Leg')
   if(!c||!r||s*c.position[0]<.093*h||s*(c.position[0]-r.position[0])<.04*h)continue
   const ids=[]
   for(let k=0;k<p.length;k+=3)if(p[k]*s>0&&p[k+1]>.318*h&&p[k+1]<.357*h)ids.push(k/3)
   const a=banda(ids,p,h,1)
   if(a.n<22||a.ancho>.126||a.ancho<.035||a.largo>.167||a.largo<.043)continue
   const position=[a.x*h,c.position[1],a.z*h]
   // Las franjas pueden atravesar ambos muslos en poses cruzadas.
   // No llevar una articulación al centro si colapsa el ancho pélvico.
   const otra=fit.joints.find(q=>q.name===(s>0?'Right':'Left')+'UpLeg')
   if(otra&&s*(position[0]-otra.position[0])<.09*h)continue
   if(medirVolumen(p,h,model,{joints:[{...c,position}]}).dentro!==1)continue
   ajustes.push({lado,anterior:c.position,position})
   c.position=position
 }
 return ajustes
}
