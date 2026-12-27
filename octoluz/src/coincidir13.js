// SPDX-License-Identifier: MIT
// Motion Matching sobre pasos enteros. Las ventanas alternan izquierda y derecha.
// Para comparar extremos se refleja la entrada del siguiente paso en el marco anterior.
import {readFileSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
const archivo=readFileSync(new URL('../data/banco13.json',import.meta.url))
const banco=JSON.parse(archivo)
export function validarExterno13(d){
 const partes=Object.keys(banco.clips[0].poses[0])
 if(d?.version!==13||!Array.isArray(d.clips)||d.clips.length<1||d.clips.length>128)throw Error('Banco externo inválido')
 const ids=new Set()
 for(const c of d.clips){
  const {fuente,tipo,lado,inicio,fin,duracion,velocidad,id,poses}=c
  if(typeof fuente!=='string'||!/^fmc_[a-f0-9]{64}$/.test(fuente)||d.fuentes?.[fuente]!==fuente.slice(4)||tipo!=='carrera'||
   !['Left','Right'].includes(lado)||![inicio,fin].every(Number.isSafeInteger)||inicio<0||fin<=inicio||
   id!==[fuente,inicio,fin,lado].join('-')||ids.has(id)||![duracion,velocidad].every(Number.isFinite)||
   duracion<=.2||duracion>=.5||velocidad<=1.55||velocidad>=6.9)throw Error('Identidad o reloj externo inválido')
  ids.add(id)
  if(!Array.isArray(poses)||poses.length!==25||poses.some(p=>!p||Object.keys(p).length!==partes.length||partes.some(n=>
    !Array.isArray(p[n])||p[n].length!==3||p[n].some(v=>!Number.isFinite(v)||Math.abs(v)>4))))throw Error('Coordenadas externas inválidas')
 }
 return d.clips.map(({fuente,tipo,lado,inicio,fin,duracion,velocidad,id,poses})=>({fuente,tipo,lado,inicio,fin,duracion,velocidad,id,poses}))
}
const hash=createHash('sha256').update(archivo)
const externa=process.env.OCTORIG_BANCO13
if(externa){
 const info=statSync(externa)
 if(!info.isFile()||info.size>12*1024*1024)throw Error('Se esperaba un banco local de hasta 12 MiB')
 const bytes=readFileSync(externa)
 banco.clips.push(...validarExterno13(JSON.parse(bytes)))
 hash.update(bytes)
}
export const firma13=hash.digest('hex')
const articulaciones=['LeftFoot','RightFoot','LeftLeg','RightLeg','LeftHand','RightHand','Neck']
const otro=n=>n.replace(/Left|Right/,x=>x==='Left'?'Right':'Left')
const cuadrado=x=>x*x
const media=a=>a.reduce((s,x)=>s+x,0)/a.length
const rms2=(a,b)=>media(a.map((x,j)=>cuadrado(x-b[j])))
function vector(p,inv){
 return articulaciones.flatMap(n=>inv?[-p[otro(n)][0],...p[otro(n)].slice(1)]:p[n])
}
function rasgos(c){
 const v=c.poses.map(p=>vector(p,false))
 const ini=vector(c.poses[0],true),sig=vector(c.poses[2],true)
 return {c,v,ini,fin:v[24],salida:v[24].map((x,i)=>(x-v[22][i])*12/c.duracion),entrada:sig.map((x,i)=>(x-ini[i])*12/c.duracion)}
}
const grupos=new Map()
for(const clip of banco.clips){
 if(!grupos.has(clip.tipo))grupos.set(clip.tipo,[])
 grupos.get(clip.tipo).push(rasgos(clip))
}
function union(a,b){
 const continua=a.c.fuente===b.c.fuente&&a.c.fin===b.c.inicio&&a.c.lado!==b.c.lado
 return rms2(a.fin,b.ini)*32+.048*rms2(a.salida,b.entrada)+(continua?0:.18)+(a===b?.35:0)
}
const enlaces=new Map()
function coste(q,c){
 const correr=c.c.tipo==='carrera'
 const avance=c.c.velocidad
 const trayectoria=media(q.futuro.map(([t,z])=>cuadrado((avance*t-z)/(.12+.26*t))))
 const tiempo=cuadrado((q.dt-c.c.duracion)/(correr?.075:.21))
 const pose=media([0,5,11,16,20,24].map(k=>rms2(q.v[k],c.v[k])))
 const velocidad=media([2,10,19,24].map(k=>rms2(c.v[k].map((x,j)=>(x-c.v[k-2][j])/c.c.duracion),q.v[k].map((x,j)=>(x-q.v[k-2][j])/q.dt))))
 return (correr?.36:.06)*trayectoria+.36*tiempo+34*pose+.8*velocidad
}
export function buscar13(tipo,consultas){
 const grupo=grupos.get(tipo)
 if(!grupo||!consultas.length||consultas.length>128)throw Error('Secuencia no admitida')
 if(consultas.length>1&&!enlaces.has(tipo))enlaces.set(tipo,grupo.map(b=>grupo.map(a=>union(a,b))))
 let previa=[]
 const filas=consultas.map(q=>{
  if(!(q.dt>0&&Number.isFinite(q.dt))||!q.futuro?.length||q.poses?.length!==25)throw Error('Consulta temporal incompleta')
  const entrada={...q,v:q.poses.map(p=>vector(p,false))}
  const fila=grupo.map((c,j)=>{
   const local=coste(entrada,c)
   if(!Number.isFinite(local))throw Error('Trayectoria no finita')
   let previo=-1,acum=0,transicion=0
   for(const [k,item] of previa.entries()){
    const u=enlaces.get(tipo)[j][k],v=item.total+u
    if(previo<0||v<acum){previo=k;acum=v;transicion=u}
   }
   return {previo,total:local+acum,local,transicion}
  })
  previa=fila
  return fila
 })
 let k=previa.reduce((i,x,j)=>x.total<previa[i].total?j:i,0)
 const salida=[]
 for(let i=filas.length-1;i>=0;i--){
  const {previo,local,transicion}=filas[i][k],{poses,...clip}=grupo[k].c
  salida.unshift({poses,registro:{...clip,local,transicion,objetivo:consultas[i].futuro,segundos:consultas[i].dt}})
  k=previo
 }
 return salida
}
export function consulta13(planes,plan,A,B,poses){
 const dt=(B-A)/plan.fps
 const futuro=[.33,.67,1].map(u=>{
  const f=Math.round(A+(B-A)*u)
  return [(f-A)/plan.fps,(planes[f].root[2]-planes[A].root[2])*plan.escala]
 })
 return {dt,futuro,poses}
}
export function combinar13(a,b,u){
 if(!(u>=0&&u<=1))throw Error('Peso de captura incorrecto')
 return a.map((p,f)=>Object.fromEntries(Object.entries(p).map(([k,v])=>[k,v.map((x,i)=>x+(b[f][k][i]-x)*u)])))
}
