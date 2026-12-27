// SPDX-License-Identifier: MIT
// Dos cámaras ortográficas, mismas escalas para todas las propuestas. El
// detector recibe únicamente MP4, nunca las claves ni tiempos de contacto.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {Matrix4,Vector3} from 'three'
import {prepararPielParkour} from '../src/auditar-parkour.js'
const alto=480,ancho=640
const marcas={Hips:[255,0,0],Head:[255,0,255],LeftLeg:[0,255,255],RightLeg:[255,255,0],LeftFoot:[0,255,0],RightFoot:[0,0,255]}
function dibujar(pix,ox,x,y,color,r){
 for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
  if(dx*dx+dy*dy>r*r||x+dx<0||x+dx>=ancho||y+dy<0||y+dy>=alto)continue
  let k=((y+dy)*2*ancho+ox+x+dx)*3
  pix[k]=color[0];pix[k+1]=color[1];pix[k+2]=color[2]
 }
}
export async function vistas09(b,carpeta,marcar=true){
 const m=prepararPielParkour(b,348,24)
 const nodos=Object.entries(marcas).map(([nombre,color])=>{
  const k=m.nombres.indexOf(nombre)
  if(k<0)throw Error('Falta el hueso '+nombre)
  return {k,enlace:m.huesos[k].inv.clone().invert(),color}
 })
 const salidas=['lateral','oblicua'].map(n=>path.join(carpeta,n+'.mp4'))
 fs.mkdirSync(carpeta,{recursive:true})
 if(salidas.some(f=>fs.existsSync(f)))throw Error('Se requieren destinos nuevos')
 const opciones=(id,n)=>['-map',id,'-an','-vcodec','libx264','-preset','veryfast','-threads','2','-crf','12','-pix_fmt','yuv420p',salidas[n]]
 const ff=spawn('ffmpeg',['-v','error','-n','-f','rawvideo','-s','1280x480','-pix_fmt','rgb24','-r','24','-i','-',
  '-filter_complex','[0:v]split=2[a][b];[a]crop=640:480:0:0[x];[b]crop=640:480:640:0[y]',...opciones('[x]',0),...opciones('[y]',1)],{stdio:['pipe','ignore','inherit'],windowsHide:true})
 const fin=once(ff,'close'),gris=new Uint8Array(ancho*alto)
 for(let f=0;f<348;f++){
  m.clave(f,f,0)
  for(const z of m.partes)z.posar(f,f,0)
  const puntos=nodos.map(({k,enlace})=>new Vector3().setFromMatrixPosition(new Matrix4().fromArray(m.matrices,16*k).multiply(enlace)))
  const centro=puntos[0],pix=Buffer.allocUnsafe(ancho*alto*6)
  for(let j=0;j<2;j++){
   const a=j?Math.SQRT1_2:1,h=j?Math.SQRT1_2:0
   gris.fill(242);gris.fill(216,451*ancho)
   for(const p of m.partes){
    const q=p.q
    for(let i=0;i<p.N;i++)if(p.lista[i]){
     const x=q[3*i]-centro.x,z=q[3*i+2]-centro.z
     const u=Math.round(320+120*(a*z+h*x)),v=Math.round(451-120*q[3*i+1])
     if(u<1||v<1||u>=639||v>=479)continue
     const nivel=Math.max(29,Math.min(149,Math.round(93+82*(a*x-h*z)))),k=v*ancho+u
     for(let l=k-ancho;l<=k+ancho;l+=ancho){
      if(nivel<gris[l-1])gris[l-1]=nivel
      if(nivel<gris[l])gris[l]=nivel
      if(nivel<gris[l+1])gris[l+1]=nivel
     }
    }
   }
   for(let v=0;v<alto;v++){
    let k=3*ancho*(2*v+j)
    for(let l=v*ancho;l<(v+1)*ancho;l++){
     const n=gris[l];pix[k++]=n;pix[k++]=n;pix[k++]=n
    }
   }
   if(marcar)puntos.forEach((p,k)=>dibujar(pix,j*ancho,Math.round(320+120*(a*(p.z-centro.z)+h*(p.x-centro.x))),Math.round(451-120*p.y),nodos[k].color,7))
  }
  if(!ff.stdin.write(pix))await once(ff.stdin,'drain')
 }
 ff.stdin.end()
 if((await fin)[0]!==0)throw Error('Error al renderizar los pases de visión')
 return salidas
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await vistas09(fs.readFileSync(process.argv[2]),process.argv[3],!process.argv.includes('--limpio'))
