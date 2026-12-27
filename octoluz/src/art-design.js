import {emberPreset} from './physics.js'
import {fresh,normalized,validate} from './scene.js'

// Diseño de plano reproducible. El asistente aporta la intención, los
// parámetros del encargo y opcionalmente las operaciones de escenografía.
export const styles={
  forge:{name:'La forja',bg:'#1d2634',key:'#ffd4a2',fill:'#86abda',rim:'#ff883f',fire:'#ff6926',stone:'#30323b',metal:'#97623b',fog:.078,ev:1.04},
  moon:{name:'El eclipse',bg:'#172334',key:'#acd6ff',fill:'#9b91eb',rim:'#7affff',fire:'#47d9fe',stone:'#242637',metal:'#526c91',fog:.086,ev:.94},
  dawn:{name:'El umbral',bg:'#563f50',key:'#ffbf88',fill:'#8ebce9',rim:'#ffdb9a',fire:'#ffad57',stone:'#473940',metal:'#ac6752',fog:.095,ev:1.09}
}
export const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
export const nice=n=>Math.round(n*10000)/10000
export function interpret(a){
  const words=(a.intent||'').toLowerCase()
  const requested=a.style&&a.style!=='auto'?a.style:
    /hielo|frí[ao]|noche|luna|azul|lunar|moon|ice/.test(words)?'moon':
    /amanecer|atardecer|dawn|alba|ocaso/.test(words)?'dawn':
    /forja|fuego|lava|brasas|forge|volc/.test(words)?'forge':'auto'
  const shot=a.shot||(/retrato|primer plano|rostro/.test(words)?'portrait':/medio|cintura/.test(words)?'medium':'full')
  const movement=a.movement||(/fij[ao]|estátic/.test(words)?'still':/ac[eé]rc|avance/.test(words)?'dolly':'arc')
  return {...a,shot,movement,style:requested,low:/contrapicado|heroic|imponente|épico/.test(words),azimuth:a.azimuth??(/derecha/.test(words)?-18:/frontal/.test(words)?0:14)}
}
export function generateBase(a,scene) {
  if(!a.file)return structuredClone(scene)
  const s=fresh('empty')
  s.fps=a.fps||30;s.frames=a.frames||90
  s.title=(a.title||'Estudio de personaje').slice(0,80)
  s.objects.unshift(normalized({id:a.subject,name:a.title||'Protagonista',type:'glb',file:a.file,...(a.clip?{clip:a.clip}:{})}))
  return validate(s)
}
function scenery(s,c,H,ground,x,z) {
  const scale=H/2.1
  const add=(id,type,position,params,color,extra={})=>{
    const {rotation=[0,0,0],glow=0,metalness=.15,roughness=.54,name=id,parent='decorado'}=extra
    s.objects.push(normalized({id,parent,type,name,position,rotation,params,
      material:{color,roughness,metalness,emissive:glow?color:'#000000',glow}}))
  }
  s.objects.push(normalized({id:'decorado',name:'Escenografía',type:'group',position:[x,ground,z],scale:[scale,scale,scale]}))
  const box=(id,xyz,w,h,d,b,color,extra)=>add(id,'box',xyz,{width:w,height:h,depth:d,bevel:b,segments:2},color,extra)
  const disc=(id,y,r,h,color,extra)=>add(id,'cylinder',[0,y,0],{radius:r,height:h,segments:96},color,extra)
  const ring=(id,xyz,r,t,color,extra)=>add(id,'torus',xyz,{radius:r,tube:t,segments:96},color,extra)
  disc('plaza',-.28,27,.15,c.stone,{name:'Plaza',roughness:.89})
  disc('piedra',-.11,2.24,.21,c.stone,{name:'Piedra de apoyo',metalness:.31,roughness:.46})
  for(const [i,r] of [1.73,1.77,2.2].entries())ring('orla'+i,[0,-.004,0],r,.009,c.metal,{name:'Orla '+i,metalness:.82})
  ring('canal',[0,-.051,0],2.239,.013,c.fire,{glow:1.8})
  for(let i=0;i<20;i++){
    const a=2*Math.PI*i/20
    box('junta'+i,[Math.cos(a)*1.99,-.005,Math.sin(a)*1.99],.38,.006,.02,.001,c.metal,{rotation:[0,-a*180/Math.PI,0],metalness:.58})
  }
  // Arquitectura concéntrica para conservar la profundidad al girar la cámara.
  for(let i=-6;i<=6;i++){
    const theta=i*.255
    const radius=4.8+.16*Math.cos(i*3)
    const h=(i===0?1.1:2.55+.45*Math.abs(i)+.51*Math.sin(7*i))
    const col=(dx,y,dz)=>[Math.sin(theta)*(radius-dz)+dx*Math.cos(theta),y,-Math.cos(theta)*(radius-dz)+dx*Math.sin(theta)]
    const rot=[0,-theta*180/Math.PI,0],tag='pilar'+(i+6)
    box(tag,col(0,h/2-.2,0),.97,h,.86,.06,c.stone,{rotation:rot})
    box(tag+'a',col(0,.35,.08),1.08,1.04,.98,.045,c.stone,{rotation:rot})
    box(tag+'b',col(0,h-.24,0),1.09,.135,1,.028,c.metal,{rotation:rot,metalness:.68})
    if(i!==0){
      box(tag+'c',col(.29,h*.52,.444),.027,h*.61,.018,.006,c.fire,{glow:1.75,rotation:rot})
      box(tag+'d',col(-.29,h*.52,.444),.023,h*.61,.018,.006,c.metal,{rotation:rot})
    }
  }
  for(const side of [-1,1]){
    const id=side<0?'oeste':'este'
    const X=side*2.35
    for(const [i,width] of [.9,.74,.62,.79].entries())
      box(id+i,[X,.14+i*.36,-1.62],width,.37,width,.04,i===3?c.metal:c.stone,{metalness:i===3?.62:.24})
    for(let i=0;i<5;i++){
      const len=.21+.5*Math.abs(Math.sin(i+side))
      box(id+'luz'+i,[X+(i-2)*.107,1.4+len*.5,-1.62],.046,len,.05,.01,c.fire,{glow:2.55})
    }
    s.objects.push(normalized({type:'point',id:id+'fuego',name:'Reflejo '+id,position:[x+X*scale,ground+1.6*scale,z-1.42*scale],color:c.fire,intensity:5.4*scale*scale}))
  }
  for(const [i,r] of [1.66,1.73,1.83].entries())ring('arco'+i,[0,1.48,-3.17],r,i===1?.021:.045,i===1?c.fire:c.metal,{rotation:[90,0,0],glow:i===1?1.9:0,metalness:.65})
}
export function design(base,brief,bounds,style) {
  const s=structuredClone(base),c=styles[style]
  const {min,max,restHeight}=bounds
  const H=Math.max(.02,restHeight)
  const x=(min[0]+max[0])/2,z=(min[2]+max[2])/2,ground=min[1]
  if(brief.file){
    scenery(s,c,H,ground,x,z)
    s.physics=[{...emberPreset,color:c.fire,position:[x,ground+.04*H,z],spread:H*1.25,radius:H*.005}]
  }
  s.keys=s.keys.filter(k=>k.id!=='camera'&&k.id!=='world')
  Object.assign(s.world,{color:c.bg,exposure:c.ev,env:.25,bloom:.044,fog:clamp(c.fog*2.1/H,.001,.35),tone:'ACES'})
  for(const [id,name,delta,color,power]of [
    ['key','Luz principal',[-1.45,2.3,1.68],c.key,4.35],
    ['fill','Rebote',[1.6,1.33,1.1],c.fill,1.45],
    ['rim','Recorte',[.78,1.42,-1.1],c.rim,6.6]]){
    const row=s.objects.find(o=>o.id===id)
    const source={id,type:'sun',name,color,shadow:id==='key',intensity:power,
      position:[x+delta[0]*H,ground+delta[1]*H,z+delta[2]*H],target:[x,ground+.59*H,z]}
    if(row&&row.type!=='sun')throw Error('La receta requiere un sol con identificador '+id)
    if(row)Object.assign(row,source)
    else s.objects.push(normalized(source))
  }
  return s
}
export function camera(s,a,b,opts){
  const {min,max,restHeight:H}=b
  const full=a.shot==='full', portrait=a.shot==='portrait'
  const aspect=a.aspect??16/9
  const fov=portrait?25:full?31:29
  const height=max[1]-min[1]
  const anchor=portrait&&b.path.every(p=>p.face&&p.face.width>H*.01&&p.face.width<H*.32)
  const covering=anchor?clamp(b.path[0].face.width*3.1,.195*H,.72*H):full?Math.max(height,(max[0]-min[0])/aspect):H*(portrait?.35:.68)
  const d=covering/(2*Math.tan(fov*Math.PI/360)*.86)*opts.distance
  const yaw=opts.yaw
  const sweep=a.movement==='arc'?11:0
  const centerX=(min[0]+max[0])/2
  const centerY=full?(min[1]+max[1])/2:min[1]+H*(portrait?.849:.706)
  const centerZ=(min[2]+max[2])/2
  const keys=[]
  const xyz=[]
  const amount=a.movement==='dolly'?.085:a.movement==='arc'?.024:0
  const times=a.movement==='still'?[0]:[0,.25,.5,.75,1]
  for(const t of times){
    const f=Math.round(t*s.frames),offset=t*2-1
    if(keys.at(-1)?.frame===f)continue
    const az=(yaw+offset*sweep)*Math.PI/180
    const range=d*(1-amount*offset)
    const follow=b.path[Math.round(t*(b.path.length-1))]
    const followZ=full?.52:.94
    const target=anchor?follow.face.aim:[(full?centerX:follow.x)+H*opts.dx,centerY+H*opts.dy+(full?0:follow.top-b.path[0].top),centerZ*(1-followZ)+follow.z*followZ]
    const position=[target[0]+range*Math.sin(az),target[1]+range*(a.low?-.12:full?.053:portrait?.021:.008),target[2]+range*Math.cos(az)]
    xyz.push({position:position.map(nice),target:target.map(nice),fov})
    if(times.length>1)for(const ch of ['position','target'])keys.push({id:'camera',channel:ch,value:xyz.at(-1)[ch],frame:f,ease:'linear'})
  }
  s.camera=xyz[0]
  s.keys=s.keys.filter(k=>k.id!=='camera').concat(keys)
  s.world.exposure=nice(opts.ev)
  return validate(s)
}

