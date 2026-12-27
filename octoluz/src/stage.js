import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { createActor } from './actor.js'
import { bindChain } from './rig.js'
import { geometry,shapes } from './model.js'
import { tracksOf,sample,lights } from './scene.js'

import {createIK} from './ik.js'
import {createSequence} from './sequence.js'
import {createPhysics} from './physics.js'
const rad=T.MathUtils.degToRad
function angles(o,v) {o.rotation.set(...v.map(rad),'XYZ')}
function apply(o,channel,v) {
  if(channel==='rotation') angles(o,v)
  else if(channel==='position'||channel==='scale') o[channel].fromArray(v)
  else if(channel==='target') o.target?.position.fromArray(v)
  else o[channel]=v
}
const looks={ACES:T.ACESFilmicToneMapping,AgX:T.AgXToneMapping,Neutral:T.NeutralToneMapping}
export function device(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const room=new RoomEnvironment()
  const pmrem=new T.PMREMGenerator(renderer)
  const env=pmrem.fromScene(room,.04,.1,100,{size:128})
  room.dispose(); pmrem.dispose()
  return {renderer,env}
}
async function imported(node) {
  const manager=new T.LoadingManager()
  manager.setURLModifier(url=>{if(!url.startsWith('blob:'))throw Error('Recurso externo bloqueado');return url})
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  const url='/asset/'+encodeURIComponent(node.file)
  const r=await fetch(url)
  if(!r.ok) throw Error('No se puede cargar '+node.file)
  const part=r.headers.get('X-Octoluz-Chunk')
  if(!part)return loader.parseAsync(await r.arrayBuffer(),'')
  const size=Number(r.headers.get('X-Octoluz-Size'))
  if(!Number.isSafeInteger(size)||size<=0||size>192*1024*1024)throw Error('Tamaño de GLB no válido')
  const bytes=new Uint8Array(size)
  let response=r
  for(let offset=0;offset<size;){
    const block=new Uint8Array(await response.arrayBuffer())
    if(!response.ok||!block.length||block.length>size-offset)throw Error('Segmento de GLB no válido')
    bytes.set(block,offset)
    offset+=block.length
    if(offset<size)response=await fetch(url+'?part='+encodeURIComponent(part)+'&start='+offset)
  }
  return loader.parseAsync(bytes.buffer,'')
}
function lamp(n) {
  const light=n.type==='point'?new T.PointLight():n.type==='spot'?new T.SpotLight():new T.DirectionalLight()
  light.color.set(n.color)
  light.intensity=n.intensity
  light.castShadow=n.shadow
  if(light.isSpotLight) {light.angle=rad(n.angle);light.penumbra=.55}
  if(light.target) light.target.position.fromArray(n.target)
  if(n.shadow) {
    const shadow=light.shadow
    shadow.mapSize.setScalar(light.isPointLight?512:1536)
    shadow.normalBias=.012; shadow.bias=-.00015;shadow.radius=3
    if(light.isDirectionalLight) {
      Object.assign(shadow.camera,{left:-4.7,right:4.7,bottom:-4.7,top:4.7,near:.01,far:40})
      shadow.camera.updateProjectionMatrix()
    }
  }
  return light
}
// Cada forma puede controlar varias primitivas. El índice local puede
// variar entre mallas. Se guarda el valor de cada una antes del reemplazo.
function expressionControls(nodes){
  const bindings=new Map()
  const preview=[]
  const overrides=[]
  for(const [id,root] of nodes){
    const table=new Map()
    root.traverse(child=>{
      const weights=child.morphTargetInfluences
      if(!weights?.length)return
      for(const [name,index] of Object.entries(child.morphTargetDictionary||{})){
        if(!name.trim()||name.length>160||/[\x00-\x1f]/.test(name)||!Number.isInteger(index)||index<0||index>=weights.length)continue
        if(!table.has(name))table.set(name,[])
        table.get(name).push({weights,index})
      }
    })
    if(table.size)bindings.set(id,table)
  }
  function get(id,name){
    const parts=bindings.get(id)?.get(name)
    if(!parts)throw Error('Expresión ausente en '+id+': '+name)
    return parts
  }
  function restore(list){
    for(const {weights,index,value} of list)weights[index]=value
    list.length=0
  }
  function set(id,name,value,list){
    for(const {weights,index} of get(id,name)){
      list.push({weights,index,value:weights[index]})
      weights[index]=value
    }
  }
  return {
    names:id=>[...(bindings.get(id)?.keys()||[])],
    value(id,name){const {weights,index}=get(id,name)[0];return weights[index]},
    preview(id,name,value){
      restore(preview)
      if(!Number.isFinite(value)||value<0||value>1)throw Error('Usa un valor de 0 a 1')
      set(id,name,value,preview)
    },
    clear(){restore(preview)},
    reset(){restore(preview);restore(overrides)},
    apply(id,name,value){set(id,name,value,overrides)}
  }
}
export async function build(s,dev) {
  const {renderer,env}=dev
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(s.camera.fov,1,.025,800)
  const world=s.world
  scene.background=new T.Color(world.color)
  scene.environment=env.texture
  scene.environmentIntensity=world.env
  if(world.fog>0) scene.fog=new T.FogExp2(world.color,world.fog)
  const content=new T.Group()
  scene.add(content)
  const nodes=new Map(),bones=new Map(),mixers=[],clips=new Map(),rest=new Map()
  const tracks=tracksOf(s)
  for(const n of s.objects) {
    const o=lights.includes(n.type)?lamp(n):new T.Group()
    if(shapes.includes(n.type)) {
      const {glow,...m}=n.material
      const mesh=new T.Mesh(geometry(n),new T.MeshStandardMaterial({...m,emissiveIntensity:glow,side:T.DoubleSide}))
      o.add(mesh)
    }
    if(n.type==='actor') o.add(createActor())
    if(n.type==='glb') {
      const gltf=await imported(n)
      o.add(gltf.scene)
      const list=gltf.animations
      clips.set(n.id,list.map(c=>({name:c.name,duration:c.duration})))
      if(n.sequence)mixers.push(createSequence(gltf.scene,list,n,s))
      else if(n.clip) {
        const clip=list.find(c=>c.name===n.clip)
        if(!clip) throw Error('Clip ausente: '+n.clip)
        const mixer=new T.AnimationMixer(gltf.scene)
        mixer.clipAction(clip).play()
        mixers.push(frame=>mixer.setTime(frame*(n.speed??1)/s.fps))
      }
    }
    if(n.rig) bindChain(o,n.rig)
    const members=new Map()
    o.traverse(child=>{
      if(child.isBone) {
        members.set(child.name,child)
        rest.set(child,child.quaternion.clone())
      }
      if(child.isMesh) {
        child.castShadow=child.receiveShadow=true
        if(child.isSkinnedMesh) child.frustumCulled=false
      }
    })
    bones.set(n.id,members)
    o.name=n.id
    o.visible=n.visible
    o.position.fromArray(n.position);angles(o,n.rotation);o.scale.fromArray(n.scale)
    nodes.set(n.id,o)
  }
  const expressions=expressionControls(nodes)
  for(const [key] of tracks)if(key.channel==='expression')expressions.value(key.id,key.name)
  for(const n of s.objects) {
    const o=nodes.get(n.id)
    const container=nodes.get(n.parent)||content
    container.add(o)
    if(o.target) container.add(o.target)
  }
  // Las suelas de Faro están a 0,162 m del tobillo. Compensamos la
  // altura a cada instante de la marcha sin trasladar el objeto del autor.
  const feet=[]
  for(const n of s.objects.filter(n=>n.type==='actor')){
    const root=nodes.get(n.id)
    const skeleton=bones.get(n.id)
    const soles=['PieI','PieD'].map(name=>skeleton.get(name))
    const marks=soles.map(()=>{
      const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{opacity:{value:1}},
        vertexShader:'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 p; uniform float opacity; void main(){float a=1.-smoothstep(.2,1.,length(p)); gl_FragColor=vec4(.001,.003,.006,opacity*a*.82);}'})
      const shadow=new T.Mesh(new T.PlaneGeometry(.76,.92),mat)
      shadow.rotation.x=-Math.PI/2
      shadow.name='Contacto'
      root.add(shadow)
      return shadow
    })
    feet.push({root,soles,marks,walking:s.keys.some(k=>k.id===n.id && k.bone?.startsWith('Muslo'))})
  }
  const deltas=new T.Quaternion(),euler=new T.Euler()
  const keyedBones=tracks.filter(t=>t[0].bone).map(t=>{
    const b=bones.get(t[0].id).get(t[0].bone)
    if(!b)throw Error('No existe el hueso '+t[0].bone+' en '+t[0].id)
    return b
  })
  let last=0
  const ik=createIK({nodes,bones,document:s})
  const physics=createPhysics({scene,nodes,bones,document:s,evaluateBase:f=>poseBase(f,false)})
  function pose(frame,updateCamera=true) {
    const target=poseBase(frame,updateCamera)
    physics.pose(frame)
    return target
  }
  function poseBase(frame,updateCamera=true) {
    ik.reset()
    // El mezclador puede omitir escrituras cuando se repite el fotograma.
    expressions.reset()
    last=frame
    for(const bone of keyedBones) bone.quaternion.copy(rest.get(bone))
    for(const sampleClip of mixers)sampleClip(frame)
    // El mezclador omite escrituras si dos muestras tienen el mismo valor.
    // Conservamos la base anterior al delta, incluso durante una pausa.
    for(const bone of keyedBones)rest.get(bone).copy(bone.quaternion)
    let target=s.camera.target
    if(updateCamera) {
      camera.position.fromArray(s.camera.position)
      camera.fov=s.camera.fov
    }
    renderer.toneMapping=looks[world.tone]
    renderer.toneMappingExposure=world.exposure
    for(const t of tracks) {
      const k=t[0],value=sample(t,frame)
      if(k.id==='camera') {
        if(!updateCamera)continue
        if(k.channel==='target') target=value
        else apply(camera,k.channel,value)
      } else if(k.id==='world') renderer.toneMappingExposure=value
      else if(k.channel==='expression') expressions.apply(k.id,k.name,value)
      else if(k.bone) {
        const bone=bones.get(k.id).get(k.bone)
        euler.set(...value.map(rad),'XYZ')
        bone.quaternion.multiply(deltas.setFromEuler(euler))
      } else apply(nodes.get(k.id),k.channel,value)
    }
    if(updateCamera) {
      camera.lookAt(...target)
      camera.updateProjectionMatrix()
    }
    for(const {root,soles,marks,walking} of feet) {
      const body=root.children[0]
      body.position.y=0
      root.updateWorldMatrix(true,true)
      const inverse=root.matrixWorld.clone().invert()
      const places=soles.map(b=>new T.Vector3(0,-.162,.073).applyMatrix4(b.matrixWorld).applyMatrix4(inverse))
      if(walking) body.position.y=-Math.min(...places.map(v=>v.y))
      marks.forEach((plane,i)=>{
        const p=places[i]
        plane.position.set(p.x,.002,p.z)
        plane.material.uniforms.opacity.value=T.MathUtils.clamp(1-(p.y+body.position.y)*6,0,1)
      })
    }
    scene.updateMatrixWorld(true)
    ik.pose(frame)
    return target
  }
  let composer,bloom,output
  if(world.bloom>0 && renderer.extensions.has('EXT_color_buffer_float')) {
    const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:4})
    composer=new EffectComposer(renderer,target)
    composer.addPass(new RenderPass(scene,camera))
    bloom=new UnrealBloomPass(new T.Vector2(1,1),world.bloom,.39,1.16)
    composer.addPass(bloom)
    output=new OutputPass()
    composer.addPass(output)
  }
  function draw() {
    if(composer) composer.render()
    else renderer.render(scene,camera)
  }
  function resize(w,h) {
    renderer.setSize(w,h,false);composer?.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  function dispose() {
    physics.dispose()
    composer?.dispose();bloom?.dispose();output?.dispose()
    const seen=new Set()
    function release(v) {
      if(!v||seen.has(v))return
      seen.add(v);v.dispose?.()
      if(v.isTexture && v.image?.close) v.image.close()
    }
    content.traverse(o=>{
      release(o.geometry);release(o.skeleton);release(o.shadow)
      for(const m of Array.isArray(o.material)?o.material:[o.material]) if(m) {
        for(const v of Object.values(m))if(v?.isTexture)release(v)
        release(m)
      }
    })
  }
  // Horneado a la frecuencia de la escena. El UUID evita mezclar huesos
  // homónimos cuando dos actores comparten una toma.
  async function glb() {
    const at=last,anim=[]
    const series=[]
    const include=(obj,prop)=>{
      series.push({obj,prop,values:[],size:prop==='quaternion'?4:prop==='morphTargetInfluences'?obj[prop].length:3})
    }
    for(const n of s.objects) {
      const obj=nodes.get(n.id)
      if(!obj.visible||obj.isLight)continue
      for(const prop of ['position','quaternion','scale']) include(obj,prop)
      if(n.type==='actor')include(obj.children[0],'position')
      obj.traverse(child=>{
        if(child===obj)return
        if(child.isBone||n.clip||n.sequence) {
          include(child,'quaternion')
          if(n.clip||n.sequence) {include(child,'position'); include(child,'scale')}
        }
        if(child.morphTargetInfluences?.length) include(child,'morphTargetInfluences')
      })
    }
    if(series.length*(s.frames+1)>2000000) throw Error('Toma demasiado grande para hornear. Acorta la animación.')
    const times=[]
    for(let f=0;f<=s.frames;f++) {
      poseBase(f,false);times.push(f/s.fps)
      for(const a of series) {
        const v=a.obj[a.prop]
        a.values.push(...(v.toArray?v.toArray():v))
      }
    }
    for(const a of series) {
      if(!a.values.some((v,i)=>Math.abs(v-a.values[i%a.size])>.000001)) continue
      const Track=a.size===4 && a.prop==='quaternion'?T.QuaternionKeyframeTrack:a.prop==='morphTargetInfluences'?T.NumberKeyframeTrack:T.VectorKeyframeTrack
      anim.push(new Track(a.obj.uuid+'.'+a.prop,times,a.values))
    }
    poseBase(0,false)
    const exporter=new GLTFExporter()
    for(const item of feet) for(const mark of item.marks)mark.visible=false
    const lightStates=[]
    for(const obj of nodes.values())if(obj.isLight){lightStates.push([obj,obj.visible]);obj.visible=false}
    try {
      return await exporter.parseAsync(content,{binary:true,trs:true,onlyVisible:true,animations:anim.length?[new T.AnimationClip('OctoLuz',-1,anim)]:[]})
    } finally {
      for(const item of feet) for(const mark of item.marks)mark.visible=true
      for(const [obj,v] of lightStates)obj.visible=v
      pose(at,false)
    }
  }
  return {scene,content,camera,nodes,bones,clips,expressions,pose,draw,resize,dispose,glb}
}
export function meter(canvas) {
  const small=document.createElement('canvas')
  small.width=144;small.height=90
  const ctx=small.getContext('2d')
  ctx.drawImage(canvas,0,0,144,90)
  const pixels=ctx.getImageData(0,0,144,90).data, values=[]
  let blown=0,dark=0
  for(let y=9;y<81;y++)for(let x=36;x<108;x++) {
    const i=4*(y*144+x)
    const l=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])/255
    values.push(l)
    if(l>.98)blown++
    if(l<.045)dark++
  }
  values.sort((a,b)=>a-b)
  const p=n=>+values[Math.floor(values.length*n)].toFixed(3)
  const deltaEV=Math.max(-1.5,Math.min(1.5,Math.log2(.77/Math.max(.05,p(.90)))*1.6))
  return {zone:'centro 50% × 80%',median:p(.5),p90:p(.9),whitePct:+(100*blown/values.length).toFixed(2),blackPct:+(100*dark/values.length).toFixed(2),deltaEV:+deltaEV.toFixed(2)}
}

