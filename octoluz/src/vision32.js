// SPDX-License-Identifier: MIT
// La referencia de articulación se conserva intacta durante ambos rodajes.
import {createHash} from 'node:crypto'
import {abrirGLB,verificar} from './face-glb.js'
export const huellaClip=b=>createHash('sha256').update(b).digest('hex')
export function fiable(m){
 return !!(m&&m.seguimiento===true&&Number.isFinite(m.correlacion)&&m.correlacion>=.5&&
   m.muestras>=Math.max(8,(m.ventana-1)*.5)&&m.correlacion>Math.max(m.desfaseSeis,m.desfaseMenosSeis)+.15)
}
export function decidirRodaje(base,propuesta){
 const razones=[]
 if(fiable(base))razones.push('La referencia ya supera la prueba')
 if(!fiable(propuesta))razones.push('Sin confirmación de seguimiento visible')
 if((propuesta?.aceptados??0)<(base?.aceptados??0)*.85)razones.push('Pérdida de localizaciones')
 if((propuesta?.muestras??0)<(base?.muestras??0)*.85)razones.push('Menos intervalos útiles')
 if(Number.isFinite(base?.correlacion)&&!(propuesta?.correlacion>base.correlacion+.04))razones.push('Ventaja inferior a cuatro centésimas')
 return {elegir:razones.length?'base':'propuesta',razones}
}
export function reforzarApertura(valor){
 verificar(Number.isFinite(valor)&&valor>=0&&valor<=1,'Apertura fuera del intervalo')
 return valor+.68*valor*(1-valor)
}
export function redirigir(toma,referencia){
 if(!referencia)return toma
 const {report,bytes}=toma
 verificar(!report.retoma&&report.cara&&huellaClip(bytes)===referencia,'La nueva toma debe partir del clip inspeccionado')
 const io=abrirGLB(Buffer.from(bytes)),{doc,leer}=io
 const m=doc.meshes[0],nombres=m.extras.targetNames,n=nombres.length
 const clip=doc.animations[0],sam=clip.samplers[clip.channels.find(x=>x.target.path==='weights').sampler]
 const w=leer(sam.output,'SCALAR'),indices=nombres.map((x,j)=>/^Apertura\d+$/.test(x)?j:-1).filter(j=>j>=0)
 verificar(indices.length>0&&w.length===leer(sam.input,'SCALAR').length*n,'Faltan señales de apertura')
 const previa=w.slice()
 let cambios=0,maxDelta=0
 const serie=[]
 for(let k=0;k<w.length;k+=n){
   for(const j of indices){
     const id=nombres[j].slice(8)
     const t=reforzarApertura(previa[k+j])
     if(j===indices[0])serie.push(t)
     if(t===previa[k+j])continue
     maxDelta=Math.max(maxDelta,t-previa[k+j]);cambios++
     w[k+j]=t
     for(const [canal,valor] of [['ArcoMandibula',4*t*(1-t)],['CierreMandibula',1-t]]){
       const l=nombres.indexOf(canal+id)
       if(l>=0)w[k+l]=valor
     }
   }
   for(let j=0;j<n;j++){
     if(/^Atencion/.test(nombres[j]))w[k+j]*=.65
     if(nombres[j]==='Sonrisa')w[k+j]*=.68
   }
 }
 verificar(cambios>0,'Faltan vocales intermedias en esta toma')
 // No se modifican los huesos, la boca cerrada, los relojes o las pistas de voz.
 const final=io.cerrar()
 return {...toma,bytes:final,report:{...report,retoma:{referencia,salida:huellaClip(final),cambios,maxDelta,serie,estado:'pendiente de render y contraste'}}}
}
