// SPDX-License-Identifier: MIT
import {createHash} from 'node:crypto'
import {Matrix4} from 'three'
import {geometry,project,preview,png} from './face-view.js'
import {segmentar} from './face-segment.js'
import {reconocer} from './vision.js'
import {consenso} from './face-consensus.js'
import {locate,maps} from './face-landmarks.js'
import {labiosCubiertos} from './face-find-lips.js'
import {regionesEspeciales} from './face-find-cover.js'
import {verificar} from './face-glb.js'

const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))
const quantile=(a,t)=>a[Math.floor(t*(a.length-1))]
const ascending=(a,b)=>a-b
// Segunda proyección en unidades de 200 píxeles por distancia interocular.
// Si hay esclerótica visible a ambos lados, mide sus contornos en vez de
// reemplazar la expresión pintada con ojos de proporciones humanas.
function ocular({rgb,cols}){
  const sections=[-1,1].map(side=>{
    const xs=[],ys=[]
    for(let i=40;i<245;i++)for(let y=78;y<222;y++){
      const p=3*(cols*y+400+side*i)
      const l=Math.min(rgb[p],rgb[p+1],rgb[p+2]),h=Math.max(rgb[p],rgb[p+1],rgb[p+2])
      if(l>=134&&h-l<39){xs.push(i);ys.push(y)}
    }
    xs.sort(ascending);ys.sort(ascending)
    const inner=quantile(xs,.034),outer=quantile(xs,.97),top=quantile(ys,.02),base=quantile(ys,.987)
    return {x:(inner+outer)/2,y:(top+base)/2,w:outer-inner,h:base-top,count:xs.length}
  })
  const [a,b]=sections
  if(sections.every(e=>e.count>530&&e.h>21&&e.w>41&&e.w<186&&e.w>e.h*.6)&&
    Math.abs(a.x-b.x)<32&&Math.abs(a.y-b.y)<34){
    const width=Math.max(a.w,b.w,1.3*(a.h+b.h)*.5)
    return {x:(a.x+b.x)/2+(a.w+b.w)*.25-width/2,y:(a.y+b.y)/2,w:width*1.18,h:(a.h+b.h)*.61,eyes:'preserve'}
  }
  // Las pestañas gruesas o el reflejo del iris pueden dividir el blanco en
  // dos islas. Usa el borde externo simétrico y su altura en ambos ojos.
  if(sections.every(e=>e.count>985&&e.h>39&&e.h<95&&e.w>28)&&Math.abs(a.y-b.y)<24){
    const w=Math.min(161,Math.max(a.w,b.w,1.99*(a.h+b.h)*.5))
    const edge=(a.x+b.x)*.5+(a.w+b.w)*.25
    return {x:edge-w/2,y:(a.y+b.y)*.5,w:1.04*w,h:(a.h+b.h)*.61,eyes:'preserve'}
  }
  if(sections.every(e=>e.count>780&&e.h>68&&e.h<115)&&Math.abs(a.y-b.y)<19&&
     Math.abs(a.x+a.w/2-b.x-b.w/2)<20){
    const w=1.48*(a.h+b.h)*.5
    return {x:(a.x+b.x)*.5+(a.w+b.w)*.25-w*.5,y:(a.y+b.y)*.5,w:1.04*w,h:(a.h+b.h)*.61,eyes:'preserve'}
  }
  return {x:100,y:144,w:99,h:43,eyes:'procedural'}
}

