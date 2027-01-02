// SPDX-License-Identifier: MIT
// Metros en el sistema del suelo móvil. +Y arriba, +Z al frente.
import {Vector3, Euler, Quaternion} from 'three'
import {BVHLoader} from 'three/addons/loaders/BVHLoader.js'
import {bake, esqueletoNativo} from './motion.js'
import {unpack, check, makeWriter} from './motion-glb.js'
import {choreography} from './motion-curves.js'

const pi=Math.PI, clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n))
const ramp=x=>{x=clamp(x);return x*x*(3-2*x)}
const step=(x,a,b)=>ramp((x-a)/(b-a))
const V=a=>new Vector3(...a)
const round=x=>Math.round(x*1e5)/1e5
const vec=v=>v.toArray().map(round)
export const roles=['lookout','port','starboard']

// El BVH aporta la actuación del torso y el balanceo. No arrastra el suelo del estudio.
export function capture(text){
  check(typeof text==='string' && text.length<=8*1024*1024 && /^\s*HIERARCHY\s+ROOT\b/.test(text),'Invalid BVH header')
  const count=Number(text.match(/Frames:\s*(\d+)/)?.[1])
  const joints=(text.match(/\b(JOINT|ROOT)\s+/g)||[]).length
  check(count>=2 && count<=18000 && joints<=256 && joints*count<=450000 &&
    /Frame Time:\s*[\d.]+/.test(text) && text.split(/\r?\n/).filter(s=>s.trim()).length>=count+6,'Invalid BVH dimensions')
  const lines=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const motion=lines.indexOf('MOTION')
  check(motion>0 && lines.length===motion+3+count && /^Frames:\s+\d+$/.test(lines[motion+1]) &&
    /^Frame Time:\s+[\d.eE+-]+$/.test(lines[motion+2]),'Malformed BVH motion block')
  const width=lines.slice(0,motion).reduce((n,l)=>n+(l.startsWith('CHANNELS ')?Number(l.split(/\s+/)[1]):0),0)
  check(width>=3 && width<=6*joints && lines.slice(motion+3).every(l=>{
    const row=l.split(/\s+/)
    return row.length===width && row.every(x=>Number.isFinite(Number(x)))
  }),'Malformed BVH samples')
  const {clip}=new BVHLoader().parse(text)
  check(clip.duration>0 && Number.isFinite(clip.duration),'Invalid BVH timing')
  const tracks=['spine','leftarm','rightarm'].map(key=>{
    const tr=clip.tracks.find(t=>t.name.toLowerCase().replace(/[_: -]/g,'').endsWith(key+'.quaternion'))
    if(!tr)return null
    check(tr.times.length===count && tr.values.every(Number.isFinite),'Broken BVH rotation')
    const sample=tr.createInterpolant(),base=new Quaternion().fromArray(tr.values).invert()
    return u=>{
      const v=new Quaternion().fromArray(sample.evaluate(clamp(u)*clip.duration)).multiply(base)
      return clamp(new Euler().setFromQuaternion(v,'YXZ').x,-1.15,1.15)
    }
  })
  check(tracks.some(Boolean),'Expected a Spine, LeftArm or RightArm joint in BVH')
  return u=>tracks.map(fn=>fn?fn(u):0)
}

// La articulación intermedia queda en el plano definido por el polo.
function bend(a,b,pole,l1,l2){
  const n=V(b).sub(V(a)),d=n.length()
  check(d>1e-5 && d<=(l1+l2)+1e-4 && d>Math.abs(l1-l2),'Unreachable joint')
  n.normalize()
  const p=V(pole)
  p.addScaledVector(n,-p.dot(n)).normalize()
  const x=(l1*l1-l2*l2+d*d)/(2*d)
  return vec(V(a).addScaledVector(n,x).addScaledVector(p,Math.sqrt(Math.max(0,l1*l1-x*x))))
}

function stride(u,side){
  // Pasos alternos, con apoyo doble en salida y parada.
  let z=0,y=0,contact=true
  for(let n=side;n<=10;n+=2){
    const v=clamp((u-n)/1.18),target=Math.min(n+1,10)*.34
    z+=(target-z)*ramp(v)
    if(v>0&&v<1){y=.132*Math.sin(pi*v)**2;contact=false}
  }
  return {z,y,contact}
}

