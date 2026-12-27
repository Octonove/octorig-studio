// SPDX-License-Identifier: MIT
// Control visual a partir de píxeles de las tomas reales, sin consultar colisiones.
import {spawnSync} from 'node:child_process'
import {abrirGLB,verificar} from './face-glb.js'
import {revisarDesvio} from './vision-motion.js'
import {seguimiento} from './vision-contour.js'

export function instantes(b,frames){
  const {doc,leer}=abrirGLB(b)
  const clip=doc.animations?.find(c=>c.name==='dialogo')
  const canal=clip?.channels.find(c=>c.target.path==='weights')
  verificar(canal,'No hay animación de expresiones')
  const node=doc.nodes[canal.target.node],names=doc.meshes[node.mesh].extras?.targetNames
  const pista=clip.samplers[canal.sampler],w=leer(pista.output,'SCALAR')
  const n=names?.length
  verificar(n&&w.length>=frames*n&&w.length<=(frames+2)*n,'Muestreo incompatible con la toma')
  const curvas=names.map((name,j)=>{
    let min=Infinity,max=-Infinity,pico=0
    for(let i=0;i<frames;i++){
      const peso=w[i*n+j]
      if(peso>max){max=peso;pico=i}
      min=Math.min(min,peso)
    }
    return {name,min,max,pico}
  })
  const pico=re=>curvas.find(c=>re.test(c.name))?.pico??0
  let inicio=0,menor=Infinity
  const indices=names.map((nom,i)=>/^(Mandibula|Apertura|Parpadeo)/.test(nom)?i:-1).filter(i=>i>=0)
  for(let f=0;f<frames;f++){
    const suma=indices.reduce((s,j)=>s+Math.abs(w[f*n+j]),0)
    if(suma<menor){menor=suma;inicio=f}
  }
  return {inicio,apertura:pico(/^(Apertura|Mandibula)/),cierre:pico(/^Parpadeo/),
    activos:curvas.filter(c=>c.max-c.min>.0001).length,curvas,anatomy:node.extras?.octoluzAnatomy}
}
export function proyectarZona(o,{position:p,target:t,fov},w,h){
  verificar(t[0]===p[0]&&t[1]===p[1]&&p[2]>t[2]&&fov>0&&fov<150,'Se necesita un plano frontal fijo')
  const s=h/(2*Math.tan(fov*Math.PI/360)*(p[2]-o.center[2]))
  return {x:w/2+(o.center[0]-p[0])*s,y:h/2-(o.center[1]-p[1])*s,w:o.width*s,h:o.height*s}
}
const mediana=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]||0
const media=a=>a.reduce((s,x)=>s+x,0)/Math.max(1,a.length)
const red=x=>Math.round(x*1000)/1000
// Detecta la falta de respuesta, el desbordamiento de la región y nuevas
// líneas horizontales separadas. Un fallo marca revisión, no modifica el clip.
export function compararZona(antes,despues,W,H,z,tipo){
  const {x,y,w,h}=z,alto=tipo==='eye'?h:Math.max(h,w*.34),avisos=[]
  if(![x,y,w,h].every(Number.isFinite)||w<9||alto<5||x-w*.5<0||x+w*.5>=W||y-alto*.5<0||y+alto*.5>=H)
    return {z,avisos:['Región fuera de cuadro o sin resolución suficiente']}
  verificar(antes.length===W*H*3&&despues.length===W*H*3,'Los fotogramas RGB deben tener el mismo formato')
  const d=[],exterior=[],columnas=[],cambio=[]
  const lum=(img,i)=>(.25*img[i]+.6*img[i+1]+.15*img[i+2])
  const j0=Math.max(0,Math.floor(y-alto*.91)),j1=Math.min(H-1,Math.ceil(y+alto*.91))
  for(let i=Math.max(0,Math.floor(x-w*.86));i<=Math.min(W-1,x+w*.86);i++){
    const u=(i-x)/w,perfil=[],original=[]
    for(let j=j0;j<=j1;j++){
      const k=(j*W+i)*3,v=(j-y)/alto
      const delta=(Math.abs(antes[k]-despues[k])+Math.abs(antes[k+1]-despues[k+1])+Math.abs(antes[k+2]-despues[k+2]))/3
      if(Math.abs(u)<.43&&Math.abs(v)<.44){d.push(delta);cambio.push(+(delta>17))}
      if(Math.abs(u)>.66||Math.abs(v)>.72)exterior.push(delta)
      if(Math.abs(u)<.29){perfil.push(lum(despues,k));original.push(lum(antes,k))}
    }
    if(perfil.length)columnas.push({perfil,original})
  }
  const perfil=nombre=>Array.from({length:j1-j0+1},(_,j)=>mediana(columnas.map(a=>a[nombre][j])))
  const p=perfil('perfil'),q=perfil('original')
  const valle=Math.max(2,Math.round(alto*.12))
  const surcos=[]
  for(let j=valle;j<p.length-valle;j++){
    const intensidad=Math.min(p[j-valle],p[j+valle])-p[j]
    if(intensidad<14||p[j]>p[j-1]||p[j]>=p[j+1])continue
    if(q[j]-p[j]<8&&Math.abs(j+j0-y)>alto*.29)continue
    if(!surcos.length||j-surcos.at(-1)>valle)surcos.push(j)
  }
  const interno=media(d),ruido=mediana(exterior),cobertura=media(cambio)
  if(interno<Math.max(6,ruido*1.35)||cobertura<.065)avisos.push(tipo==='eye'?'Parpadeo sin cambio visible suficiente':'Boca sin cambio visible suficiente')
  if(media(exterior)>Math.max(14,.79*interno))avisos.push('El cambio se extiende fuera de la zona')
  if(tipo==='eye'){
    if(surcos.length>1&&surcos.at(-1)-surcos[0]>alto*.225)avisos.push('Doble pliegue visible al cerrar')
    const centro=p.slice(Math.floor(p.length*.29),Math.ceil(p.length*.71))
    const inicial=q.slice(Math.floor(q.length*.29),Math.ceil(q.length*.71))
    const oscuro=Math.min(...inicial)+11
    if(oscuro<mediana(q.slice())-15&&centro.filter(l=>l<oscuro).length>.32*centro.length)avisos.push('Posible iris descubierto')
    const borde=Math.round(alto*.57),medio=Math.round(y-j0)
    const franja=p.filter((_,k)=>Math.abs(k-medio)>=borde&&Math.abs(k-medio)<borde+valle)
    const propia=q.filter((_,k)=>Math.abs(k-medio)>=borde&&Math.abs(k-medio)<borde+valle)
    if(Math.abs(media(franja)-media(propia))>20)avisos.push('Discontinuidad de tono junto al párpado')
  }
  return {z,cambio:red(interno),cobertura:red(cobertura),exterior:red(media(exterior)),surcos:surcos.map(j=>j+j0),avisos}
}
export function revisarVideo(b,file,{camera,width,height,frames}){
  const marcas=instantes(b,frames),{inicio,apertura,cierre,anatomy}=marcas
  verificar(anatomy&&[...anatomy.eyes,...anatomy.mouths].length<=128,'Faltan zonas anatómicas de la sesión adaptativa')
  const pasos=width*height<=2100000?[-2,-1,0,1,2]:[-1,0,1]
  const orden=[...new Set([inicio,...[apertura,cierre].flatMap(f=>pasos.map(d=>f+d))])].filter(f=>f>=0&&f<frames).sort((a,b)=>a-b)
  const filtro="select='"+orden.map(f=>'eq(n,'+f+')').join('+')+"',scale="+width+":"+height
  const largo=width*height*3
  const r=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-i',file,'-vf',filtro,'-fps_mode','passthrough',
    '-pix_fmt','rgb24','-an','-f','rawvideo','pipe:1'],{timeout:90000,maxBuffer:largo*orden.length+65536,windowsHide:true})
  verificar(r.status===0&&r.stdout?.length===largo*orden.length,'No se pudieron leer las poses del vídeo')
  const imagen=f=>{const i=orden.indexOf(f);return r.stdout.subarray(i*largo,(i+1)*largo)}
  const cuadros=orden.map(f=>({f,img:imagen(f)}))
  const revisar=(o,t,f)=>{
    const z=proyectarZona(o,camera,width,height)
    if(o.evidence?.lateral)z.w*=Math.max(.45,Math.cos((o.evidence.yaw||0)*Math.PI/180))
    const lectura=compararZona(imagen(inicio),imagen(f),width,height,z,t)
    const clase=t==='eye'?t:o.kind||'lips'
    const borde=seguimiento(imagen(inicio),cuadros,width,height,z,clase,f)
    const avisosCentro=lectura.avisos.slice()
    if(clase==='radial'){
      if(borde.movimiento)lectura.avisos=lectura.avisos.filter(s=>s!=='Boca sin cambio visible suficiente')
      else lectura.avisos.push(borde.medible?'Dilatación radial sin confirmar':'Contorno radial con poca evidencia')
    }
    if(o.covered)lectura.avisos.push('Ojo cerrado en reposo, sin prueba de reapertura')
    return {...lectura,avisosCentro,borde}
  }
  const ojos=anatomy.eyes.map(o=>revisar(o,'eye',cierre)),bocas=anatomy.mouths.map(o=>revisar(o,'mouth',apertura))
  const independiente=anatomy.audit?.testigo?revisarDesvio(file,anatomy.audit.testigo,camera,frames,width,height,inicio):null
  const avisos=[...new Set([...ojos,...bocas,...(independiente?[independiente]:[])].flatMap(o=>o.avisos))]
  return {marcas,ojos,bocas,independiente,avisos,requiereRevision:!!avisos.length}
}