function seam(image,hint,nose){
  const {lum,dep,mask}=maps(image)
  function signal(dx,y){
    const x=400+dx
    if(mask(x,y,3,15)<.999)return -1
    const l=lum(x,y,3,2),top=lum(x,y-15,4,3),bottom=lum(x,y+15,4,3)
    if(Math.abs(dep(400,y-26,3)-dep(400,y,3))>19&&Math.abs(dx)<40)return -.5
    const contrast=(.68*Math.min(top,bottom)+.16*(top+bottom)-l)/(15+.17*(top+bottom))
    const z=dep(x,y,3),above=dep(x,y-14,3),below=dep(x,y+14,3)
    const recess=((above+below)/2-z)/7
    // Bajo la nariz cae la profundidad muy deprisa y en un solo sentido.
    if(Math.max(above-z,z-below)>13||Math.abs(above-below)>17)return -.25
    return clamp(Math.max(contrast,.32*recess+.55*contrast),-.4,1.8)
  }
  let best={score:-1}
  for(let y=Math.max(254,Math.ceil(nose+31));y<=Math.min(409,nose+142);y++){
    for(let t=-5;t<=12;t++){
      const bend=t/10
      const samples=Array.from({length:15},(_,j)=>signal(8*(j-7),y-bend*((8*(j-7))**2)/200))
      const side=s=>s.reduce((a,b)=>a+b)/s.length
      const strength=side(samples)*.56+.25*Math.min(side(samples.slice(0,7)),side(samples.slice(8)))+.19*side(samples.slice(5,10))
      const score=strength*(.93+.07*Math.exp(-(((y-hint)/32)**2)))/(1+.05*Math.abs(bend))
      if(score>best.score)best={score,y,bend}
    }
  }
  function length(dir){
    let last=34
    for(let x=36;x<132&&x-last<14;x+=2){
      const y=best.y-best.bend*(x*x)/200
      if(Math.max(...[-4,0,4].map(t=>signal(x*dir,y+t)))>clamp(best.score*.25,.105,.39))last=x
    }
    return last
  }
  const ends=[length(-1),length(1)]
  const radius=clamp(Math.min(...ends)+Math.min(10,Math.abs(ends[0]-ends[1])/2)+2,49,126)
  return {...best,radius,curve:best.bend*radius**2/200,ends}
}
// Buscar una franja clara continua a la altura de los labios estimados.
// A diferencia del blanco de los ojos, debe cruzar la línea media.
function sonrisa(f,v){
  const radio=v.mw*.5
  const blanco=(u,y)=>{
    const i=3*(Math.round(y)*f.cols+400+Math.round(u))
    const [r,g,b]=[f.rgb[i],f.rgb[i+1],f.rgb[i+2]]
    return Math.min(r,g,b)>143&&Math.max(r,g,b)-Math.min(r,g,b)<58
  }
  let banda=[],mejor=[]
  for(let y=Math.round(v.my-.23*v.mw);y<=v.my+.23*v.mw;y++){
    if([-.44,-.22,0,.22,.44].every(t=>blanco(t*radio,y))){
      banda.push(y)
      if(banda.length>mejor.length)mejor=banda
    }else banda=[]
  }
  if(mejor.length<.05*v.mw||mejor.length>.33*v.mw)return
  const y=(mejor[0]+mejor.at(-1))/2
  if(Math.abs(y-v.my)>.14*v.mw||blanco(0,mejor[0]-12)||blanco(0,mejor.at(-1)+12))return
  const puntos=[]
  for(let j=mejor[0]-radio*.38;j<mejor.at(-1);j++)if(blanco(-.7*radio,j)&&blanco(.7*radio,j))puntos.push(j)
  const curve=puntos.length?clamp((y-(puntos[0]+puntos.at(-1))/2)*1.6,0,radio*.35):0
  return {y,radius:radio,curve,bend:200*curve/radio**2,height:mejor.length+v.mw*.043,score:v.labio,ends:[radio,radio],enamel:true}
}
function fusion(f,e,s,mode,senal=reconocer(f)){
  const v=senal
  if(v.ojos){
    const d=Math.hypot(e.x-v.x,e.y-v.y)
    const estable=e.eyes==='preserve'&&d<v.x*.18&&e.w>.78*v.w&&e.w<1.24*v.w&&e.h>.79*v.h&&e.h<1.32*v.h
    const a=estable?.55:0
    e={x:a*e.x+(1-a)*v.x,y:a*e.y+(1-a)*v.y,w:Math.max(a*e.w+(1-a)*v.w,.97*v.w),
      h:Math.max(a*e.h+(1-a)*v.h,.98*v.h)*1.07,eyes:'preserve',eyeClosed:e.eyeClosed}
  }
  if(v.labios&&mode!=='open'){
    const esmalte=v.mask<.35?sonrisa(f,v):null
    if(esmalte&&mode!=='mask'){
      mode='open'
      s=esmalte
    }else if(v.mask>.7&&mode!=='mask'){
      mode='mask'
      s={y:v.my,radius:v.mw/2,curve:0,bend:0,height:v.mw*.41,score:v.labio}
    }else if(mode!=='mask'&&(!Number.isFinite(s.y)||Math.abs(s.y-v.my)>.24*v.x)){
      const radius=v.mw*.5
      s={y:v.my,radius,curve:0,bend:0,score:v.labio,ends:[radius,radius]}
    }
  }
  return {e,s,mode,vision:v}
}
function diagram(view,marks){
  const data=preview(view),{cols,rows}=view
  function dot(x,y,c,r=3){
    for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
      const X=Math.round(x)+i,Y=Math.round(y)+j
      if(X>=0&&X<cols&&Y>=0&&Y<rows&&i*i+j*j<=r*r)data.set(c,3*(Y*cols+X))
    }
  }
  if(marks){
    const {eye:e,seam:s,nose,origin=400}=marks,green=[64,255,194],yellow=[255,207,67]
    for(const dir of [-1,1]){
      const x=origin+dir*e.x
      for(let i=0;i<240;i++)dot(x+.5*e.w*Math.cos(i*Math.PI/120),e.y+.5*e.h*Math.sin(i*Math.PI/120),green,1)
      dot(x,e.y,green,4)
      dot(origin+dir*s.radius,s.y-s.curve,yellow,4)
    }
    for(let i=-s.radius;i<=s.radius;i++){
      const y=s.y-s.bend*i*i/200
      if(s.height){
        const alto=s.height*.5*Math.pow(Math.max(0,1-(i/s.radius)**2),.55)
        dot(origin+i,y-alto,yellow,1);dot(origin+i,y+alto,yellow,1)
      }else dot(origin+i,y,yellow,1)
    }
    dot(origin,s.y,yellow,4);if(Number.isFinite(nose))dot(origin,nose,[130,209,255])
  }
  return png(cols,rows,data)
}
// La guía se refiere a los píxeles de la lámina devuelta para este archivo.
// Solo el motor accede a las profundidades. Una imagen de otro modelo,
// encuadre o versión del proyector no puede modificar el GLB actual.
function guided(view,guide,result,head,doc,image){
  verificar(guide.viewId===result.view.id,'La guía no pertenece a esta vista. Repite octorig_detect.')
  const [x,y,w,curve]=guide.mouth,[ex,ey,ew,eh]=guide.eye
  const inside=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=1&&y>=1&&x<view.cols-1&&y<view.rows-1
  const other=2*x-ex
  verificar([w,curve,ew,eh].every(Number.isFinite)&&w>=14&&w<=view.cols*.6&&Math.abs(curve)<w*.36&&
    ew>6&&ew<w*3&&eh>3&&eh<ew*2&&ey<y-w*.22&&ex>x+.4*ew,'Revisa el tamaño y la posición de las regiones indicadas')
  const points=[[x,y],[ex,ey],[other,ey],[x-w*.5,y-curve],[x+w*.5,y-curve],
    [ex+ew*.5,ey],[other-ew*.5,ey],[ex,ey-eh*.5],[ex,ey+eh*.5]]
  verificar(points.every(([u,v])=>inside(u,v)&&Number.isFinite(view.point(u,v)[2])),'Las regiones deben caer sobre la superficie de la cara')
  const px=view.px,mouth=view.point(x,y),eye=view.point(ex,ey)
  verificar(Math.abs(eye[2]-mouth[2])<w*1.25/px&&Math.abs(view.point(other,ey)[2]-eye[2])<ew*.7/px,'La guía atraviesa superficies distintas')
  const profile={auto:true,head,body:doc.animations?.some(c=>c.name==='idle')?'idle':'',mouth,eye,
    mouthWidth:w/px,scale:w/px/.048,curve:curve/px,eyeWidth:ew/px,eyeHeight:eh/px,
    eyeDepth:ew*.064/px,lids:true,eyes:guide.eyes??'preserve',teeth:guide.teeth??false}
  const marks={origin:x,eye:{x:ex-x,y:ey,w:ew,h:eh},seam:{y,radius:w/2,curve,bend:800*curve/(w*w)}}
  return {result:{...result,method:'guided',ok:true,confidence:null,issues:[],profile},image:image?diagram(view,marks):undefined}
}
export function detectFace(bytes,{image=false,guide,clean=false,semantic=false,mesh=false}={}){
  const g=geometry(bytes)
  let vista
  const salida=localizar(bytes,g,{image,guide,clean,capturar:v=>{vista=v}})
  const r=salida.result
  if(!r.ok||!r.profile||(!g.map&&!g.color))return salida
  const {profile,segmentation,mask,surface}=segmentar(g,r.profile,{imagen:semantic,ajustar:!guide})
  r.segmentation=segmentation
  r.profile=profile
  if(segmentation.eyes.some(x=>x.covered))r.review=true
  if(image&&vista&&!guide&&!clean&&profile.regions?.mouth.contact){
    const rgb=preview(vista),{px,cols,rows,top,cx}=vista
    const punto=(x,y,color,r=1)=>{
      const a=Math.round(cols*.5+(x-cx)*px),b=Math.round((top-y)*px)
      for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)
        if(i*i+j*j<=r*r&&a+i>=0&&a+i<cols&&b+j>=0&&b+j<rows)rgb.set(color,3*((b+j)*cols+a+i))
    }
    for(const o of profile.regions.eyes)if(!o.covered)for(let i=0;i<480;i++){
      const a=i/240*Math.PI
      punto(o.center[0]+o.width*.5*Math.cos(a),o.center[1]+o.height*.5*Math.sin(a),[64,255,194])
    }
    const c=profile.regions.mouth.contact
    for(let i=0;i<=480;i++){
      const j=Math.min(23,Math.floor(i/20)),f=i/20-j
      punto(profile.mouth[0]+profile.mouthWidth*(i/480-.5),c[j]*(1-f)+c[j+1]*f,[255,207,67],i%240===0?4:1)
    }
    salida.image=png(cols,rows,rgb)
  }
  if(semantic)salida.mask=mask
  if(mesh&&!guide)salida.surface=surface
  return salida
}

