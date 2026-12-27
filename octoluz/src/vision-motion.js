// SPDX-License-Identifier: MIT
// El testigo aporta todas las zonas. Aquí no se accede a las predicciones
// primarias ni a los pesos, vértices o etiquetas del rig.
import {spawnSync} from 'node:child_process'
import {verificar} from './face-glb.js'
export function zonasTestigo(red,camera,w,h){
  const [x,y,z]=camera.position,zoom=h/(2*Math.tan(camera.fov*Math.PI/360))
  const zonas=[]
  for(const grupo of ['eyes','mouths'])for(const o of red[grupo]){
    if(o.confidence<(grupo==='eyes'?.36:.52)||o.votes<2&&o.confidence<.67)continue
    const px=zoom/(z-o.center[2])
    if(!(px>0))continue
    const cx=w/2+px*(o.center[0]-x),cy=h/2-px*(o.center[1]-y)
    const rx=Math.max(2.5,Math.min(.24*red.span,o.width*.82)*px)
    const ry=Math.max(2,Math.min(.2*red.span,Math.max(o.height*.9,o.width*(grupo==='eyes'?.46:.39)))*px)
    zonas.push({grupo,cx,cy,rx,ry})
  }
  return zonas
}
export function mapaMovimiento(zonas,w,h){
  const mascara=new Uint8Array(w*h)
  for(const {cx,cy,rx,ry} of zonas){
    for(let y=Math.max(0,Math.floor(cy-ry));y<=Math.min(h-1,cy+ry);y++)
      for(let x=Math.max(0,Math.floor(cx-rx));x<=Math.min(w-1,cx+rx);x++)
        if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1)mascara[y*w+x]=1
  }
  return mascara
}
export function medirDesvio(a,b,mask){
  let fuera=0,dentro=0,pixeles=0
  for(let i=0;i<mask.length;i++){
    const j=i*3,delta=(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]))/3-20
    if(delta<=0)continue
    if(mask[i])dentro+=delta
    else fuera+=delta
    pixeles++
  }
  const energia=dentro+fuera
  return {pixeles,energia,fraccion:fuera/Math.max(1,energia),fuera}
}
export function revisarDesvio(file,red,camera,frames,width,height,inicio){
  const w=256,h=2*Math.round(128*height/width),paso=Math.max(1,Math.ceil(frames/240))
  verificar(h>=4&&h<=512,'Proporción incompatible con la revisión de movimiento')
  const zonas=zonasTestigo(red,camera,w,h),mascara=mapaMovimiento(zonas,w,h)
  const filtro="select='not(mod(n,"+paso+"))+eq(n,"+inicio+")',scale="+w+":"+h+":flags=area"
  const lista=Array.from({length:frames},(_,i)=>i).filter(i=>i%paso===0||i===inicio)
  const largo=w*h*3
  const r=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-i',file,'-an','-vf',filtro,'-fps_mode','passthrough',
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{timeout:90000,maxBuffer:largo*lista.length+65536,windowsHide:true})
  verificar(r.status===0&&r.stdout?.length===largo*lista.length,'Número de fotogramas incompatible con el clip')
  const imagen=i=>r.stdout.subarray(largo*i,largo*(i+1))
  const base=imagen(lista.indexOf(inicio)),filas=lista.map((f,i)=>({f,...medirDesvio(base,imagen(i),mascara)}))
  const pico=Math.max(...filas.map(f=>f.energia))
  const activos=filas.filter(f=>f.energia>Math.max(90,pico*.21)&&f.pixeles>=5)
  const anomalos=activos.filter(f=>f.fraccion>.32&&f.fuera>100)
  const peor=activos.sort((a,b)=>b.fraccion-a.fraccion)[0]
  const avisos=[]
  if(anomalos.length>=2||peor?.fraccion>.57&&peor.fuera>220)avisos.push('Movimiento fuera de las zonas del detector independiente')
  if(!activos.length)avisos.push('Sin movimiento facial verificable en la toma')
  if(!zonas.some(z=>z.grupo==='eyes')||!zonas.some(z=>z.grupo==='mouths'))avisos.push('Falta confirmación visual independiente de ojos o boca')
  return {ancho:w,alto:h,zonas,muestreados:lista.length,activos:activos.length,fuera:anomalos.map(p=>p.f),peor,avisos}
}
