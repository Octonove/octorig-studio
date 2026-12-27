// SPDX-License-Identifier: MIT
// Comparación sin etiquetas anatómicas de evaluación. Cada variante parte de los mismos bytes.
import {createHash} from 'node:crypto'
import {proyectarGuia} from './guia-ia.js'
import {representar} from './performance.js'
const sha=b=>createHash('sha256').update(b).digest('hex')
const finito=x=>typeof x==='number'&&Number.isFinite(x)
export function observar(r){
 const {movimiento:m,cara:c,medicion:a,supervisor:v,control,rig}=r
 const s=m.inspeccion,tejido=s?.intentos?.[s.seleccion],visual=v?.intentos?.[v.seleccion]
 const pinza=m.interaccion?.pinza
 const cortes=c?.orbitalAudit?.eyes?.flatMap(e=>e.poses).reduce((n,p)=>n+p.newCrossings,0)
 const alertas=new Set(control?.causas??[])
 const datos={},acciones=[]
 function medir(k,x,ok,recomendacion){
   datos[k]=finito(x)?x:null
   if(!finito(x)||!ok(x)){alertas.add(k);acciones.push({control:k,medida:datos[k],propuesta:recomendacion})}
 }
 const cero=x=>x===0
 medir('cara',c?0:1,cero,'Comprobar la orientación y la visibilidad de la cara en tres vistas.')
 medir('ojos',c?.orbitalAudit?.issues?.length,cero,'Revisar el soporte de los párpados en la vista oblicua.')
 medir('crucesOculares',cortes,cero,'Aumentar el margen de la piel y comprobar todo el cierre.')
 medir('gesto',visual?.alertas?.length,cero,'Contrastar los gestos de apertura y cierre con el fotograma neutro.')
 medir('contactos',a?.envolventes?.propio?.frames,cero,'Probar un giro de menor amplitud sin cambiar el sentido.')
 medir('apoyos',a?.segmentos?.resumen?.sinReparto,cero,'Acortar la zancada y recalcular la presión de las plantas.')
 medir('limiteAngular',m.maxAngulo,x=>x<22,'Moderar la aceleración de las articulaciones.')
 medir('deslizamiento',a?.deslizamientoMax,x=>x<.005,'Anclar los apoyos y volver a medir el clip exportado.')
 medir('estiramiento',tejido?.outliers/tejido?.edges,x=>x<=.001,'Separar las ramas de la malla y redistribuir pesos de piel.')
 medir('maximoPiel',tejido?.maximo,x=>x<=8,'Comprobar las costuras y las influencias de los huesos vecinos.')
 medir('fisica',m.fisica?.viable?0:1,cero,'Recalcular el movimiento con menor demanda de carga.')
 if(r.perfil==='bipedo')medir('manos',rig.anatomia?.lados?.filter(l=>!l.articulados).length,cero,'Buscar ramas independientes para los dedos y el pulgar.')
 if(m.orden?.accion==='llevar')medir('pinza',pinza?.resumen?.viable?0:Math.max(1,pinza?.resumen?.fallos?.length??1),cero,'Comprobar oposición, fuerza y cruce del asa. No certificar el agarre por proximidad.')
 if(r.consulta)medir('guiaVisual',r.consulta.filter(x=>x.despues>.02).length,cero,'La lectura independiente discrepa de la malla. Revisar la superficie y la profundidad.')
 if(r.consulta?.[2]?.visible)medir('centroLabial',r.consulta[2].despues,x=>x<.004,'Reconstruir el borde entre las comisuras visibles y confirmar su ubicación en perfil.')
 if(c?.sincronia)medir('sincronia',c.sincronia.fallos,cero,'Contrastar los cierres bilabiales y las pausas de la pista exportada.')
 if(c?.oral?.some(x=>x.control))medir('denticion',c.oral.reduce((n,x)=>n+(x.control?.alertas.length??0),0),cero,'Comprobar el corte central, las coronas y el desplazamiento de ambos labios.')
 if(r.consulta?.length&&!r.consulta[0].omitido)medir('desvioIris',Math.max(...r.consulta.slice(0,2).map(p=>p.despues)),x=>x<=.01,'Contrastar pupila y superficie después del ajuste orbital.')
 const avance=m.avance
 if(!finito(avance))alertas.add('Avance desconocido')
 if(!control||!visual||!tejido||!a||!c?.orbitalAudit)alertas.add('Medición incompleta')
 return {perfil:r.perfil,accion:m.orden?.accion,frames:r.tiempo.frames,fps:r.tiempo.fps,canales:c?.canales?.length??0,
   avance:finito(avance)?avance:null,datos,alertas:[...alertas],acciones,escaneo:rig.anatomia?.escaneo??null}
}