function actorFrame(actor,t,alarm,impact,deck,clips){
  const lead=actor.role==='lookout',sign=actor.role==='port'?-1:1
  const u=lead?0:clamp((t-alarm-actor.delay)/.26,0,11.18)
  const run=step(u,0,1.55)*(1-step(u,9.3,11.18))
  const phase=u*pi,raise=1-step(t,alarm-.91,alarm-.19)
  const dodge=t-impact-actor.delay*.55
  const duck=step(dodge,-.23,.25)*(1-step(dodge,.76,1.65))
  const react=step(t,alarm-.96,alarm-.58)*(1-step(t,alarm+.08,alarm+.66))
  const feet=[0,1].map(i=>stride(u,i)),z=(feet[0].z+feet[1].z)/2
  const cycle=(u/2)%1
  const gait=clips.run?.(cycle).map(x=>x*Math.sin(pi*cycle)**2)??[0,0,0]
  const evade=clips.dodge?.(clamp((dodge+.23)/1.88))??[0,0,0]
  const flex=lead?0:run*(gait[0]*.19+.13)
  const lean=flex+.44*duck+.13*evade[0]*duck+.055*react
  const x=-.085*sign*duck-.24*deck.roll+.022*Math.sin(phase)*run
  const h=.882-.253*duck-.039*run-.026*run*Math.cos(2*phase)+.006*Math.sin(3*t+actor.delay)
  const hip=[x,h,z]
  const chest=[x-.25*deck.roll,h+.427*Math.cos(lean),z+.427*Math.sin(lean)]
  const head=[chest[0]-.06*deck.roll,chest[1]+.258*Math.cos(lean),chest[2]+.258*Math.sin(lean)]
  const gaze=lead ? .26*Math.sin(t*1.52)*raise-.6*react+.21*duck:sign*(-.32+.26*run+.58*duck)
  const gear=lead?[head[0]+.24*Math.sin(gaze),head[1]+.025-.39*(1-raise),head[2]+.254*Math.cos(gaze)+.044*(1-raise)]:null
  const knees=[],elbows=[],hands=[],anchors=[]
  for(let i=0;i<2;i++){
    const s=i?-1:1
    const ankle=[s*.17,.083+feet[i].y,feet[i].z]
    anchors.push(ankle)
    knees.push(bend([x+s*.117,h,z],ankle,[s*.22,0,1],.466,.468))
    const swing=run*(.213*Math.cos(phase)*s+.065*gait[i+1])+.065*duck*evade[i+1]
    const shoulder=[chest[0]+s*.205,chest[1],chest[2]]
    const hand=lead?[gear[0]+s*.114*Math.cos(gaze),gear[1]-.061,gear[2]-s*.114*Math.sin(gaze)]:
      [shoulder[0]+s*(.062+.065*duck),chest[1]-.49+.195*run+.305*duck+.13*swing,chest[2]+.076+swing+.18*duck]
    hands.push(hand)
    elbows.push(bend(shoulder,hand,[s*.56,-1,-.8],.317,.31))
  }
  return {hip,chest,head,feet:anchors,support:feet.map(f=>f.contact),knees,elbows,hands,gear,gaze,lean,duck,run,react}
}
export function crewScore({fps=24,alarm=3,sea=.84,run,dodge}={}){
  check(Number.isInteger(fps)&&fps>=24&&fps<=60 && Number.isFinite(alarm)&&alarm>=2.6&&alarm<=3.5 &&
    Number.isFinite(sea)&&sea>=0&&sea<=1,'Expected 24–60 fps, alarm 2.6–3.5 s, sea 0–1')
  const impact=alarm+3.68,duration=12,deck=[],events=[{type:'bell',t:alarm},{type:'wave',t:impact}]
  const actors=roles.map((role,i)=>({role,origin:[[0,0,1.42],[-1.08,0,-3.35],[1.06,0,-3.81]][i],delay:[0,.16,.47][i],frames:[]}))
  const springs=actors.map(()=>({x:0,v:0}))
  for(let k=0;k<=fps*duration;k++){
    const t=k/fps,age=Math.max(0,t-impact+.15)
    const swell=Math.sin(4.5*age)*Math.exp(-1.28*age)
    const motion={roll:sea*(.055*Math.sin(2.4*t)+.21*swell),pitch:sea*.036*Math.sin(1.7*t),
      heave:sea*(.103*Math.sin(1.55*t)+.23*swell),yaw:sea*.39*step(t,1.7,7.44)}
    deck.push(motion)
    actors.forEach((a,i)=>{
      const f=actorFrame(a,t,alarm,impact,motion,{run,dodge})
      const goal=sea*(.18*Math.sin(t*6+i)+.08*Math.sin(13*t))+.48*f.run+.4*f.duck+motion.roll
      const spring=springs[i]
      spring.v+=(95*(goal-spring.x)-9*spring.v)/fps
      spring.x+=spring.v/fps
      f.scarf=spring.x
      if(k)f.support.forEach((on,j)=>{
        if(on&&!a.frames[k-1].support[j])events.push({type:'boot',role:a.role,t})
      })
      a.frames.push(f)
    })
  }
  const shots=[{t:0,eye:[6.1,4.1,9.8],end:[4.1,2.8,7.3],target:[0,1.47,0],fov:43},
    {t:alarm-1.42,eye:[-.89,1.69,3.1],end:[-.48,1.55,2.83],target:[0,1.46,1.5],fov:39},
    {t:alarm+.51,eye:[-1.11,1.34,.73],end:[-1.94,1.36,2.9],target:[0,1,-1.18],fov:49},
    {t:impact-.52,eye:[.82,1.39,4.67],end:[.21,1.44,4.24],target:[0,1.02,.52],fov:45},
    {t:impact+1.59,eye:[-.66,2.45,5.75],end:[-8,5.63,10.4],target:[0,1.19,.54],fov:45}]
  return {format:'octorig-crew/1',fps,duration,alarm,impact,sea,deck,actors,shots,events:events.sort((a,b)=>a.t-b.t)}
}
export const serialize=score=>JSON.stringify(score,(_,v)=>typeof v==='number'?round(v):v)

