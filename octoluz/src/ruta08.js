// SPDX-License-Identifier: MIT
// En cuatro rectas se regula el tiempo de zancada. Nunca se acelera el reloj de vuelo de una acrobacia.
const clamp=x=>Math.min(1,Math.max(0,x))
const r=(f,a,b)=>{const u=clamp((f-a)/(b-a));return u*u*(3-2*u)}
const mezclar=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
export function elegir(plan,estilo,opciones={}){
 const [a,b,c,d]=plan.ruta,s=plan.escala
 const caracter={potencia:[9,8,8,8],precision:[8,8,7.5,7.5],impulso:[7,7,7,7]}[estilo]
 if(!caracter)throw Error('Estilo desconocido')
 const puntuar=(candidatos,pedido)=>{
  const lista=candidatos.map(([id,rasgo,altura,riesgo,permitido=true])=>({
   id,permitido,coste:(rasgo===estilo?0:.44)+Math.abs(altura)+riesgo}))
  const aptos=lista.filter(v=>v.permitido&&(!pedido||pedido==='auto'||pedido===v.id)).sort((a,b)=>a.coste-b.coste)
  if(!aptos.length)throw Error('La maniobra solicitada no es compatible con el obstáculo')
  return {id:aptos[0].id,candidatos:lista}
 }
 const h=a.h/s,desnivel=c.h/s,libre=(d.min[2]-c.max[2])/s
 const valla=puntuar([
  ['batida','potencia',h-.32,.06],
  ['agrupado','precision',h-.50,.02],
  ['tijera','impulso',h-.37,.03,h<.49&&a.fondo<.46]
 ],opciones.valla)
 const descenso=puntuar([
  ['fondo','potencia',desnivel-.88,.03],
  ['pirueta','precision',desnivel-1.10,.07,libre>4.5&&c.ancho>2.3],
  ['mortal','impulso',desnivel-1.16,.06,desnivel>=.85&&libre>4.2]
 ],opciones.descenso)
 const ritmo=opciones.ritmo??'auto'
 const periodos=ritmo==='auto'?caracter:({pesado:[9,8,8,8],regular:[8,8,8,8],agil:[7,7,7,7]}[ritmo])
 if(!periodos)throw Error('Cadencia no prevista')
 // Solo se cambia la duración del tramo central de estos apoyos. Los dos
 // bordes quedan intactos, incluidos el despegue y la recepción del otro pie.
 const tramos=[[-2,6],[52,60],[107,115],[216,224]].flatMap((par,j)=>par.map((a,i)=>({
  inicio:Math.max(a,0),fin:a+5,delta:Math.round((i+1)*periodos[j])-Math.round(i*periodos[j])-8
 }))).filter(p=>p.delta)
 const control=[[0,0]]
 let delta=0
 for(const {inicio,fin,delta:d} of tramos){
  if(inicio>control.at(-1)[0])control.push([inicio,inicio+delta])
  delta+=d;control.push([fin,fin+delta])
 }
 control.push([273,273+delta],[282,282],[348,348])
 const receta={valla,descenso,periodos,ritmo,control}
 const reloj=tiempo(receta)
 return {...plan,estilo,receta,emocion:opciones.emocion??({potencia:'desafio',precision:'ironia',impulso:'cansancio'}[estilo]),
  eventos:[33,88,140,176,247,258,292].map(f=>Math.round(reloj(f))),
  recepciones:[44,99,150,189,258].map(f=>reloj(f)),
  maniobras:[valla.id,'doble apoyo','trepa',descenso.id,'lateral','réplica']}
}
export function tiempo({control},inverso=false){
 const i=+inverso,j=1-i
 return t=>{
  const k=control.findIndex(a=>a[i]>=t)
  if(k<=0)return t
  const p=control[k-1],q=control[k]
  return p[j]+(q[j]-p[j])*(t-p[i])/(q[i]-p[i])
 }
}
export function marcarRitmo(planes,apoyos,contactos,plan){
 const leer=tiempo(plan.receta,true),fijar=tiempo(plan.receta)
 const antiguos=planes.slice()
 for(let f=0;f<planes.length;f++){
  const t=leer(f),a=antiguos[Math.floor(t)],b=antiguos[Math.ceil(t)],q=t%1
  if(!q){planes[f]=a;continue}
  const m={...a}
  for(const k of ['root','torso','hips','look'])m[k]=mezclar(a[k],b[k],q)
  m.feet=a.feet.map((p,i)=>({...p,p:mezclar(p.p,b.feet[i].p,q),pitch:p.pitch+q*(b.feet[i].pitch-p.pitch)}))
  m.hands=a.hands.map((p,i)=>{
   const h={...p}
   for(const k of ['target','pole'])h[k]=mezclar(p[k],b.hands[i][k],q)
   for(const k of ['lift','forward','curl','palma','muneca'])h[k]=p[k]+q*(b.hands[i][k]-p[k])
   return h
  })
  planes[f]=m
 }
 for(const v of [...apoyos,...contactos]){
  v.inicio=Math.round(fijar(v.inicio));v.fin=Math.round(fijar(v.fin))
 }
 for(const [f,m] of planes.entries())m.enAire=!apoyos.some(v=>f>=v.inicio&&f<v.fin)
}
export function elegirPostura(planes,plan){
 const {valla,descenso}=plan.receta
 for(let f=25;f<44;f++){
  const m=planes[f],k=r(f,25,31)*(1-r(f,36,43))
  for(let i=0;i<2;i++){
   const p=m.feet[i].p,s=i?-1:1
   if(valla.id==='agrupado'){p[2]+=k*(i?.37:-.085);p[1]+=.047*k}
   if(valla.id==='tijera'){p[2]+=s*k*.115;p[1]-=k*(i?.015:.048)}
   if(valla.id==='batida'){p[0]+=.061*s*k;p[1]+=.06*k}
  }
 }
 if(descenso.id==='mortal')return
 for(let f=158;f<192;f++){
  const m=planes[f],aire=r(f,164,172)*(1-r(f,180,189)),salida=r(f,158,166)*(1-r(f,181,191))
  const saltar=descenso.id==='fondo'
  m.torso[0]+=salida*((saltar?13:7)-m.torso[0])
  m.look[0]+=salida*(9-m.look[0])
  m.hips[0]*=1-.75*salida
  for(let i=0;i<2;i++){
   const p=m.feet[i].p,s=i?-1:1
   p[1]-=aire*(saltar?.28:.34)
   p[2]+=aire*s*(saltar?.24:.08)
   const h=m.hands[i]
   h.target=mezclar(h.target,saltar?[s*.77,.08,-.14]:[s*.10,-.18,.44],salida)
  }
 }
}