export function compararTomas(a,b){
 const veto=[],mejoras=[]
 for(const k of ['perfil','accion','frames','fps'])if(a[k]!==b[k])veto.push(k)
 if(b.canales<a.canales)veto.push('Pérdida de canales')
 if(b.avance==null||a.avance>0&&b.avance<a.avance*.82)veto.push('Pérdida de avance')
 for(const k of b.alertas)if(!a.alertas.includes(k))veto.push(k)
 for(const k of a.alertas)if(!b.alertas.includes(k))mejoras.push(k)
 for(const k of Object.keys(a.datos)){
   const x=a.datos[k],y=b.datos[k]
   if(finito(x)&&!finito(y)){veto.push(k);continue}
   if(!finito(y)||!finito(x)||!a.alertas.includes(k))continue
   if(y>x+1e-8)veto.push(k)
   if(y<x*.96&&!mejoras.includes(k))mejoras.push(k)
 }
 if(a.perfil==='cuadrupedo'&&a.avance>0&&b.avance>a.avance*1.04)mejoras.push('Mayor recorrido verificado')
 return {aceptada:!veto.length&&!!mejoras.length,veto:[...new Set(veto)],mejoras}
}
export function aislarRostro(t){
 return !!(t?.veto?.length&&t.mejoras?.some(x=>['ojos','desvioIris','centroLabial','guiaVisual','denticion','crucesOculares','gesto'].includes(x))
   &&t.veto.every(x=>['contactos','apoyos','deslizamiento','limiteAngular','maximoPiel','fisica','estiramiento','pinza','Pérdida de avance','Distensión de piel','Choque de envolventes','Desequilibrio en pausa'].includes(x)))
}
export async function adaptar(entrada,voz,visemas,op={},informar=()=>{},crear=representar){
 const {rondas=3,objetivo='integral',rescate=true}=op
 if(![1,2,3].includes(rondas)||!['integral','cara','cuerpo'].includes(objetivo))throw Error('Política de adaptación no válida')
 const consulta=op.guia?proyectarGuia(entrada,op.guia,op):undefined
 const rastro={version:2,rescate,zonas:op.zonas,guia:op.guia?sha(JSON.stringify(op.guia)):undefined,modelo:sha(entrada),voz:sha(voz),visemas:sha(JSON.stringify(visemas)),objetivo,seleccion:null,intentos:[]}
 let mejor,lectura
 const ajustes=[{metodo:'referencia'},{metodo:'geometría',adaptativo:true,adaptarCara:objetivo!=='cuerpo',adaptarCuerpo:objetivo!=='cara'},
 {metodo:'reducción de carga',adaptativo:true,adaptarCara:objetivo!=='cuerpo',adaptarCuerpo:objetivo!=='cara',prudente:true}]
 // Repetir no separa unos dedos cerrados y, sin acción, las manos no se usan.
 // El aviso se conserva en la ficha.
 const mejorable=l=>l.alertas.some(k=>l.accion||!['manos','Mano sin influencia de falanges'].includes(k))
 for(const [i,p] of ajustes.slice(0,rondas).entries()){
   if(i&&lectura&&!mejorable(lectura)&&lectura.perfil!=='cuadrupedo')break
   if(i===2&&lectura&&!mejorable(lectura))break
   // Si la recuperación facial fue vetada exclusivamente por el cambio de
   // cuerpo, aplicar los cortes y los párpados sobre los apoyos de referencia.
   if(i===2&&objetivo==='integral'&&rastro.seleccion===0&&aislarRostro(rastro.intentos[1])){
     p.metodo='reconstrucción facial aislada'
     p.adaptarCuerpo=false
     p.prudente=false
   }
   let puntos=consulta
   if(i===2&&consulta?.apoyo&&objetivo!=='cuerpo'&&rastro.seleccion===0&&
      rastro.intentos[1]?.veto?.includes('Pérdida de canales')&&rastro.intentos[1].mejoras.some(x=>x==='guiaVisual'||x==='centroLabial')){
     puntos=Object.assign(consulta.slice(),{apoyo:consulta.apoyo,amortiguar:true})
     Object.assign(p,{metodo:'ajuste labial parcial',adaptarCuerpo:false,prudente:false,zonas:['boca']})
   }
   const cfg={...op,...p,rescate:!!p.adaptativo&&rescate,consulta:puntos,supervisar:true,adaptativo:!!p.adaptativo}
   if(i===2&&p.adaptarCuerpo){
     cfg.intensidad=Math.max(.6,(op.intensidad??1)*.86)
     if(finito(op.giro))cfg.giro=op.giro*.78
   }
   informar(i,rondas,p.metodo)
   try{
     const toma=await crear(entrada,voz,visemas,cfg)
     const lecturaNueva=observar(toma.report)
     if(consulta&&!toma.report.consulta)throw Error('Guía sin evaluar. '+(toma.report.falloFacial??'Anatomía no confirmada'))
     const comparacion=mejor?compararTomas(lectura,lecturaNueva):{aceptada:true,veto:[],mejoras:[]}
     if(mejor&&(!Buffer.from(toma.wav).equals(Buffer.from(mejor.wav))||JSON.stringify(toma.cues)!==JSON.stringify(mejor.cues))){
       comparacion.veto.push('Reloj o voz diferente');comparacion.aceptada=false
     }
     rastro.intentos.push({metodo:p.metodo,intensidad:cfg.intensidad??1,giro:cfg.giro,sha256:sha(toma.bytes),lectura:lecturaNueva,...comparacion})
     if(comparacion.aceptada){mejor=toma;lectura=lecturaNueva;rastro.seleccion=i}
   }catch(e){rastro.intentos.push({metodo:p.metodo,aceptada:false,error:e.message})}
 }
 if(!mejor)throw Error('Sin toma válida. '+[...new Set(rastro.intentos.map(t=>t.error))].join(' / '))
 rastro.estado=lectura.alertas.length?'parcial':'candidato'
 rastro.pendientes=lectura.acciones
 rastro.siguiente=lectura.alertas.length?'Inspeccionar las vistas y tratar los controles pendientes.':'Validar fotogramas, audio y referencia anatómica independiente.'
 mejor.report.adaptacion=rastro
 if(rastro.estado==='parcial'&&mejor.report.control?.estado==='candidato'){
   mejor.report.control.estado='revisar'
   mejor.report.control.causas.push(...lectura.alertas)
 }
 return mejor
}