export function crewClip(bytes,score,role){
  const actor=score.actors.find(a=>a.role===role)
  check(actor,'Unknown role')
  const asset=unpack(bytes),doc=asset.doc,rig=esqueletoNativo(doc)
  const scene=doc.scenes?.[doc.scene??0],name='crew-'+role
  check(scene?.nodes?.length&&!doc.animations?.some(a=>a.name?.startsWith('crew-')),'Use a fresh native rig with a scene')
  const platform=doc.nodes.push({name:'Moving deck',children:scene.nodes.slice()})-1
  scene.nodes=[platform]
  const writer=makeWriter(asset)
  const factor=1.113/.932
  const clip=bake(rig,name,score.fps,writer,score.duration,t=>{
    const k=Math.round(t*score.fps),f=actor.frames[k]
    const m=choreography('idle',t%3)
    m.root=f.hip.map((v,i)=>factor*v-(i===1?1.113:0))
    m.hips=[0,0,-score.deck[k].roll*25]
    m.torso=[f.lean*57.3,0,-score.deck[k].roll*30]
    m.look=[-f.lean*39,f.gaze*57.3,0]
    for(let i=0;i<2;i++){
      const p=f.feet[i]
      m.feet[i]={p:[0,(p[1]-.083)*factor,p[2]*factor],pitch:0}
      m.hands[i].anclaCarga=V(f.hands[i]).multiplyScalar(rig.scale*factor)
      m.hands[i].curl=f.gear ? .82 : .38
      m.hands[i].pole=[i?-.7:.7,-.48,-1]
    }
    return m
  },times=>{
    const rotations=[],translations=[]
    for(const [k] of times.entries()){
      const {pitch,yaw,roll,heave}=score.deck[k],q=new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'))
      const p=V(actor.origin).applyQuaternion(q)
      p.y+=heave
      rotations.push(...q.toArray())
      translations.push(...p.multiplyScalar(factor*rig.scale).toArray())
    }
    return [{node:platform,path:'rotation',values:rotations},{node:platform,path:'translation',values:translations}]
  })
  return {glb:writer.finish(),clip}
}
