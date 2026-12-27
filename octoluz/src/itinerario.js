// SPDX-License-Identifier: MIT
import {explorar} from './recorrido.js'
import {huella} from './personaje.js'
const exigir=(x,m)=>{if(!x)throw Error('Circuito · '+m)}
const centro=(p,k)=>(p.min[k]+p.max[k])*.5
export const reloj={fps:24,frames:348,habla:278,fin:336,corte:274}
export function cartografiar(b){
 const {triangulos,superficies,candidatos}=explorar(b,{circuito:true})
 const niveles=[]
 for(const c of candidatos){
  const x=centro(c,0),z=centro(c,2),ancho=c.max[0]-c.min[0],fondo=c.max[2]-c.min[2]
  if(c.max[1]<.2||Math.abs(x)>5.6||z< -1.6||z>24.5||ancho<1.6||ancho>6||fondo>3.6)continue
  niveles.push({...c,x,z,ancho,fondo,h:c.max[1]})
 }
 // Eliminar tapas interiores, nunca inferir la acción del orden de nodos o del material.
 const objetos=niveles.filter(p=>!niveles.some(q=>q.h>p.h&&q.min[0]<=p.x&&q.max[0]>=p.x&&q.min[2]<=p.z&&q.max[2]>=p.z))
 objetos.sort((a,b)=>a.z-b.z||a.x-b.x)
 return {huella:huella(b),triangulos,superficies,objetos}
}
import {ordenCircuito09} from './direccion09.js'
export function planificarCircuito(bytes,orden,escala=1){
 exigir(ordenCircuito09(orden),'Se requiere una orden afirmativa de completar el circuito')
 exigir(escala>=.72&&escala<=1.28,'Escala de bípedo no calibrada')
 const mapa=cartografiar(bytes),grupos=[]
 for(const [id,p] of mapa.objetos.entries()){
  if(!grupos.length||Math.abs(grupos.at(-1)[0].z-p.z)>.7)grupos.push([])
  const accion=p.h>Math.min(1.34*escala,1.30)?'bloqueado':p.fondo>1.45?'trepa':p.h<.54*escala?'salto':p.h<.88*escala?'doble':'lateral'
  grupos.at(-1).push({...p,id,accion})
 }
 exigir(grupos.length===4,'Se necesitan cuatro franjas de obstáculos')
 let rutas=[{coste:0,pasos:[],x:0,z:-4.6}]
 const candidatos=[],descartes=[]
 for(const [i,grupo] of grupos.entries()){
  const nuevas=[]
  for(const p of grupo){
   if(p.accion==='bloqueado'||p.ancho<2.1||p.fondo>2.65||p.accion!=='trepa'&&p.fondo>.52){
    descartes.push({id:p.id,motivo:'dimensión o alcance'});continue
   }
   for(const a of rutas){
    const dx=Math.abs(p.x-a.x),dz=p.z-a.z
    if(dz<3.7||dx>dz*.50||dz>10.9||i===0&&Math.abs(p.z)>1.1){descartes.push({id:p.id,motivo:'transición de carrera'});continue}
    const coste=a.coste+Math.hypot(dx,dz)+.21*dx*dx+.15*p.h
    nuevas.push({coste,pasos:[...a.pasos,p],x:p.x,z:p.z})
   }
  }
  exigir(nuevas.length,'No hay paso alcanzable en la franja '+(i+1))
  rutas=nuevas.sort((a,b)=>a.coste-b.coste).slice(0,64)
  candidatos.push(rutas.length)
 }
 // Un atajo incompatible no puede ocultar un itinerario ejecutable.
 rutas=rutas.filter(({pasos})=>pasos.map(t=>t.accion).join(',')==='salto,doble,trepa,lateral')
 exigir(rutas.length,'No hay coreografía verificada para esta combinación de superficies')
 rutas=rutas.filter(({pasos:[a,b,c,d]})=>Math.abs(b.z-a.z-5.8)<.65&&Math.abs(c.min[2]-b.z-5.6)<.59&&Math.abs(d.z-c.max[2]-8)<.72)
 exigir(rutas.length,'Separación incompatible con la cadencia del circuito')
 const ruta=rutas[0].pasos
 return {...reloj,orden,mapa,ruta,escala,candidatos,descartes,coste:rutas[0].coste,maniobras:['salto libre','salto con dos manos','subida a plataforma','voltereta frontal','salto lateral','réplica']}
}
