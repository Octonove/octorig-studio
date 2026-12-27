// SPDX-License-Identifier: MIT
// Todas las alternativas conservan la acción, la malla de entrada y el reloj.
export function riesgoCorporal(rig,m){
 const causas=[],a=rig.anatomia,b=m.fisica,p=m.interaccion?.pinza?.resumen
 const med=m.medicion,imp=med?.envolventes
 let coste=0
 function fallo(motivo,cuanto){causas.push(motivo);coste+=cuanto}
 if(a&&!a.valido)fallo('Anatomía no confirmada',35*a.alertas.length+(a.volumen?.fuera.length??0))
 if(a?.lados?.some(x=>!x.articulados))fallo('Mano sin influencia de falanges',24)
 if(b&&!b.viable)fallo('Presión, fricción o límites',16+Math.min(14,(b.sinReparto||0)+(b.sinCompresion||0)+(b.excesosFriccion||0)))
 if(m.interaccion?.tipo==='llevar'&&!p?.viable)fallo('Agarre sin verificar',17+Math.min(16,(p?.fallos.length??20)*.4))
 if(imp?.propio.frames||imp?.externo.frames)fallo('Choque de envolventes',14+Math.min(10,(imp.propio.frames+imp.externo.frames)*.1))
 if(m.deslizamientoMax>=.005||m.alturaSuelaMax>=.005||med?.penetracionSuelo>=.005)fallo('Pérdida de apoyo',20)
 if(med?.objetos?.framesConVerticesDentro||med?.continuo?.impactos||med?.muslos?.contactos)fallo('Contacto no resuelto',28)
 if(med?.equilibrio?.voz?.fuera)fallo('Desequilibrio en pausa',12+Math.min(8,med.equilibrio.voz.fuera))
 return {causas,coste}
}
export async function elegirRig(construir,interpretar,permitir){
 const intentos=[]
 async function evaluar(otra){
   const rig=await construir(otra)
   const mov=await interpretar(rig)
   const s=mov.report.inspeccion,r=s?.intentos[s.seleccion]
   const detalle={otra,metodo:rig.report.method,anatomia:rig.report.anatomia,
    coste:r?.coste??0,causas:r?.causas??[],variantes:s?.intentos.length??1}
   intentos.push(detalle)
   return {rig,mov,detalle}
 }
 let t
 try{t=await evaluar(false)}catch(e){
   if(!permitir)throw e
   intentos.push({otra:false,error:e.message})
 }
 if(permitir&&(!t||t.detalle.causas.length)){
   try{
     const b=await evaluar(true)
     if(!t||b.detalle.coste+.01<t.detalle.coste&&(!t.rig.report.anatomia?.valido||b.rig.report.anatomia?.valido)&&
        (!t.mov.report.fisica?.viable||b.mov.report.fisica?.viable)&&
        (!t.mov.report.interaccion?.pinza?.resumen.viable||b.mov.report.interaccion?.pinza?.resumen.viable))t=b
   }catch(e){if(!t)throw e;intentos.push({otra:true,error:e.message})}
 }
 const seleccion=intentos.indexOf(t.detalle)
 return {...t,control:{intentos,seleccion}}
}
export function dictamen(report){
 const m=report.movimiento,s=m.inspeccion,v=report.supervisor,c=report.cara
 const causas=new Set(s?.intentos[s.seleccion].causas??[])
 for(const causa of riesgoCorporal(report.rig,{...m,medicion:report.medicion}).causas)causas.add(causa)
 if(!s||!v||v.error)causas.add('Supervisión incompleta')
 if(!c)causas.add('Cara no reconstruida')
 if(c?.orbitalAudit?.issues.length)causas.add('Párpados')
 const elegido=v?.intentos[v.seleccion]
 if(elegido?.alertas.length||elegido?.ausentes)causas.add('Revisión de la expresión')
 return {estado:causas.size?'revisar':'candidato',causas:[...causas]}
}
