// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {z} from 'zod'
import {assets,assetPath} from './files.js'
import {explorar,recorrido} from './recorrido.js'
import {parkour} from './parkour.js'
import {auditarParkour} from './auditar-parkour.js'
import {huella} from './personaje.js'
import {sala} from './sala.js'
import {abrirGLB,verificar} from './face-glb.js'
import {resolverContacto} from './contacto-3d.js'
import {revisarArcadas} from './arcadas03.js'
import {capaCorporal,redoblar} from './capas.js'
import {volumen} from './volumen.js'
import {suave} from './face-voice.js'
const clip='parkour'
export function atleta(b,plan,audio,marcas,movimiento=parkour){
 const io=abrirGLB(b),m=io.doc.meshes[0],orco=m.extras?.octorig?.perfil==='orco'
 const a=io.doc.animations?.find(k=>k.name==='actuacion')
 const wi=a?.channels.find(k=>k.target.path==='weights'),s=a?.samplers[wi?.sampler]
 let formas,previas,tejidos
 if(!orco){
  verificar(wi&&m.extras?.targetNames?.includes('Apertura1'),'Primero prepara un bípedo con octorig_invitado')
  const t=io.leer(s.input,'SCALAR')
  verificar(t.length===(plan.frames-plan.habla+68)+1&&t.every((x,j)=>Math.abs(x*plan.fps-j)<.0001),'Difiere el reloj de la actuación')
  formas=io.leer(s.output,'SCALAR')
  previas=m.weights.length
  verificar(formas.length===previas*t.length,'El clip facial está incompleto')
  tejidos=volumen(io,m,io.doc.skins[0])
 }else tejidos=m.extras.octorig.tejidos
 delete io.doc.animations
 const {bytes,informe:r}=movimiento(io.cerrar(),plan)
 r.claves=plan.frames+1;r.tejidos=tejidos
 if(orco){
  const cara=capaCorporal(bytes,r)
  const voz=redoblar(cara,{clip,wav:audio,marcas,inicio:plan.habla/plan.fps,fps:plan.fps})
  const coronas=resolverContacto(voz.bytes,clip)
  r.boca3D=coronas.informe;r.redoblaje=voz.informe
  return {bytes:coronas.bytes,informe:r,orco}
 }
 const glb=abrirGLB(bytes),accion=glb.doc.animations[0],input=accion.samplers[0].input
 const n=m.weights.length,total=new Float32Array(r.claves*n)
 const aperturas=[]
 for(let i=0;i<r.claves;i++){
  const f=Math.max(0,i-plan.habla+68)
  total.set(formas.subarray(f*previas,(f+1)*previas),i*n)
  if(i<plan.habla-68){
   for(const [j,nombre] of m.extras.targetNames.entries()){
    if(nombre.startsWith('Parpadeo'))total[i*n+j]=Math.max(0,...[42,102,158,198].map(t=>1-Math.abs(t-i)/3))
    if(nombre==='Ceja')total[i*n+j]=.17+.08*Math.sin(i/7)
   }
  }
  aperturas.push(total[i*n+m.extras.targetNames.indexOf('Apertura1')])
  for(const t of tejidos)total[i*n+m.extras.targetNames.indexOf(t.nombre)]=suave(24,110,r.flexion[t.articulacion][i])
 }
 r.aperturas=aperturas
 accion.channels.push({target:wi.target,sampler:accion.samplers.push({input,output:glb.atributo(total,'SCALAR'),interpolation:'LINEAR'})-1})
 const salida=glb.cerrar()
 r.boca3D=revisarArcadas(salida,clip)
 return {bytes:salida,informe:r,orco}
}
export function integrarPista(tool,launch,{activo,tejido,guardar,wav,nombre,hash,pista,marcas}){
 tool('octorig_explorar_escena','Localiza superficies de apoyo de frente en un GLB estático en metros. Y arriba, avance +Z. No usa nombres.',{file:nombre},a=>explorar(fs.readFileSync(assetPath(a.file))))
 tool('octorig_parkour','Carrera, salto con la mano derecha, aterrizaje y réplica. Para invitados usa su actuación de 138 fotogramas con la misma voz en 68. Devuelve copia GLB, sonido y auditoría independiente.',{
  file:nombre,sha256:hash,entorno:nombre,avisosOrigen:z.array(z.string().max(250)).max(32).optional(),orden:z.string().min(12).max(500),moverX:z.number().min(-.22).max(.22).optional(),voice:pista,marcas
 },a=>launch(async progress=>{
  const b=fs.readFileSync(assetPath(a.file)),audio=wav(a.voice),obstaculo=fs.readFileSync(assetPath(a.entorno))
  verificar(huella(b)===a.sha256,'El personaje ha cambiado')
  verificar(a.marcas.duration<=2.4167,'La réplica no cabe en este plano')
  progress(0,3,'Resolver barrera y cadena de apoyo')
  const plan=recorrido(obstaculo,a.orden,a.moverX)
  const {bytes,informe:r,orco}=atleta(b,plan,audio,a.marcas)
  progress(1,3,'Verificar la malla exportada')
  const actor=orco?tejido(bytes,r,clip):activo(bytes,'saltador')
  const final=fs.readFileSync(assetPath(actor.file))
  const control=auditarParkour(final,plan,r)
  const avisos=[...control.avisos,...(a.avisosOrigen||[])]
  if(r.maxAngulo>48)avisos.push('Cambio de rotación brusco')
  if(orco?(r.boca3D.despues.cruces||r.boca.cruces||r.boca.mayor<5):(r.boca3D.estado!=='sin_cruces_muestreados'||Math.max(...r.aperturas)<.08))avisos.push('Revisar boca')
  progress(2,3,'Sonorizar apoyos')
  const apoyos=[...r.apoyos.map(p=>({...p,nivel:p.inicio===48?1.31:.68})),{...r.contacto,nivel:.48}]
  const mezcla=sala(audio,{...r,apoyos},a.marcas.duration),voice='pista-'+huella(mezcla).slice(0,24)+'.wav'
  const out=path.join(assets,voice)
  if(!fs.existsSync(out))fs.writeFileSync(out,mezcla,{flag:'wx'})
  else verificar(wav(voice).equals(mezcla),'Conflicto de mezcla')
  return {...actor,clip,voice,avisos,informe:guardar({schema:'octorig.parkour/1',fuente:a.sha256,obstaculo:huella(obstaculo),audio:huella(audio),plan,control,accion:r,actor,voice,avisos},'salto')}
 }))
}
