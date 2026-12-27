// SPDX-License-Identifier: MIT
// Volumen de contacto bajo un iris fotografiado. La capa exterior conserva
// su textura. El sólido interno puede triangularse sin pintar un segundo iris.
import {Triangle,Vector3} from 'three'
import {muestra} from './eye-skin.js'

function evidencia(datos,mapa,rayo,{z,w}){
 const plano=[]
 for(let j=-4;j<=4;j++)for(let i=-8;i<=8;i++){
   const u=i*.045,v=j*.053,t=rayo(u,v)
   if(!t||Math.abs(t.d-z)>.21*w)return
   const c=muestra(t,datos,mapa)?.rgb
   if(!c)return
   const l=.23*c[0]+.68*c[1]+.09*c[2]
   plano.push({i,j,l})
 }
 const percentil=(a,p)=>a.sort((x,y)=>x-y)[Math.floor(p*(a.length-1))]
 // Tolerancia al reflejo lateral y al error subpíxel del detector.
 const opciones=[]
 for(const k of [-2,-1,0,1,2]){
   const luces=f=>plano.filter(v=>f(v.i-k)).map(v=>v.l)
   const nucleo=percentil(luces(i=>Math.abs(i)<=2),.36)
   const contraste=percentil(luces(i=>Math.abs(i)>=4),.75)-nucleo
   const flancos=[-1,1].map(s=>percentil(luces(i=>s*i>=4),.77)-nucleo)
   opciones.push({contraste,flancos,desvio:k*.045})
 }
 return opciones.sort((a,b)=>Math.min(...b.flancos)-Math.min(...a.flancos))[0]
}

// Buscar el radio libre en el interior con distancia euclídea al triángulo,
// incluidas las aristas y crestas que caen entre dos meridianos del párpado.
export function cavidad(datos,tri,n,mapa,rayo,o){
 if(!o.continua||!o.adaptada||o.recorte||o.separado||o.semantic!=='iris'||o.inclinacion||o.fijo)return
 const {x,y,z,w,h}=o
 if(!(h>.20*w&&h<.82*w&&w>0))return
 const prueba=evidencia(datos,mapa,rayo,o)
 if(!prueba||prueba.contraste<.05||Math.min(...prueba.flancos)<(prueba.contraste>.12?.015:.025))return
 const norte=rayo(0,.15),sur=rayo(0,-.15),izq=rayo(-.18,0),der=rayo(.18,0)
 const normal=new Vector3((izq.d-der.d)/(.36*w),(sur.d-norte.d)/(.3*h),1).normalize()
 if(normal.z<.65)return
 const frente=new Vector3(x,y,rayo(0,0).d)
 const p=datos.POSITION.a,formas=[],v=new Vector3()
 for(let k=0;k<tri.length;k+=3){
   const a=tri[k],b=tri[k+1],c=tri[k+2]
   if(a>=n||b>=n||c>=n)continue
   if([x,y,z].some((d,i)=>Math.min(p[3*a+i],p[3*b+i],p[3*c+i])>d+1.4*w||Math.max(p[3*a+i],p[3*b+i],p[3*c+i])<d-1.4*w))continue
   const t=new Triangle()
   t.a.fromArray(p,3*a);t.b.fromArray(p,3*b);t.c.fromArray(p,3*c)
   if(t.getArea()>1e-14)formas.push(t)
   if(formas.length>18000)return
 }
 if(!formas.length)return
 for(const d of [.39,.44,.49,.54]){
   const centro=frente.clone().addScaledVector(normal,-w*d)
   let distancia=Infinity
   for(const t of formas)distancia=Math.min(distancia,t.closestPointToPoint(centro,v).distanceTo(centro))
   const radio=Math.min(w*.42,distancia-.008*w)
   if(radio<.315*w||d*w-radio>.123*w)continue
   return {metodo:'contacto-esferico/1',centro:centro.toArray(),radio,normal:normal.toArray(),
     margen:distancia-radio,triangulos:formas.length,prueba,volumen:4*Math.PI*radio**3/3}
 }
}

// Auditoría independiente con los triángulos del GLB exportado, en
// coordenadas orbitales normalizadas. Se incluyen poses intermedias.
export function verificarCuenca(c,o,m,poses){
 const centro=new Vector3(...c.centro).sub(new Vector3(...o.center)).divideScalar(o.width)
 const radio=c.radio/o.width,t=new Triangle(),q=new Vector3()
 if(!Number.isFinite(radio)||radio<=0||!Number.isFinite(centro.length()))return null
 let minimo=Infinity
 for(const {p} of poses)for(const caras of [m.piel,m.resto])for(let i=0;i<caras.length;i+=3){
   t.a.fromArray(p,caras[i]*3);t.b.fromArray(p,caras[i+1]*3);t.c.fromArray(p,caras[i+2]*3)
   if(t.getArea()<1e-14)continue
   minimo=Math.min(minimo,t.closestPointToPoint(centro,q).distanceTo(centro)-radio)
 }
 if(!Number.isFinite(minimo))return null
 return {poses:poses.length,radioMM:c.radio*1000,margenMM:minimo*o.width*1000}
}

export function triangularCuenca({centro,radio}){
 if(!Array.isArray(centro)||centro.length!==3||!centro.every(Number.isFinite)||!Number.isFinite(radio)||radio<=0)throw Error('Cuenca no válida')
 const vertices=[],caras=[],N=32
 function polo(signo){vertices.push(centro[0],centro[1]+signo*radio,centro[2])}
 polo(1)
 for(let j=1;j<16;j++)for(let i=0;i<N;i++){
   const f=Math.PI*j/16,t=2*Math.PI*i/N
   vertices.push(centro[0]+radio*Math.sin(f)*Math.cos(t),centro[1]+radio*Math.cos(f),centro[2]+radio*Math.sin(f)*Math.sin(t))
   const a=1+(j-1)*N+i,b=1+(j-1)*N+(i+1)%N
   if(j===1)caras.push(0,b,a)
   else caras.push(a-N,b-N,a,b-N,b,a)
   if(j===15)caras.push(a,b,N*15+1)
 }
 polo(-1)
 return {vertices,caras}
}
