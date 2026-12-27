// SPDX-License-Identifier: MIT
import {Quaternion,Vector3} from 'three'
const grados=180/Math.PI

// Vector angular local, eligiendo siempre el arco corto.
function log(a,b){
 const q=b.clone().multiply(a.clone().invert()).normalize()
 const w=new Vector3(q.x,q.y,q.z),n=w.length()
 if(n<1e-10)return w.set(0,0,0)
 return w.multiplyScalar((q.w<0?-2:2)*Math.atan2(n,Math.abs(q.w))/n)
}
function paso(v){
 const n=v.length()
 return n<1e-10?new Quaternion():new Quaternion().setFromAxisAngle(v.clone().normalize(),n)
}

// Descenso simétrico de la energía discreta de aceleración articular. Un
// límite dentro de cada barrido evita los picos del recorte a posteriori.
function filtrar(q,libres,lambda,limite){
 const rot=q.map(p=>p.clone()),orden=[libres,libres.slice().reverse()]
 for(let i=0;i<18;i++)for(const lista of orden)for(const f of lista){
  const u=rot[f],d=log(u,q[f]).multiplyScalar(lambda)
  for(const s of [-1,1])d.addScaledVector(log(u,rot[f+s]),4).sub(log(u,rot[f+2*s]))
  u.premultiply(paso(d.divideScalar(6+lambda))).normalize()
  const ang=q[f].angleTo(u)
  if(ang>limite[f])u.slerp(q[f],1-limite[f]/ang).normalize()
 }
 return rot
}
export function liberar12(giros,cambios,conservador=false,filtro=1,op={}){
 if(!Number.isFinite(filtro)||filtro<=0)throw Error('Filtro de pierna inválido')
 const resultado=[]
 for(const lado of ['Left','Right']){
  const tramos=cambios.filter(p=>p.lado===lado)
  if(!tramos.length)continue
  const apoyo=f=>op.apoyos?.some(p=>p.lado===lado&&p.inicio<=f&&f<p.fin)
  for(const sufijo of ['UpLeg','Leg','Foot']){
   const {nombre,values}=giros.find(g=>g.nombre===lado+sufijo)
   const q=Array.from({length:values.length/4},(_,j)=>new Quaternion().fromArray(values,4*j).normalize())
   const libres=[]
   for(const {A,B} of tramos){
    if(!Number.isInteger(A)||!Number.isInteger(B)||A<0||A>=B||B>=q.length)throw Error('Tramo de pierna inválido')
    for(let f=A+1;f<B;f++)if(f>=2&&f<q.length-2&&!apoyo(f))libres.push(f)
   }
   const k=Math.max(.35,Math.min(1.6,filtro*(conservador?.60:1)))
   const limite=q.map(()=>k*(sufijo==='Foot'?10:8)/grados)
   // En recobros de más de un cuarto de vuelta, la cima no puede perder
   // más del 8 % de la excursión respecto de la salida de apoyo.
   for(const {A,B} of tramos)for(let f=A+1;f<B;f++){
    const recorrido=q[A].angleTo(q[f])
    if(recorrido>Math.PI/2)limite[f]=Math.min(limite[f],.08*recorrido)
   }
   if(op.plan?.ajuste?.match13){
    // Extender el filtro al final de la carrera hasta el gesto de trepa.
    for(const p of op.apoyos.filter(p=>p.lado===lado&&!p.altura)){
     const otra=op.apoyos.some(v=>v.lado!==lado&&Math.abs(v.inicio-p.inicio)<11)
     if(!otra||p.fin>op.plan.recepciones[2]-14)continue
     for(let f=p.fin;f<p.fin+5;f++){
      if(f>=2&&f<q.length-2&&!apoyo(f)&&!libres.includes(f)){
       libres.push(f);limite[f]=5/grados
      }
     }
    }
    libres.sort((a,b)=>a-b)
   }
   const suave=filtrar(q,libres,(op.plan?.ajuste?.match13 ? .34 : .17)/(k*k),limite)
   let maximo=0
   for(const f of libres){
    maximo=Math.max(maximo,q[f].angleTo(suave[f])*grados)
    suave[f].toArray(values,4*f)
   }
   resultado.push({nombre,claves:libres.length,maximo})
  }
 }
 return resultado
}
