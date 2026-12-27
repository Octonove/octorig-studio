// SPDX-License-Identifier: MIT
import {Vector3} from 'three'
import {cortar} from './cortes-anatomicos.js'
const V=(...a)=>new Vector3(...a)
const elegir=(a,fn)=>a.reduce((x,y)=>x&&fn(x)<=fn(y)?x:y,null)
const limitar=(v,a,b)=>Math.max(a,Math.min(v,b))
// Cortes locales para una palma girada respecto al plano de la escena.
// El índice de cada punto se conserva, también a ambos lados de una costura.
export function palmaOrientada(p,h,modelo,fit,lado,s,horizontal){
  const hueso=n=>V(...fit.joints.find(j=>j.name===lado+n).position).divideScalar(h)
  const muneca=hueso('Hand')
  const eje=muneca.clone().sub(hueso('ForeArm')).normalize()
  const direccion=horizontal?V(s,0,0):V(0,-1,0)
  const q=V(),zona=[]
  for(let i=0;i<p.length;i+=3){
    q.fromArray(p,i).divideScalar(h).sub(muneca)
    const t=q.dot(direccion)
    if(t<.012||t>.155||Math.abs(q.z)>.078||Math.abs(horizontal?q.y:q.x)>.052)continue
    if(!horizontal&&s*(q.x+muneca.x)<muneca.x*s-.029)continue
    zona.push({v:q.clone(),t})
  }
  if(zona.length<28)return
  const tope=zona.reduce((t,a)=>Math.max(t,a.t),0)
  const extremos=zona.filter(a=>a.t>=tope-.018)
  if(extremos.length<4||tope<.065)return
  const punta=extremos.reduce((v,a)=>v.add(a.v),V()).normalize()
  const u=punta.lerp(eje,.25).normalize()
  const v=(horizontal?V(0,1,0):V(s,0,0))
  v.addScaledVector(u,-u.dot(v)).normalize()
  const z=V().crossVectors(u,v).multiplyScalar(s).normalize()
  // En la zona distal, el eje principal de la sección aproxima el ancho
  // metacarpiano. Se contrasta el signo con la rama del pulgar.
  const banda=zona.filter(a=>a.t>tope*.62&&a.t<tope*.87)
  if(banda.length<12)return
  const centro=banda.reduce((p,a)=>p.add(a.v),V()).divideScalar(banda.length)
  let A=0,B=0,C=0
  for(const a of banda){
    const d=q.copy(a.v).sub(centro)
    A+=d.dot(z)**2;B+=d.dot(z)*d.dot(v);C+=d.dot(v)**2
  }
  const theta=.5*Math.atan2(2*B,A-C)
  z.multiplyScalar(Math.cos(theta)).addScaledVector(v,Math.sin(theta)).normalize()
  v.crossVectors(z,u).multiplyScalar(s).normalize()
  const orientada=new Float32Array(p.length)
  for(let i=0;i<p.length;i+=3){
    q.fromArray(p,i).divideScalar(h).sub(muneca)
    orientada[i]=q.dot(v);orientada[i+1]=q.dot(u);orientada[i+2]=q.dot(z)
  }
  const filas=cortar(orientada,1,modelo,{desde:-.0295,hasta:.148,paso:.0025}).map(f=>({
    u:f.nivel,partes:f.contornos.filter(a=>Math.abs(a.x)<.058&&Math.abs(a.z)<.073&&a.ancho<.082&&a.fondo<.088)
  })).filter(f=>f.partes.length&&f.partes.length<=10)
  const fin=filas.at(-1)?.u
  if(!(fin>.06&&fin<.144))return
  const cuello=elegir(filas.filter(f=>Math.abs(f.u)<.027&&f.partes.length===1&&f.partes[0].fondo>.021),
    f=>f.partes[0].ancho+.62*f.partes[0].fondo+36*(f.u-(fin-.101))**2)
  if(!cuello)return
  const ancho=fin-cuello.u
  const bifurcaciones=[]
  for(const {u:y,partes} of filas){
    if(y<cuello.u+.28*ancho||y>cuello.u+.752*ancho)continue
    for(const a of partes)for(const b of partes){
      if(a.fondo<.029||a.fondo>.078||b.ancho>.027||b.fondo>.026)continue
      const dv=b.x-a.x,dz=b.z-a.z
      if(dv*dz>=0||Math.abs(dv)<.007||Math.abs(dz)<.008)continue
      bifurcaciones.push({palma:a,pulgar:b,signo:Math.sign(dz)})
    }
  }
  if(bifurcaciones.length<3)return
  const ref=elegir(bifurcaciones,a=>Math.abs(a.palma.y-cuello.u-.54*ancho))
  const {palma,signo}=ref
  const pulgares=bifurcaciones.filter(a=>a.signo===signo).map(a=>a.pulgar)
  const [base,medio,extremo]=[pulgares[0],pulgares[Math.floor(pulgares.length*.52)],pulgares.at(-1)]
  if(extremo.y-base.y<.006)return
  const convertir=(a,b,c)=>{
    const punto=muneca.clone().addScaledVector(u,a).addScaledVector(v,b).addScaledVector(z,c)
    return horizontal?[s*punto.x,punto.y,punto.z]:[-punto.y,s*punto.x,punto.z]
  }
  const punto=a=>convertir(a.y,a.x,a.z)
  const m=punto(cuello.partes[0])
  const raiz=punto(base).map((w,k)=>m[k]+.55*(w-m[k]))
  const dedos=[[raiz,punto(base),punto(medio),punto(extremo)]]
  const distal=filas.filter(f=>f.u>palma.y+.007)
  const cuenta=Math.max(0,...distal.filter(f=>f.u>fin-.28*ancho).map(f=>f.partes.length))
  if(!cuenta||cuenta>5)return
  const paso=palma.fondo/4
  for(let i=0;i<4;i++){
    const c=palma.z+signo*(1.5-i)*paso
    const puntos=[convertir(palma.y,palma.x,c)]
    const sector=distal.flatMap(f=>f.partes.filter(a=>a.z1>c-.003&&a.z0<c+.003&&Math.abs(a.x-palma.x)<.035))
    if(!sector.length)return
    const largo=sector.at(-1).y-palma.y
    if(largo<.014)return
    for(const t of [.43,.76,.98]){
      const y=palma.y+largo*t
      const l=elegir(sector,a=>Math.abs(a.y-y)+.11*Math.abs(a.z-c))
      const margen=Math.min(l.fondo*.41,.004)
      puntos.push(convertir(y,l.x,limitar(c,l.z0+margen,l.z1-margen)))
    }
    dedos.push(puntos)
  }
  if(dedos.some(d=>d.some((a,i)=>a[0]<(i?d[i-1]:m)[0]+.0007)))return
  return {muneca:m,horizontal,dedos,cuenta,pulgar:pulgares.length,orientada:true,
    solidarios:cuenta<4,angulo:theta*180/Math.PI}
}
