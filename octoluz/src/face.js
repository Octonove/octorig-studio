import {detectFace} from './face-detect.js'
import {abrirGLB,copiarCuerpo,verificar} from './face-glb.js'
import {construirSuperficie,orcFaceProfile,ajustarCierre} from './face-surface.js'
import {actuacion,faceControls} from './face-voice.js'
import {dinamica} from './face-dynamics.js'
export {faceControls,voiceEnvelope} from './face-voice.js'
export {orcFaceProfile} from './face-surface.js'

export async function rigFace(inputBuffer,{cues,profile={},fps=30,eyes,guide,dynamics=true}={}){
  verificar(!guide||profile==='auto','La guía solo se aplica al perfil automático')
  const opt={cues,profile,fps,eyes,guide,dynamics}
  if(profile==='adaptive'){
    const {adaptativo}=await import('./face-adaptive.js')
    return adaptativo(inputBuffer,opt,clasico)
  }
  return clasico(inputBuffer,opt,profile==='auto'?detectFace(inputBuffer,{guide,mesh:true}):null)
}

async function clasico(inputBuffer,{cues,profile,fps,eyes,dynamics},detected){
  const detection=detected?.result
  if(detection)verificar(detection.ok,detection.issues.join(' '))
  const perfil=detection?{...detection.profile}:profile.auto?{...profile}:{...orcFaceProfile,...profile}
  const extra=['auto','mouthWidth','eyeWidth','eyeHeight','curve','eyes','eyeDepth','mode','mouthHeight','eyeClosed','exposedTeeth','lids','regions']
  verificar(Object.keys(perfil).every(k=>Object.hasOwn(orcFaceProfile,k)||(perfil.auto===true&&extra.includes(k))),'Parámetro de perfil desconocido')
  if(perfil.auto&&eyes)perfil.eyes=eyes
  verificar(!perfil.auto||Number.isFinite(perfil.curve??0),'Curvatura de boca no válida')
  verificar([perfil.mouth,perfil.eye].every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))&&
    perfil.eye[0]>perfil.mouth[0]&&perfil.eye[1]>perfil.mouth[1]&&Number.isFinite(perfil.scale)&&
    perfil.scale>=.001&&perfil.scale<=100&&typeof perfil.teeth==='boolean'&&typeof perfil.head==='string'&&
    typeof perfil.body==='string','Revisa coordenadas, escala y nombres del perfil')
  verificar(perfil.mode===undefined||['closed','open','mask','beard'].includes(perfil.mode),'Tipo de boca no válido')
  verificar(perfil.mouthHeight===undefined||Number.isFinite(perfil.mouthHeight)&&perfil.mouthHeight>0,'Altura de boca no válida')
  verificar([perfil.eyeClosed,perfil.exposedTeeth,perfil.lids].every(v=>v===undefined||typeof v==='boolean'),'Indicadores de ojos o dientes no válidos')
  if(perfil.regions){
    const {eyes:regiones,mouth:boca}=perfil.regions
    const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
    verificar(Array.isArray(regiones)&&regiones.length===2&&[-1,1].every(lado=>regiones.some(o=>
      o?.side===lado&&typeof o.covered==='boolean'&&vector(o.center,3)&&[o.width,o.height].every(a=>a>0&&Number.isFinite(a))&&
      (!o.upper||vector(o.upper,17))&&(!o.lower||vector(o.lower,17)))),'Regiones oculares no válidas')
    verificar(boca&&Number.isFinite(boca.excursion)&&boca.excursion>=.4&&boca.excursion<=1.2&&
      (!boca.contact||vector(boca.contact,25)&&boca.contact.every(y=>Math.abs(y-perfil.mouth[1])<=perfil.mouthWidth*.55)),'Contorno de boca no válido')
  }
  const {tiempos,valores,duracion}=actuacion(cues,fps)
  ajustarCierre(perfil,valores)
  const io=abrirGLB(inputBuffer)
  const {doc,atributo}=io
  doc.animations??=[]
  verificar(!doc.animations.some(c=>c.name==='dialogo'),'Ya existe un clip dialogo')
  const cuerpo=doc.animations.find(c=>c.name===perfil.body)
  verificar(cuerpo||!doc.animations.length||!perfil.body,'No existe la acción corporal solicitada')
  const datos=construirSuperficie(io,perfil,inputBuffer,detected?.surface,valores)
  if(perfil.auto){
    const node=doc.nodes[datos.nodo]
    const {head,eye,mouth}=perfil
    node.extras={...node.extras,octoluzFace:{head,eye,mouth,mode:perfil.mode,eyeClosed:perfil.eyeClosed}}
  }
  const input=atributo(tiempos,'SCALAR',{rango:true})
  const clip=copiarCuerpo(io,cuerpo,input,tiempos)
  clip.name='dialogo'
  const output=atributo(valores,'SCALAR')
  clip.channels.push({sampler:clip.samplers.length,target:{node:datos.nodo,path:'weights'}})
  clip.samplers.push({input,output,interpolation:'LINEAR'})
  doc.animations.push(clip)
  let bytes=io.cerrar()
  if(dynamics&&datos.mesh&&doc.meshes[0].primitives.length===2&&perfil.regions&&perfil.mouthWidth>0){
    const resultado=dinamica(bytes,perfil,datos,tiempos)
    datos.dynamics=resultado.report
    bytes=resultado.bytes
  }
  const report={...datos,...(detection?{detection,profile:perfil}:{}),controls:faceControls,duration:duracion,frames:tiempos.length,fps,body:cuerpo?.name??null,
    clip:'dialogo',clips:doc.animations.map(c=>c.name),bytes:bytes.length,energy:!!cues.energy}
  return {bytes,report}
}
