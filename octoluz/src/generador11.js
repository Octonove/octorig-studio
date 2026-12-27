// SPDX-License-Identifier: MIT
// Decodificador temporal. Produce 25 poses completas por gesto antes de proyectar los contactos.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Vector3,Euler} from 'three'
const datos=readFileSync(new URL('../data/cuerpo11.json',import.meta.url))
const huella=createHash('sha256').update(datos).digest('hex')
const {art,tipos,centros,sigma,capas,N}=JSON.parse(datos)
const lim=(x,a,b)=>Math.max(a,Math.min(x,b))
const mezclar=(a,b,u)=>a+(b-a)*u
const rad=Math.PI/180
export function controles11(opciones){
 const a=opciones.ajuste
 if(opciones.generativo!==undefined){
  if(a!==undefined)throw Error('Indica generativo o ajuste, nunca ambos')
  const {semilla=11019,aporte=.76}=opciones.generativo
  if(!Number.isSafeInteger(semilla)||semilla<0||semilla>2147483647||!Number.isFinite(aporte)||aporte<=0||aporte>1)throw Error('Controles generativos inválidos')
  return {semilla11:semilla,aporte11:aporte,suela11:.037,filtro11:1.18,liberar:true}
 }
 if((a?.semilla11===undefined)!==(a?.aporte11===undefined))throw Error('Elige semilla11 y aporte11 juntos')
 return a
}
function ruido(semilla){
 let n=semilla
 const u=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)+.5)/4294967296
 return Array.from({length:6},()=>lim(Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u()),-2,2))
}
export function muestra11(tipo,segundos,semilla){
 const k=tipos.indexOf(tipo)
 if(k<0||!Number.isFinite(segundos)||segundos<=0||!Number.isSafeInteger(semilla))throw Error('Condición de movimiento inválida')
 let v=[...ruido(semilla),...tipos.map((_,j)=>Number(j===k)),lim((segundos-.5)*5,-1,1)]
 for(const [j,{w,b}] of capas.entries()){
  v=w.map((fila,i)=>{
   const a=fila.reduce((s,n,l)=>s+n*v[l],b[i])
   return j===0?Math.tanh(a):a
  })
 }
 return centros[k].map((p,t)=>Object.fromEntries(p.map((q,i)=>[art[i],q.map((x,j)=>x+sigma[i][j]*v[3*(t*art.length+i)+j])])))
}
function pose(seq,u,inv){
 const t=lim(u,0,1)*(N-1),a=Math.min(N-2,Math.floor(t))
 return nombre=>{
  const clave=inv?nombre.replace(/Left|Right/,x=>x==='Right'?'Left':'Right'):nombre
  const p=new Vector3(...seq[a][clave]).lerp(new Vector3(...seq[a+1][clave]),t-a)
  if(inv)p.x=-p.x
  return p
 }
}
function torax(m,p,w){
 const cintura=p('LeftUpLeg').sub(p('RightUpLeg')),pecho=p('LeftArm').sub(p('RightArm'))
 const cuello=p('Neck')
 const grado=v=>lim(-Math.atan2(v.z,v.x)/rad,-19,19)
 m.hips[1]=mezclar(m.hips[1],grado(cintura),w*.68)
 m.hips[2]=mezclar(m.hips[2],lim(Math.atan2(cintura.y,cintura.x)/rad,-7,7),w*.54)
 m.torso[1]=mezclar(m.torso[1],grado(pecho)-m.hips[1],w*.68)
 m.torso[0]=mezclar(m.torso[0],lim(Math.atan2(cuello.z,cuello.y)/rad,5,39)-m.hips[0],w*.39)
 m.torso[2]=mezclar(m.torso[2],lim(-Math.atan2(cuello.x,cuello.y)/rad,-9,9),w*.58)
 const giro=new Euler(...m.torso.map((x,i)=>-(x+m.hips[i])*rad),'ZYX')
 for(const [i,lado] of ['Left','Right'].entries()){
  const h=m.hands[i]
  if(h.pesoApoyo>0)continue
  const base=p(lado+'Arm'),codo=p(lado+'ForeArm'),mano=p(lado+'Hand')
  const largo=codo.distanceTo(base)+mano.distanceTo(codo)
  const v=mano.sub(base).applyEuler(giro).multiplyScalar(1/largo)
  v.x=(i?-1:1)*lim((i?-1:1)*v.x,.115,.52)
  v.clampLength(.44,.90)
  h.target=v.toArray().map((x,k)=>mezclar(h.target[k],x,w))
  const polo=codo.sub(base).applyEuler(giro).normalize()
  h.pole=h.pole.map((x,k)=>mezclar(x,polo.getComponent(k),w*.28))
 }
}
export function generar11(planes,loc,plan,soloMedia=false){
 const proponer=soloMedia?tipo=>centros[tipos.indexOf(tipo)].map(f=>Object.fromEntries(art.map((n,k)=>[n,f[k]]))):muestra11
 const {fps,escala,ajuste:{semilla11,aporte11}}=plan
 if(!Number.isFinite(aporte11)||aporte11<=0||aporte11>1)throw Error('Aporte de generación fuera de rango')
 const largo=loc.piernaM/escala,registro=[],alternas=new Map()
 for(const [j,{A,B,lado}] of loc.cambios.entries()){
  const inv=lado==='Right',i=Number(inv),n=B-A
  const seq=proponer('carrera',n/fps,semilla11+7919*j)
  const tob=seq.map(p=>p.LeftFoot[1]+p.Hips[1])
  const altura=tob.map((y,k)=>y-mezclar(tob[0],tob.at(-1),k/(N-1)))
  const hmax=Math.max(...altura),p0=planes[A].feet[i].p,p1=planes[B].feet[i].p
  if(hmax<.08)throw Error('La muestra no recoge el pie')
  registro.push({tipo:'carrera',A,B,lado,altura:hmax*largo})
  for(let f=A+1;f<B;f++){
   const u=(f-A)/n,p=pose(seq,u,inv),m=planes[f],pie=m.feet[i],z=p(lado+'Foot')
   const onda=Math.sin(Math.PI*u)**2
   const dy=z.y+p('Hips').y-mezclar(tob[0],tob.at(-1),u)
   const meta=mezclar(p0[1],p1[1],u)+Math.max(0,dy)*lim(largo,.22/hmax,.37/hmax)
   pie.p[1]=mezclar(pie.p[1],meta,aporte11*(.34+.66*onda))
   // Separación de la puntera a la salida y en la preparación del apoyo.
   const reserva=plan.ajuste.reserva11??0
   pie.p[1]+=reserva*Math.sin(Math.PI*u)**.52
   const delta=z.z-mezclar(seq[0].LeftFoot[2],seq.at(-1).LeftFoot[2],u)
   pie.p[2]=mezclar(pie.p[2],mezclar(p0[2],p1[2],u)+lim(delta*largo,-.38,.38),aporte11*.72*onda)
   const punta=p(lado+'ToeBase').sub(z)
   pie.pitch=mezclar(pie.pitch,lim(Math.atan2(-punta.y,punta.z)/rad-17,-10,79),aporte11*.78*onda)
   const propuestas=alternas.get(f)??[]
   propuestas.push({p,w:onda})
   alternas.set(f,propuestas)
  }
 }
 for(const [f,v] of alternas){
  const suma=v.reduce((s,q)=>s+q.w,0)
  const p=n=>v.reduce((r,q)=>r.addScaledVector(q.p(n),q.w/suma),new Vector3())
  const w=aporte11*lim(suma*1.46,0,1)
  torax(planes[f],p,w)
  planes[f].root[1]+=w*largo*.27*lim(p('Hips').y,-.1,.1)
 }
 // El generador sugiere la anticipación y la amortiguación. En el mortal se
 // reserva la rotación al solucionador de momento y no se cambia el apoyo.
 for(const [i,r] of loc.impactos.entries()){
  const tipo=i===2?'descenso':'salto',t=r.recepcion
  const n=i===0?plan.receta.vuelo.primero:i===2?plan.receta.vuelo.cuarto:9
  const seq=proponer(tipo,n/fps,semilla11+99991+i)
  const A=t-n,B=t+8
  registro.push({tipo,A,B,contacto:t})
  for(let f=A;f<B;f++){
   const a=f<t?4+12*(f-A)/n:16+f-t
   const p=pose(seq,a/24,false)
   const m=planes[f],fase=(f-A)/(B-A),onda=Math.sin(Math.PI*fase)**2
   if(m.hands.some(h=>h.pesoApoyo>0))continue
   const w=aporte11*onda
   if(i===0)torax(m,p,w*.32)
   if(f>=t){
    const c=p('Hips').y-seq[16].Hips[1]
    m.root[1]+=lim(c,-.20,.04)*largo*w*.31
    m.torso[0]+=lim(p('Neck').z-seq[16].Neck[2],-.2,.2)*w*16
   }
  }
 }
 return {modelo:soloMedia?null:huella,semilla:semilla11,aporte:aporte11,ventanas:registro,clavesDeCarrera:alternas.size}
}
