import {AnimationClip,AnimationMixer} from 'three'

const check=(condition,text)=>{if(!condition)throw Error('Secuencia · '+text)}
const inRange=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
const fields=['clip','start','fade','speed','offset','loop']

export function validateSequence(sequence,frames,clips){
  if(sequence===undefined)return
  check(Array.isArray(sequence)&&sequence.length>0&&sequence.length<=64,'Usa entre 1 y 64 tramos')
  let prev=-1,end=0
  for(const [i,item] of sequence.entries()){
    check(item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).every(k=>fields.includes(k)),'Tramo incorrecto')
    const {clip,start,fade=0,speed=1,offset=0,loop=true}=item
    check(typeof clip==='string'&&clip.trim()&&clip.length<=160&&!/[\x00-\x1f]/.test(clip),'Nombre de clip inválido')
    if(clips){
      check(clips.includes(clip),'Clip ausente: '+clip)
      check(clips.indexOf(clip)===clips.lastIndexOf(clip),'El GLB tiene varios clips llamados '+clip+'. Asigna un nombre distinto a cada uno.')
    }
    check(Number.isInteger(start)&&start>prev&&start<=frames,'Ordena los inicios en fotogramas distintos dentro de la escena')
    check(i!==0||(start===0&&fade===0),'El primer tramo debe comenzar en 0 sin fundido')
    check(Number.isInteger(fade)&&fade>=0&&start+fade<=frames,'El fundido debe terminar dentro de la escena')
    check(start>=end,'Espera al final del fundido anterior para iniciar otro clip')
    check(inRange(speed,.01,8),'Velocidad entre 0,01 y 8')
    check(inRange(offset,0,3600),'Entrada del clip entre 0 y 3600 segundos')
    check(typeof loop==='boolean','Repetir debe ser verdadero o falso')
    prev=start;end=start+fade
  }
}

// Las acciones quedan pausadas. Cada muestra calcula su tiempo absoluto y
// su peso sin depender de cuánto tiempo haya transcurrido desde la anterior.
export function createSequence(root,clips,node,{fps,frames}){
  const {sequence}=node
  validateSequence(sequence,frames,clips.map(c=>c.name))
  const mixer=new AnimationMixer(root)
  const cache=new Map()
  let last
  const slots=sequence.map(item=>{
    const source=clips.find(c=>c.name===item.clip)
    // Dos tramos contiguos pueden fundir fases distintas del mismo clip.
    // Compartimos los tracks y reservamos como máximo dos acciones por clip.
    if(!cache.has(source))cache.set(source,[])
    const list=cache.get(source)
    let action=list.find(x=>x!==last)
    if(!action){
      const clip=list.length?new AnimationClip(source.name,source.duration,source.tracks,source.blendMode):source
      action=mixer.clipAction(clip)
      action.paused=true
      action.setEffectiveWeight(0).play()
      list.push(action)
    }
    last=action
    return {...item,action,duration:source.duration}
  })
  const actions=Array.from(cache.values()).flat()
  function sample(slot,frame,weight){
    const {action,duration,start,speed=node.speed??1,offset=0,loop=true}=slot
    const seconds=offset+Math.max(0,frame-start)*speed/fps
    action.time=duration>0?(loop?seconds%duration:Math.min(seconds,duration)):0
    action.setEffectiveWeight(weight)
  }
  return frame=>{
    for(const action of actions)action.setEffectiveWeight(0)
    const i=Math.max(0,slots.findLastIndex(slot=>slot.start<=frame))
    const slot=slots[i]
    let weight=1
    if(i>0&&slot.fade&&frame<slot.start+slot.fade){
      const t=(frame-slot.start)/slot.fade
      weight=t*t*(3-2*t)
      sample(slots[i-1],frame,1-weight)
    }
    sample(slot,frame,weight)
    mixer.update(0)
  }
}
