// SPDX-License-Identifier: MIT
import {prepararPielParkour,medirApoyo,anillo,comprobarPiel} from './auditar-parkour.js'
export function controlCircuito(bytes,plan,r,subdivisiones=2){
 if(![2,4,8].includes(subdivisiones))throw Error('Muestreo de piel no admitido')
 const {frames,fps,ruta,mapa}=plan
 const m=prepararPielParkour(bytes,frames,fps),cajas=mapa.objetos.map(o=>({penetracionMm:0,piernasMm:0,torsoOtrosMm:0,muestrasConCruce:0}))
 const manos=r.contactos.map(v=>medirApoyo(v,m.grupos[v.lado==='Left'?1:2],true))
 const pies=r.apoyos.map(v=>medirApoyo(v,m.grupos[v.lado==='Left'?3:4],!!v.altura))
 const secciones=['Left','Right'].flatMap(l=>[anillo(m,l),anillo(m,l,true)]).filter(Boolean)
 const suelo={penetracionMm:0},muestras=subdivisiones*frames+1
 const paso=ruta.map((u,k)=>({id:u.id,accion:u.accion,desde:Infinity,hasta:-1,margenPieMm:null}))
 const puntos=m.partes[0],{P,q,lista,J,W}=puntos,grupos=new Map(),pares=[]
 const cara=m.nombres.map(n=>/Head|Eye|Jaw/.test(n))
 for(let i=0;i<lista.length;i++)if(lista[i]){
  let s=0
  for(let j=4*i;j<4*i+4;j++)if(cara[J[j]])s+=W[j]
  if(s>=.5)continue
  const id=P[3*i]+':'+P[3*i+1]+':'+P[3*i+2]
  if(grupos.has(id))pares.push([grupos.get(id),3*i]);else grupos.set(id,3*i)
 }
 const costuras={pares:pares.length,maximoMm:0}
 for(let k=0;k<muestras;k++){
  const f=k/subdivisiones,i=Math.floor(f),j=Math.ceil(f),t=f-i
  m.clave(i,j,t)
  for(const [n,p] of m.partes.entries()){
   const rango=p.posar(i,j,t)
   let activo=false
   for(const [idx,u] of mapa.objetos.entries()){
    if(rango[1]<u.min[2]||rango[0]>u.max[2])continue
    comprobarPiel(p,rango,u.min,u.max,suelo,cajas[idx],f,n);activo=true
   }
   if(!activo)comprobarPiel(p,rango,[-1,-1,1e4],[1,1,1e4+1],suelo,{},f,n)
  }
  for(const [a,b] of pares){
   const d=(q[a]-q[b])**2+(q[a+1]-q[b+1])**2+(q[a+2]-q[b+2])**2
   if(d>(costuras.maximoMm/1000)**2){costuras.maximoMm=Math.sqrt(d)*1000;costuras.frame=f}
  }
  for(const [idx,mano] of manos.entries()){
   const u=ruta[r.contactos[idx].etapa]
   mano.tomar(f,u.min,u.max,[0,0,0])
  }
  for(const [idx,p] of pies.entries())p.tomar(f,ruta[2].min,ruta[2].max,[0,0,0])
  for(const sec of secciones)sec.tomar(f)
  for(const [idx,u] of ruta.entries()){
   const a=paso[idx]
   for(const g of [3,4])for(const {i,p} of m.grupos[g]){
    const z=p[3*i+2],x=p[3*i]
    if(z<u.min[2]||z>u.max[2]||x<u.min[0]||x>u.max[0])continue
    a.desde=Math.min(a.desde,f);a.hasta=Math.max(a.hasta,f)
    const margen=(p[3*i+1]-u.h)*1000
    if(a.margenPieMm===null||margen<a.margenPieMm){a.margenPieMm=margen;a.frame=f}
   }
  }
 }
 cajas.forEach(a=>delete a.ultimo)
 const avisos=[],apoyos=pies.map(a=>a.dato),contactos=manos.map(a=>a.dato)
 const max=(a,k)=>Math.max(0,...a.map(x=>x[k]||0))
 const resumen={separacionManoMm:max(contactos,'separacionMm'),errorManoMm:max(contactos,'errorObjetivoMm'),derivaManoMm:max(contactos,'derivaMm'),separacionPieMm:max(apoyos,'separacionMm'),derivaPieMm:max(apoyos,'derivaMm'),entradaMm:max(cajas,'penetracionMm'),sueloMm:suelo.penetracionMm,angulo:r.maxAngulo,costurasMm:costuras.maximoMm}
 for(const [k,tope] of Object.entries({separacionManoMm:5,errorManoMm:5,derivaManoMm:3,separacionPieMm:5,derivaPieMm:5,entradaMm:2,sueloMm:2,angulo:48,costurasMm:1}))if(resumen[k]>tope)avisos.push(k)
 if(paso.some(a=>a.hasta===-1)||r.poses[0].raiz[2]>=ruta[0].min[2]||r.poses.at(-1).raiz[2]<=ruta.at(-1).max[2])avisos.push('Recorrido incompleto')
 if(secciones.length!==4||secciones.some(a=>a.dato.minimoRelativo<.75))avisos.push('Sección de brazo o muslo')
 if(contactos.some(p=>p.verticeObjetivo==null||!p.muestras))avisos.push('Contacto sin ancla')
 return {metodo:'malla-circuito/1',estado:avisos.length?'revisar':'candidato',avisos,vertices:m.total,muestras,resumen,contactos,apoyos,cajas,paso,suelo,costuras,secciones:secciones.map(p=>p.dato)}
}
