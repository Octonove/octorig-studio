import * as T from 'three'
import {device,build} from './stage.js'
import {sample,tracksOf} from './scene.js'
import {camera,design,clamp,nice,styles} from './art-design.js'

// En retratos se pueden recortar cascos y plumas. El anclaje facial viaja
// con la matriz de piel de la cabeza, también en personajes caricaturescos.
function faceAt(root){
  let anchor,skin
  root.traverseVisible(o=>{
    if(o.userData.octoluzFace)anchor=o.userData.octoluzFace
    if(o.isSkinnedMesh)skin=o.skeleton
  })
  const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
  if(!valid(anchor?.eye)||!valid(anchor.mouth)||!skin)return null
  const i=skin.bones.findIndex(b=>b.name===anchor.head)
  if(i<0)return null
  const m=new T.Matrix4().multiplyMatrices(skin.bones[i].matrixWorld,skin.boneInverses[i])
  const mouth=new T.Vector3(...anchor.mouth).applyMatrix4(m)
  const eye=new T.Vector3(...anchor.eye).applyMatrix4(m)
  const other=new T.Vector3(2*anchor.mouth[0]-anchor.eye[0],anchor.eye[1],anchor.eye[2]).applyMatrix4(m)
  const width=eye.distanceTo(other)
  if(!Number.isFinite(width)||width<.0005)return null
  const aim=eye.clone().lerp(other,.5).lerp(mouth,.18)
  return {aim:aim.toArray(),landmarks:[eye,other,mouth].map(p=>p.toArray()),width}
}
function trajectory(stage,id,frames){
  const root=stage.nodes.get(id),union=new T.Box3(),path=[]
  if(!root?.visible)throw Error('Selecciona un personaje o una pieza visible')
  for(const frame of frames){
    stage.pose(frame)
    const box=new T.Box3(),p=new T.Vector3()
    root.traverseVisible(o=>{
      if(!o.isMesh||o.name==='Contacto')return
      const count=o.geometry.attributes.position.count
      const step=Math.max(1,Math.floor(count/13000))
      for(let i=0;i<count;i+=step)box.expandByPoint(o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld))
    })
    if(box.isEmpty())throw Error('El sujeto no contiene geometría visible')
    union.union(box)
    const c=box.getCenter(p)
    path.push({face:faceAt(root),x:c.x,z:c.z,top:box.max.y,base:box.min.y})
  }
  const restHeight=path[0].top-path[0].base
  if(restHeight<.01)throw Error('El sujeto debe tener altura medible')
  return {min:union.min.toArray(),max:union.max.toArray(),path,restHeight}
}
const mean=(rows,f)=>rows.reduce((sum,m)=>sum+f(m),0)/rows.length
export function grade(rows,shot){
  const full=shot==='full'
  const height=mean(rows,m=>m.h),peak=Math.max(...rows.map(x=>x.h)),center=mean(rows,m=>m.y)
  const p90=mean(rows,m=>m.p90),distance=mean(rows,m=>m.contrast)
  const danger=rows.some(m=>m.fill<.004||(m.faceMargin!==undefined?m.faceMargin<.08:m.top<.009)||full&&(m.bottom<.009||m.side<.009))
  const penalty=(rows[0].faceMargin!==undefined?0:full?Math.abs(height-.83)*58:Math.abs(mean(rows,m=>m.top)-.075)*70)
    +Math.abs(p90-.73)*55+Math.max(0,.27-distance)*32
    +mean(rows,m=>Math.abs(.5-m.x))*52+mean(rows,m=>m.burn)*84+(danger?35:0)
  const score=Math.round(clamp(100-penalty,0,100))
  return {score,passed:!danger&&score>=68&&p90>.23&&(!full||height>.37),height,peak,center,p90,danger}
}
function surface(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d',{willReadFrequently:true})
}
function evaluate(canvas,stage,dev,id){
  const W=canvas.width,H=canvas.height,photo=surface(W,H),mask=surface(W,H)
  stage.draw()
  photo.drawImage(canvas,0,0)
  const {scene,camera:cam}=stage
  const subject=new Set(),save=[]
  stage.nodes.get(id).traverseVisible(o=>{if(o.name!=='Contacto')subject.add(o)})
  const m=c=>new T.MeshBasicMaterial({color:c,side:T.DoubleSide,toneMapped:false,fog:false})
  const white=m(0xffffff),black=m(0)
  const bg=scene.background,shadows=dev.renderer.shadowMap.enabled
  scene.traverseVisible(o=>{
    if(o.isMesh||o.isPoints||o.isLine){
      save.push([o,o.material])
      o.material=subject.has(o)?white:black
    }
  })
  try{
    scene.background=new T.Color(0)
    dev.renderer.shadowMap.enabled=false
    dev.renderer.render(scene,cam)
    mask.drawImage(canvas,0,0)
  }finally{
    dev.renderer.shadowMap.enabled=shadows
    for(const [o,mat] of save)o.material=mat
    scene.background=bg
    white.dispose();black.dispose()
  }
  const pixels=photo.getImageData(0,0,W,H).data,masks=mask.getImageData(0,0,W,H).data
  let x0=W,y0=H,x1=0,y1=0,burn=0
  const values=[]
  for(let i=0;i<W*H;i++){
    if(masks[i*4]<128)continue
    const x=i%W,y=Math.floor(i/W)
    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
    const k=i*4,v=(pixels[k]*.2126+pixels[k+1]*.7152+pixels[k+2]*.0722)/255
    values.push(v)
    if(v>.975)burn++
  }
  values.sort((a,b)=>a-b)
  const p=q=>nice(values[Math.floor(q*values.length)]??0)
  return {photo:photo.canvas,row:{x:nice((x1+x0+1)/(2*W)),y:nice((y0+y1+1)/(2*H)),h:nice(Math.max(0,y1-y0+1)/H),
    fill:nice(values.length/(W*H)),top:nice(y0/H),bottom:nice((H-y1-1)/H),side:nice(Math.min(x0,W-1-x1)/W),
    p90:p(.9),median:p(.5),contrast:nice(p(.9)-p(.1)),burn:nice(burn/Math.max(1,values.length))}}
}
function sheet(before,after,W,H,frames){
  const ctx=surface(3*W+48,2*H+151)
  ctx.fillStyle='#0f141b';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height)
  ctx.fillStyle='#f6d29c';ctx.font='bold 16px system-ui'
  ctx.fillText('OCTOLUZ     /     ESTUDIO DE PLANO',16,27)
  for(const [i,take] of [before,after].entries()){
    const top=65+i*(H+46)
    ctx.fillStyle='#e2ebf5';ctx.font='14px system-ui'
    ctx.fillText((i?'Selección':'Propuesta inicial')+'    ·    '+styles[take.style].name+'    /    '+take.score+' puntos    /    Exposición ×'+nice(take.settings.ev),16,top-12)
    for(const [j,k] of [0,2,4].entries()){
      const x=16+j*(W+8)
      ctx.drawImage(take.photos[k],x,top)
      ctx.fillStyle='#061221cc';ctx.fillRect(x+8,top+H-29,66,21)
      ctx.fillStyle='#d9ebef';ctx.font='12px monospace';ctx.fillText('F '+frames[k],x+16,top+H-14)
    }
  }
  ctx.fillStyle='#8ba3bb'
  ctx.fillText('Medición sobre la silueta visible del sujeto en cinco instantes del plano',16,ctx.canvas.height-14)
  return ctx.canvas.toDataURL('image/png')
}
export async function direct(base,a){
  const canvas=document.querySelector('canvas'),dev=device(canvas)
  const W=416,H=Math.round(W/a.aspect)
  const proto=await build(base,dev)
  const clip=proto.clips.get(a.subject)?.find(c=>c.name===a.clip)
  if(clip&&a.file&&!a.frames)base.frames=clamp(Math.round(clip.duration*base.fps),1,3600)
  const frames=[0,.25,.5,.75,1].map(t=>Math.round(t*(base.frames-1)))
  const b=trajectory(proto,a.subject,frames)
  proto.dispose()
  const variants=a.style==='auto'?Object.keys(styles):[a.style]
  const tries=[]
  for(const style of variants){
    const set=design(base,a,b,style)
    const stage=await build(set,dev)
    stage.resize(W,H)
    let opts={yaw:a.azimuth,distance:1.04,dx:0,dy:0,ev:set.world.exposure}
    for(let i=0;i<3;i++){
      const scene=camera(structuredClone(set),a,b,opts)
      const tracks=tracksOf(scene).filter(t=>t[0].id==='camera')
      const photos=[],rows=[]
      for(const f of frames){
        stage.pose(f)
        const pose={...scene.camera}
        for(const t of tracks)pose[t[0].channel]=sample(t,f)
        const cam=stage.camera
        cam.position.fromArray(pose.position)
        cam.lookAt(...pose.target);cam.fov=pose.fov;cam.updateProjectionMatrix()
        dev.renderer.toneMappingExposure=scene.world.exposure
        const {photo,row}=evaluate(canvas,stage,dev,a.subject)
        const face=b.path[rows.length].face
        if(a.shot==='portrait'&&face){
          cam.updateMatrixWorld()
          const edge=face.landmarks.map(xyz=>{
            const p=new T.Vector3(...xyz).project(cam)
            return Math.max(Math.abs(p.x),Math.abs(p.y))
          })
          row.faceMargin=nice((1-Math.max(...edge))*.5)
        }
        rows.push({frame:f,...row});photos.push(photo)
      }
      const result=grade(rows,a.shot)
      tries.push({style,settings:{...opts},scene,photos,rows,...result})
      if(result.score>=98&&result.passed)break
      const full=a.shot==='full'
      const top=Math.min(...rows.map(r=>r.top)),bottom=Math.min(...rows.map(r=>r.bottom))
      const limited=full&&(top<.034||bottom<.034)
      const anchored=rows[0].faceMargin!==undefined
      const factor=anchored?(Math.min(...rows.map(r=>r.faceMargin))<.1?1.12:1):limited?1.12:full?clamp(Math.max(result.height/.83,result.peak/.91),.78,1.12):top<.012?1.08:1
      opts={...opts,distance:opts.distance*factor,ev:clamp(opts.ev*(.73/Math.max(.15,result.p90))**1.8,.13,5.5),
        dx:anchored?0:opts.dx+clamp((mean(rows,m=>m.x)-.5)*a.aspect*(full?1.05:.44),-.22,.22),
        dy:anchored?0:opts.dy+clamp(full?(.5-result.center)*.94:(.075-top)*(a.shot==='portrait'?.43:.75),-.12,.12)}
    }
    stage.dispose()
  }
  const best=tries.reduce((p,c)=>(c.passed-p.passed)*101+c.score-p.score>0?c:p)
  const image=sheet(tries[0],best,W,H,frames)
  dev.env.dispose();dev.renderer.dispose()
  return {image,scene:best.scene,report:{style:best.style,score:best.score,passed:best.passed,frames,bounds:b,
    selected:tries.indexOf(best),attempts:tries.map(({scene,photos,...metrics})=>metrics),
    summary:'Se compararon '+tries.length+' tomas. El sujeto ocupa de media un '+Math.round(best.height*100)+' % de la altura. Luminancia P90 de '+nice(best.p90)+'. '+(best.passed?'Se conserva la versión con mejor puntuación válida.':'Revisa el encuadre y los objetos que tapan al sujeto.')}}
}
