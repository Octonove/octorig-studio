// SPDX-License-Identifier: MIT
import {spawnSync} from 'node:child_process'
import {cinema} from './cinema.js'
import {verificar} from './face-glb.js'
export const optica={bounces:2,aperture:3.3,softness:1.75,estudio:true,denoise:true,seed:41}
// Medir los píxeles de la zona central del retrato después del trazado y del mapeo tonal.
export function leerLuz(file){
 const r=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-i',file,'-vf','crop=iw*0.19:ih*0.47:iw*0.395:ih*0.255,scale=90:108,format=gray','-f','rawvideo','-'],{windowsHide:true})
 verificar(r.status===0&&r.stdout?.length===9720,'No se pudo analizar la exposición')
 const x=r.stdout.sort(),q=p=>x[Math.floor(p*x.length)]
 const media=x.reduce((s,n)=>s+n,0)/x.length
 const negros=x.filter(n=>n<6).length/x.length,blancos=x.filter(n=>n>249).length/x.length
 const coste=Math.abs(112-media)+170*negros+380*blancos
 return {media,negros,blancos,p10:q(.1),p90:q(.9),coste,apto:media>=88&&media<=133&&blancos<.012&&negros<.09&&q(.9)-q(.1)>48}
}
export async function dirigir(scene,progress){
 const frame=scene.frames-7
 const probar=async(e,i)=>{
  const copia=structuredClone(scene)
  copia.world.exposure=e
  progress(i,2,'Prueba de exposición')
  const {file}=await cinema(copia,{...optica,width:800,height:360,frame,samples:12})
  return {e,file,...leerLuz(file)}
 }
 const a=await probar(scene.world.exposure,0),pruebas=[a]
 if(Math.abs(a.media-112)>3||!a.apto){
  pruebas.push(await probar(a.e*Math.min(1.44,Math.max(.74,(112/Math.max(1,a.media))**1.25)),1))
 }
 const b=pruebas[1]
 const mejor=b&&b.coste<a.coste&&(!a.apto||b.apto)&&b.blancos<=Math.max(.008,a.blancos)&&b.negros<=Math.max(.025,a.negros)?b:a
 const final=structuredClone(scene)
 final.world.exposure=mejor.e
 return {scene:final,informe:{zona:'rostro central',vista:'retrato frontal',intervalo:[frame,frame],objetivo:112,pruebas,
  seleccion:pruebas.indexOf(mejor),apto:mejor.apto,accion:mejor===a?'conservar':'corregir exposición'}}
}
