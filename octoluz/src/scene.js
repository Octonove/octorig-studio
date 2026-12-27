import { shapes, validateModel, modelHelp } from './model.js'
import { joints, gesture } from './actor.js'

import {validatePhysics,physicsHelp} from './physics.js'
import {validateIK} from './ik.js'
import {validateSequence} from './sequence.js'
export const types = [...shapes, 'actor','glb','group','sun','point','spot']
export const lights = ['sun','point','spot']
export const lenses = ['ACES','AgX','Neutral']
export const moods = {
  puerto: ['#102935','#ffd8bb','#8ad8ff','#7cfff4',3.65,1.05,4.2,1.0],
  ocaso: ['#361c33','#ff9965','#ad98fc','#ffc492',4.6,1.7,4.8,1.15],
  luna: ['#101932','#9cbeff','#5075ff','#b3f7ff',2.4,.74,5,1.05],
  estudio: ['#9aa4b1','#fff6eb','#dae6ff','#ffffff',3.3,1.7,3.8,1.1]
}
export const vector = ['position','rotation','scale','target']
export const defaults = { position:[0,0,0], rotation:[0,0,0], scale:[1,1,1] }
export const paint = {color:'#e49d68', roughness:.36, metalness:.16, emissive:'#000000', glow:0}
const check = (v,msg) => {if (!v) throw Error(msg)}
export const validId = id => typeof id==='string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(id)
function fields(x, list) {
  check(x && typeof x==='object' && !Array.isArray(x),'Se esperaba un objeto')
  for(const key of Object.keys(x)) check(list.includes(key),'Campo desconocido: '+key)
}
const num = (v,min,max,int=false) => check(Number.isFinite(v) && v>=min && v<=max && (!int||Number.isInteger(v)), 'Se esperaba un número entre '+min+' y '+max)
function vec(x,positive=false) {
  check(Array.isArray(x) && x.length===3,'Falta un vector [x,y,z]')
  x.forEach(val=>num(val,positive?.001:-10000,positive?1000:10000))
}
const color = c=>check(typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c),'Se necesita color #rrggbb')
const label = (name,len=80)=>check(typeof name==='string' && name.trim() && name.length<=len && !/[\x00-\x1f]/.test(name),'Nombre inválido')
const props = ['id','name','type','parent','visible','position','rotation','scale']
// GLTFLoader usa los índices como nombres cuando el GLB no los especifica.
export function expressionNames(doc){
  const names=new Set()
  for(const mesh of doc.meshes||[]){
    const labels=mesh.extras?.targetNames
    for(const primitive of mesh.primitives||[]){
      const count=Array.isArray(primitive.targets)?primitive.targets.length:0
      for(let i=0;i<count;i++){
        const name=Array.isArray(labels)&&labels.length===count?labels[i]:String(i)
        if(typeof name==='string'&&name.trim()&&name.length<=160&&name!=='__proto__'&&!/[\x00-\x1f]/.test(name))names.add(name)
      }
    }
  }
  return [...names]
}
export function normalized(input) {
  const x = {name:input.id,visible:true,...structuredClone(defaults),...input}
  if (shapes.includes(x.type)) {
    x.material={...paint,...x.material}
    x.params??={}
    x.modifiers??=[]
  }
  if(lights.includes(x.type)) {
    x.color??='#ffffff'
    x.intensity??=x.type==='sun'?2:30
    x.target??=[0,1,0]
    x.angle??=35
    x.shadow??=false
  }
  return x
}
export function validate(s) {
  fields(s,['format','title','fps','frames','camera','world','objects','keys','physics','ik','voice'])
  if(s.voice!==undefined)check(typeof s.voice==='string'&&/^[\w-]{1,100}\.wav$/i.test(s.voice),'Se requiere un nombre WAV local')
  check(s.format==='octoluz/1','Formato de escena incompatible')
  label(s.title); num(s.fps,1,120,true); num(s.frames,1,3600,true)
  const {world:w,camera:c}=s
  fields(w,['color','exposure','env','fog','tone','bloom'])
  color(w.color); num(w.exposure,.05,8); num(w.env,0,5); num(w.fog,0,.4); num(w.bloom,0,2)
  check(lenses.includes(w.tone),'Curva de color no válida')
  fields(c,['position','target','fov']); vec(c.position);vec(c.target);num(c.fov,8,105)
  check(c.position.some((a,i)=>Math.abs(a-c.target[i])>.001),'La cámara coincide con el objetivo')
  check(Array.isArray(s.objects) && s.objects.length<=256,'Máximo 256 objetos')
  const ids=new Map()
  let shadows=0, lamps=0, actors=0, imports=0
  for (const n of s.objects) {
    check(validId(n.id) && !ids.has(n.id) && !['camera','world'].includes(n.id),'Identificador inválido o duplicado: '+n.id)
    check(types.includes(n.type),'Tipo desconocido: '+n.type)
    ids.set(n.id,n); label(n.name)
    check(typeof n.visible==='boolean','Visibilidad inválida')
    if(n.parent!==undefined) check(validId(n.parent),'Padre inválido')
    vec(n.position);vec(n.rotation);vec(n.scale,true)
    if (shapes.includes(n.type)) {
      fields(n,[...props,'material','params','modifiers','rig'])
      const m=n.material
      fields(m,Object.keys(paint));color(m.color);color(m.emissive)
      num(m.roughness,0,1);num(m.metalness,0,1);num(m.glow,0,25)
      validateModel(n)
    } else if (lights.includes(n.type)) {
      fields(n,[...props,'color','intensity','target','angle','shadow'])
      color(n.color);num(n.intensity,0,5000);vec(n.target);num(n.angle,1,89)
      check(typeof n.shadow==='boolean','Sombras inválidas')
      if(n.shadow) shadows++
      lamps++
    } else if(n.type==='glb') {
      fields(n,[...props,'file','clip','speed','rig','sequence'])
      check(typeof n.file==='string' && /^[\w-]{1,100}\.glb$/i.test(n.file),'Usa el nombre del archivo GLB en la biblioteca')
      if(n.clip!==undefined) label(n.clip,160)
      if(n.speed!==undefined) num(n.speed,.01,8)
      validateSequence(n.sequence,s.frames)
      imports++
    } else {
      fields(n,props)
      if(n.type==='actor') actors++
    }
    if(n.rig!==undefined) {
      fields(n.rig,['count','axis']); num(n.rig.count,2,24,true)
      check(['x','y','z'].includes(n.rig.axis),'El eje debe ser x, y o z')
    }
  }
  check(shadows<=4 && lamps<=16 && actors<=12 && imports<=25,'Máximo 4 sombras, 16 luces, 12 actores y 25 GLB')
  for(const n of s.objects) {
    let v=n, d=0
    while(v.parent) {
      check(++d<=32,'Jerarquía circular o demasiado profunda')
      v=ids.get(v.parent)
      check(v && v.type==='group','El padre debe ser un grupo existente')
    }
  }
  check(Array.isArray(s.keys) && s.keys.length<=12000,'Se admiten hasta 12000 claves')
  const seen=new Set()
  for (const k of s.keys) {
    fields(k,['id','frame','channel','value','bone','ease','name'])
    num(k.frame,0,s.frames,true)
    const n=ids.get(k.id)
    check(n || k.id==='camera' || k.id==='world','Objeto de clave inexistente')
    check(['linear','smooth','step'].includes(k.ease??'smooth'),'Curva inválida')
    if(k.channel==='expression'){
      check(n?.type==='glb'&&!n.rig&&k.bone===undefined&&k.name!=='__proto__','La expresión requiere un GLB con formas faciales')
      label(k.name,160);num(k.value,0,1)
    }else check(k.name===undefined,'Solo una clave de expresión admite name')
    const channels = k.id==='camera'?['position','target','fov']:k.id==='world'?['exposure']:
      lights.includes(n.type)?['position','target','intensity']:['position','rotation','scale']
    check(k.channel==='expression'||channels.includes(k.channel),'Canal no válido: '+k.channel)
    if(k.bone!==undefined) {
      label(k.bone,160)
      check(k.channel==='rotation' && (n?.type==='actor'?joints.includes(k.bone):n?.rig?Array.from({length:n.rig.count},(_,i)=>'J'+i).includes(k.bone):n?.type==='glb'),'Hueso o canal incorrecto')
    }
    if(vector.includes(k.channel)) vec(k.value,k.channel==='scale')
    else if(k.channel==='fov') num(k.value,8,105)
    else if(k.channel==='exposure') num(k.value,.05,8)
    else num(k.value,0,5000)
    const id=keycode(k)
    check(!seen.has(id),'Clave duplicada')
    seen.add(id)
  }
  validatePhysics(s)
  validateIK(s)
  check(JSON.stringify(s).length<=3_000_000,'Escena demasiado grande')
  return s
}
const keycode=k=>JSON.stringify([k.id,k.bone||'',k.channel,k.name||'',k.frame])
export function tracksOf(s) {
  const tracks=new Map()
  for (const k of s.keys) {
    const key=JSON.stringify([k.id,k.bone||'',k.channel,k.name||''])
    if(!tracks.has(key)) tracks.set(key,[])
    tracks.get(key).push(k)
  }
  return [...tracks.values()].map(t=>t.sort((a,b)=>a.frame-b.frame))
}
export function sample(track,frame) {
  if(frame<=track[0].frame) return track[0].value
  const idx=track.findIndex(k=>k.frame>frame)
  if(idx<0) return track.at(-1).value
  const a=track[idx-1],b=track[idx]
  let t=(frame-a.frame)/(b.frame-a.frame)
  if(a.ease==='step') t=0
  else if(a.ease!=='linear') t=t*t*(3-2*t)
  const mix=(v,w)=>v+(w-v)*t
  return Array.isArray(a.value)?a.value.map((v,i)=>mix(v,b.value[i])):mix(a.value,b.value)
}
export function lighting(s,style) {
  check(Object.hasOwn(moods,style),'Estilo desconocido')
  const [color,key,fill,rim,p,q,r,exposure]=moods[style]
  Object.assign(s.world,{color,exposure})
  for(const [id,name,position,tint,intensity,shadow] of [
    ['key','Principal',[-3.4,5,4.3],key,p,true],['fill','Relleno',[4.2,2.3,3],fill,q,false],['rim','Contorno',[1.7,3,-4],rim,r,false]
  ]) {
    const old=s.objects.find(n=>n.id===id)
    const data={id,type:'sun',name,position,color:tint,intensity,shadow}
    if(old) {
      check(old.type==='sun','Identificador reservado por otra pieza: '+id)
      Object.assign(old,data)
    } else s.objects.push(normalized(data))
  }
}
function perform(s,id,style) {
  check(s.objects.find(n=>n.id===id)?.type==='actor' && ['wave','idle','walk'].includes(style),'El gesto requiere un actor nativo')
  s.keys=s.keys.filter(k=>k.id!==id||!k.bone)
  const keys=new Map()
  for(const {bone,frame,rotation} of gesture(style)) {
    const k={id,bone,frame:Math.round(frame*s.frames/96),channel:'rotation',value:rotation,ease:'smooth'}
    keys.set(keycode(k),k)
  }
  s.keys.push(...keys.values())
}
export function fresh(preset='demo') {
  check(['demo','empty'].includes(preset),'Ejemplo desconocido')
  const s={format:'octoluz/1',title:preset==='demo'?'Estación Alba':'Nueva escena',fps:24,frames:96,
    world:{color:'#102935',exposure:1,env:.36,fog:.053,tone:'ACES',bloom:.085},
    camera:{position:[2.78,1.95,6.35],target:[0,1.19,0],fov:32},objects:[],keys:[]}
  const add=(id,name,type,position,extra={})=>s.objects.push(normalized({id,name,type,position,...extra}))
  if(preset==='demo') {
    add('nova','Faro','actor',[0,0,0])
    perform(s,'nova','wave')
    add('base','Plataforma','group',[0,0,0])
    const ring=(id,name,radius,tube,y,glow,color)=>add(id,name,'torus',[0,y,0],{parent:'base',params:{radius,tube},rotation:[0,0,0],material:{color,emissive:color,glow,metalness:.68}})
    add('pod','Cubierta','cylinder',[0,-.116,0],{parent:'base',params:{radius:1.75,height:.23,segments:96},material:{color:'#293e49',metalness:.5,roughness:.42}})
    add('deck','Zócalo','cylinder',[0,-.251,0],{parent:'base',params:{radius:1.82,height:.095,segments:96},material:{color:'#182330',metalness:.54}})
    ring('fiber','Línea de luz',1.748,.016,-.075,2.1,'#52dcd2')
    ring('rimline','Bisel',1.742,.018,-.015,.03,'#8ba3ae')
    ring('guide','Órbita',1.51,.007,.002,.21,'#92c4c6')
    ring('marker','Señal',1.44,.012,.002,.12,'#ef8547')
    add('floor','Suelo','box',[0,-.36,0],{params:{width:80,height:.1,depth:80},material:{color:'#132834',roughness:.64,metalness:.35}})
    add('aura','Aro de plasma','torus',[-1.42,1.55,-3.22],{params:{radius:1.98,tube:.022,segments:96},rotation:[90,24,0],material:{color:'#94dad9',emissive:'#25e0dd',glow:3.2}})
    add('back','Contraluz','point',[-1.2,1.7,-2.8],{color:'#20dcc7',intensity:4})
  }
  lighting(s,'puerto')
  return validate(s)
}
export function change(scene,ops) {
  check(Array.isArray(ops)&&ops.length>0&&ops.length<=512,'Envía de 1 a 512 operaciones')
  let s=structuredClone(scene)
  for(const o of ops) {
    const find=()=>{const n=s.objects.find(x=>x.id===o.id);check(n,'No existe '+o.id);return n}
    if(o.op==='add') s.objects.push(normalized(o.node))
    else if(o.op==='set') {
      const n=find()
      check(o.patch && !Object.hasOwn(o.patch,'id') && !Object.hasOwn(o.patch,'type'),'El identificador y el tipo son fijos')
      for(const [key,val] of Object.entries(o.patch)) {
        check(!['__proto__','prototype','constructor'].includes(key),'Campo rechazado')
        if(['material','params'].includes(key)) n[key]={...n[key],...val}
        else if(val===null && ['parent','rig','clip','sequence'].includes(key)) delete n[key]
        else n[key]=val
      }
    } else if(o.op==='remove') {
      find()
      s.objects=s.objects.filter(n=>n.id!==o.id)
      s.keys=s.keys.filter(k=>k.id!==o.id)
      if(s.ik)s.ik=s.ik.filter(c=>c.id!==o.id)
    } else if(o.op==='expression'){
      fields(o,['op','id','name','frame','value','ease','remove'])
      check(find().type==='glb','Selecciona un GLB para editar expresiones')
      check(o.remove===undefined||typeof o.remove==='boolean','remove debe ser booleano')
      label(o.name,160);num(o.frame,0,s.frames,true)
      const k={id:o.id,channel:'expression',name:o.name,frame:o.frame}
      const index=s.keys.findIndex(old=>keycode(old)===keycode(k))
      if(o.remove)check(index>=0,'No hay clave de esa expresión en este fotograma')
      if(index>=0)s.keys.splice(index,1)
      if(!o.remove)s.keys.push({...k,value:o.value,ease:o.ease??'smooth'})
    } else if(o.op==='key'||o.op==='unkey') {
      const {op,...k}=o
      s.keys=s.keys.filter(old=>keycode(k)!==keycode(old))
      if(op==='key') s.keys.push(k)
    } else if(o.op==='gesture') perform(s,o.id,o.style)
    else if(o.op==='physics')s.physics=structuredClone(o.effects)
    else if(o.op==='ik')s.ik=structuredClone(o.constraints)
    else if(o.op==='light') lighting(s,o.style)
    else if(o.op==='camera'||o.op==='world') s[o.op]={...s[o.op],...o.patch}
    else if(o.op==='voice'){
      if(o.file===null)delete s.voice
      else {check(typeof o.file==='string','Indica WAV o null');s.voice=o.file}
    }
    else if(o.op==='settings') {
      fields(o.patch,['fps','frames','title'])
      s={...s,...o.patch}
    } else if(o.op==='new') s=fresh(o.preset)
    else if(o.op==='load') s=structuredClone(validate(o.scene))
    else throw Error('Operación no admitida: '+o.op)
  }
  return validate(s)
}
export const manual = {
  voice:'{op:"voice",file:"voice.wav"} links a voice from the library to the editor playback and to the video of cinema_render. file:null unlinks it.',
  expression:'The facial shapes of a GLB are in its expressions, in asset_list. Use {op:"expression",id,name,frame,value,ease} with value from 0 to 1 and ease smooth, linear or step. To remove a key send {op:"expression",id,name,frame,remove:true}. With no keys left, the shape follows the clip again.',
  format:'octoluz/1', units:'Metres, Y up. XYZ rotation in degrees. Frame from 0 to frames, inclusive. Bone keys are rotations added to the pose or clip.',
  types, modelHelp, physicsHelp, ik:'ik_inspect and ik_key, offered with all tools, or {op:ik,constraints:[{id,chain,keys}]}', joints, gestures:['wave','idle','walk'], moods:Object.keys(moods),
  instructions:'Read the revision and apply a list of operations. In scenes with groups, parent is the id of a group. Use set to change material and params together. The light recipes use the names key, fill and rim. GLB files are in the library. Use rig only on static meshes. The bones of a chain are J0 to J(count-1).',
  examples:[
    {op:'new',preset:'empty'},{op:'settings',patch:{title:'Prueba',fps:24,frames:96}},
    {op:'add',node:{id:'tower',type:'box',position:[0,1,0],params:{height:2,bevel:.07},material:{color:'#e48347'}}},
    {op:'set',id:'tower',patch:{rig:{axis:'y',count:4},modifiers:[{type:'twist',amount:.4}]}},
    {op:'key',id:'tower',bone:'J1',channel:'rotation',frame:0,value:[0,0,0]},
    {op:'key',id:'tower',bone:'J1',channel:'rotation',frame:48,value:[0,0,45],ease:'smooth'},
    {op:'unkey',id:'tower',bone:'J1',channel:'rotation',frame:48},
    {op:'remove',id:'tower'},{op:'add',node:{type:'actor',id:'hero'}},{op:'gesture',id:'hero',style:'walk'},
    {op:'light',style:'ocaso'},{op:'world',patch:{exposure:1.25,tone:'AgX'}},{op:'camera',patch:{fov:38}},
    {op:'add',node:{id:'obj',type:'glb',file:'modelo.glb',clip:'Wave',speed:1}}
  ],channels:'position, rotation, scale. Lights position, target, intensity. camera position, target, fov. world exposure. ease linear, smooth or step.'
}