function localizar(bytes,g,{image,guide,clean,capturar}){
  const {doc,pos,leer}=g
  const mesh=doc.nodes.find(n=>n.mesh===0),skin=doc.skins?.[mesh?.skin]
  verificar(skin?.inverseBindMatrices!==undefined,'Genera el esqueleto antes de detectar la cara')
  const heads=skin.joints.map(i=>doc.nodes[i].name).filter(n=>/(?:^|[:_.\-]|mixamorig)(?:head|cabeza)$/i.test(n))
  verificar(heads.length===1,'Se necesita un único hueso Head o Cabeza')
  const head=heads[0],index=skin.joints.findIndex(i=>doc.nodes[i].name===head)
  const bind=leer(skin.inverseBindMatrices,'MAT4')
  verificar(bind.length===skin.joints.length*16,'Matrices de enlace no válidas')
  const ref=new Matrix4().fromArray(bind,index*16).invert().elements
  let top=-Infinity,bottom=Infinity
  for(let i=1;i<pos.length;i+=3){top=Math.max(top,pos[i]);bottom=Math.min(bottom,pos[i])}
  const h=top-bottom
  verificar(h>.001&&h<=200&&ref.slice(12).every(Number.isFinite),'Escala del modelo no válida')
  const v=project(g,{cx:ref[12],top,span:.56*h,rows:1000,cols:800})
  const base=(top-ref[13])*v.px
  const {options}=locate(v,{min:30,max:240,start:33,end:clamp(base+68,175,805),floor:ref[14]*v.px-35})
  const choices=options.filter(a=>a.mouth.y<base+95&&a.mouth.y>base-2.35*a.eye.d)
  const chosen=choices[0],issues=[]
  const result={method:'auto',ok:false,confidence:0,issues,texture:!!g.map,vertexColors:!!g.color}
  function identify(a){
    capturar(a)
    const id=createHash('sha256').update(bytes).update(JSON.stringify([a.cols,a.rows,a.top,a.cx,a.px])).digest('hex')
    result.view={id,width:a.cols,height:a.rows,origin:'top-left'}
  }
  // En las caras sin nariz marcada puede faltar la referencia geométrica.
  // Explorar en torno a Head a distintas escalas y exigir un par y una boca.
  function buscarPorVision(){
    if(!g.map&&!g.color)return
    for(const d of [112,62,188,39]){
      const dist=d/v.px
      const fine=project(g,{cx:ref[12],top:ref[13]+2.32*dist,span:4*dist,rows:540,cols:800})
      const t=reconocer(fine)
      if(!t.labios||t.labio<.56||t.par<.54)continue
      const z=[fine.point(400,t.my)[2],...[-1,1].map(s=>fine.point(400+s*t.x,t.y)[2])]
      if(!z.every(Number.isFinite)||Math.max(...z)-Math.min(...z)>.73*dist)continue
      const s=seam(fine,t.my,t.my-78)
      return {fine,e:ocular(fine),s,mode:'closed',score:(t.labio+t.par)*.5,
        strength:t.par,source:'red visual',senal:t}
    }
  }
  function alternativa(){
    const a=consenso(g,v,base,options,ocular)??buscarPorVision()
    if(!a)return
    const {fine:f,score,source}=a
    const {e,s,mode,vision}=fusion(f,a.e,a.s,a.mode,a.senal)
    const width=s.radius*2/f.px
    const perfil={auto:true,head,body:doc.animations?.some(c=>c.name==='idle')?'idle':'',
      eye:f.point(400+e.x,e.y),mouth:f.point(400,s.y),scale:width/.048,mouthWidth:width,
      curve:s.curve/f.px,eyeWidth:e.w/f.px,eyeHeight:e.h/f.px,eyeDepth:e.w*.064/f.px,
      lids:true,eyes:'preserve',teeth:mode==='closed',mode,...(s.height?{mouthHeight:s.height/f.px}:{}),exposedTeeth:!!s.enamel,eyeClosed:!!e.eyeClosed}
    identify(f)
    if(guide)return guided(f,guide,result,head,doc,image)
    return {result:{...result,ok:true,issues:[],strategy:'bilateral',vision,review:mode==='mask',rejected:issues.slice(),
      confidence:Math.round(score*1000)/1000,profile:perfil,
      metrics:{eyes:a.strength,lips:s.score,extent:s.ends,evidence:source}},
      image:image?diagram(f,clean?null:{eye:e,seam:s}):undefined}
  }
  if(!chosen){
    identify(v)
    issues.push('Falta una cara frontal reconocible junto al hueso de la cabeza. Revisa orientación, oclusiones y textura.')
    return alternativa()??(guide?guided(v,guide,result,head,doc,image):{result,image:image?diagram(v):undefined})
  }
  const {nose,eye,mouth,score}=chosen
  const [cx,y]=v.point(eye.x,eye.y),dist=eye.d/v.px
  const fine=project(g,{cx,top:y+.72*dist,span:4*dist,rows:540,cols:800})
  identify(fine)
  const Y=t=>144+(t-eye.y)*200/eye.d
  const primera=ocular(fine),linea=seam(fine,Y(mouth.y),Y(nose.y))
  const zona=regionesEspeciales(fine,primera,linea,Y(nose.y),eye.d)??
    labiosCubiertos(fine,primera,linea,Y(nose.y),eye.d,Y(base))
  const {e,s,mode:modo,vision}=fusion(fine,zona?.e??primera,zona?.s??linea,zona?.mode??'closed')
  result.vision=vision
  if(zona?.height&&!s.enamel)s.height=zona.height
  const contacto=fine.point(400,s.y)
  if(Number.isFinite(s.z))contacto[2]=s.z/fine.px
  const width=s.radius*2/fine.px
  const profile={auto:true,head,body:doc.animations?.some(c=>c.name==='idle')?'idle':'',
    eye:fine.point(400+e.x,e.y),mouth:contacto,scale:width/.048,
    mouthWidth:width,curve:s.curve/fine.px,eyeWidth:e.w/fine.px,eyeHeight:e.h/fine.px,
    eyeDepth:e.w*.064/fine.px,lids:true,eyes:e.eyes,teeth:modo==='closed'&&e.eyes==='preserve',
    mode:modo,...(s.height?{mouthHeight:s.height/fine.px}:{}),exposedTeeth:!!(s.enamel||zona?.exposedTeeth),eyeClosed:!!e.eyeClosed}
  if(eye.score<.35||nose.value<.46)issues.push('No se pudieron confirmar las dos cuencas y la nariz.')
  if(!zona&&modo!=='mask'&&(!(s.score>.16)||Math.min(...s.ends)<40))issues.push('La línea de los labios tiene poco relieve o contraste.')
  if(![...profile.mouth,...profile.eye,s.curve,fine.point(400-e.x,e.y)[2]].every(Number.isFinite)||
     !(s.y-e.y>e.h*.72)||Math.abs(profile.eye[2]-profile.mouth[2])>dist*.75)issues.push('Superficie irregular o fuera de proporción.')
  const onHead=c=>c.eye.d<76||(base-c.eye.y>1.015*c.eye.d&&base-c.mouth.y>.09*c.eye.d&&base-c.eye.y<2.8*c.eye.d)
  if(!zona&&!onHead(chosen))issues.push('Los rasgos no están a la altura esperada sobre el cuello. Revisa los ejes y la pose.')
  // No abrir una segunda boca entre dientes ya pintados o en un bigote.
  if(!zona&&s.y){
    const {lum}=maps(fine)
    const center=lum(400,s.y,13,3)
    const under=lum(400,s.y+14,13,3)
    const above=lum(400,s.y-14,13,3)
    if((center>188&&e.eyes==='procedural')||above>204&&under<above*.74||s.y-Y(nose.y)>120||s.y-e.y>238||eye.d>253)issues.push('La boca parece abierta o cubierta.')
    if((center>under+8&&s.score<.47)||e.h/e.w<.29)issues.push('Hay una posible oclusión entre la nariz y los labios.')
  }
  const rival=choices.find(c=>onHead(c)&&Math.abs(c.eye.y-eye.y)>eye.d*.65&&c.score>=score-.036)
  if(!zona&&rival)issues.push('Se han encontrado dos caras posibles.')
  const confidence=.82*score+.18*clamp((s.score??.42)/.52,0,1)
  if(confidence<.56)issues.push('No se alcanzó el umbral mínimo de coincidencia facial.')
  if(vision.labios&&vision.par>.56&&vision.labio>.54&&[...profile.mouth,...profile.eye,s.curve,fine.point(400-e.x,e.y)[2]].every(Number.isFinite)&&s.y-e.y>e.h*.72&&Math.abs(profile.eye[2]-profile.mouth[2])<=dist*.75){
    result.rejected=issues.splice(0)
  }
  result.ok=!issues.length
  result.confidence=Math.round(confidence*1000)/1000
  result.metrics={eyes:eye.score,nose:nose.value,lips:s.score,extent:s.ends,evidence:zona?.evidence}
  if(result.ok){
    if((g.color||g.map)&&e.eyes==='procedural')profile.eyes='preserve'
    result.review=!vision.ojos||!vision.labios||modo==='mask'
    result.profile=profile
    result.strategy='relief'
  }
  else{
    const doble=alternativa()
    if(doble)return doble
  }
  if(guide)return guided(fine,guide,result,head,doc,image)
  return {result,image:image?diagram(fine,!clean&&Number.isFinite(s.y)?{eye:e,seam:s,nose:Y(nose.y)}:null):undefined}
}
