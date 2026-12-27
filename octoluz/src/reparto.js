// SPDX-License-Identifier: MIT
import {Quaternion,Euler,Matrix4,Vector3} from 'three'
import {abrirGLB,verificar} from './face-glb.js'
import {suave} from './face-voice.js'
import {rostro34} from './remodelado34.js'
import {soporte34} from './soporte34.js'
import {naturalizar} from './interpretacion33.js'
import {rodaje33} from './rodaje33.js'
import {escenario} from './terminal.js'

export function planificar(tomas){
 verificar(tomas.length===4,'Se necesitan cuatro viajeros')
 let cursor=55
 const turnos=tomas.map(({report:r},i)=>{
   const t=r.tiempo
   verificar(t.fps===24&&t.inicioVoz===48&&t.frames-t.finVoz===48,'Márgenes de actuación incorrectos')
   const habla=cursor,fin=habla+t.finVoz-t.inicioVoz
   cursor=fin+9
   return {id:i+1,x:[-.78,.78,-2.36,2.36][i],z:i<2?0:-.43,habla,fin,entrada:[0,5,10,15][i]}
 })
 const frames=cursor+59
 verificar(frames<=3000,'Diálogo demasiado largo')
 for(const [i,t] of turnos.entries())t.salida=cursor+[6,1,10,0][i]
 return {turnos,frames,fps:24}
}
export function local(t,f){
 // Reservar el cuadro 47 de la transición para la víspera de cada frase.
 if(f===t.habla-1)return 47
 if(f<t.habla)return Math.min(46,Math.max(0,f-t.entrada))
 if(f<t.fin)return 48+f-t.habla
 return 48+t.fin-t.habla+Math.min(47,Math.max(0,f-t.salida))
}
// El oyente mantiene el peso sobre los apoyos y busca al interlocutor. La onda del hablante
// mueve la atención con un pequeño retardo. Las entradas y salidas siguen el reloj de pies.
export function coral(toma,plan,i,energia){
 const {bytes,report:r}=toma
 if(r.falloCorporal)return bytes
 const t=plan.turnos[i],io=abrirGLB(bytes),{doc,leer,atributo}=io,m=doc.meshes[0]
 const clip=doc.animations[0],M=plan.frames
 doc.animations=[]
 const reloj=atributo(Float32Array.from({length:M+1},(_,f)=>f/24),'SCALAR',{rango:true})
 const q=new Quaternion(),g=new Quaternion()
 const K=m.extras?.targetNames??[],relojCuadros=[]
 for(let f=0;f<=M;f++){
   const k=local(t,f),activa=plan.turnos.find(x=>f>=x.habla-5&&f<x.fin+4)
   const escucha=activa&&activa!==t?suave(activa.habla-5,activa.habla+7,f)*suave(activa.fin+4,activa.fin-5,f)*
      suave(t.entrada+42,t.entrada+54,f)*suave(t.salida+3,t.salida-9,f):0
   const signo=activa?Math.sign(activa.x-t.x):0
   const espera=(f<t.habla&&k===46)||(f>=t.fin&&f<t.salida)
   const fade=espera?(f<t.habla?suave(46+t.entrada,56+t.entrada,f)*suave(t.habla,t.habla-8,f):suave(t.fin,t.fin+9,f)*suave(t.salida,t.salida-8,f)):0
   let pulso=0
   for(let j=0;j<7;j++)pulso+=(energia[Math.max(0,f-3-j)]??0)*[1,2,3,4,3,2,1][j]/16
   const elevacion=activa?(+!!(activa.id>2)- +!!(t.id>2))*.105:0
   relojCuadros.push({k,escucha,signo,espera,fade,pulso,elevacion})
 }
 for(const {target,sampler} of clip.channels){
   const s=clip.samplers[sampler],tipo=doc.accessors[s.output].type,a=leer(s.output,tipo)
   const d=a.length/doc.accessors[s.input].count
   const b=new Float32Array((M+1)*d),nombre=doc.nodes[target.node].name
   for(let f=0;f<=M;f++){
     const {k,escucha,signo,espera,fade,pulso,elevacion}=relojCuadros[f],u=d*f
     b.set(a.subarray(k*d,(k+1)*d),u)
     if(target.path==='rotation'&&nombre==='Head'){
       const seguir=['bahia','regata','marea','vigilia'].includes(plan.entorno)?suave(plan.turnos[2].habla-12+i*2,plan.turnos[2].habla+4+i*2,f)*suave(t.salida+9,t.salida-9,f):0
       const llegada=['norte','aerodromo','observatorio'].includes(plan.entorno)?suave(plan.turnos[2].habla-21,plan.turnos[2].habla-1,f)*suave(plan.turnos[3].habla+14,plan.turnos[2].habla+5,f):0
       const yaw=(plan.entorno==='observatorio'?Math.max(-.37,Math.min(.37,(f-plan.turnos[2].habla)/43)):-.35)*llegada*(1-.88*+(i===2))+escucha*signo*(.39+.054*Math.sin(f*.14))*(1-.63*seguir)+seguir*(.16-.09*t.x)*(plan.entorno==='marea'&&r.perfil==='cuadrupedo'?.27:1)
       const inicio=plan.turnos[0].habla+4+i*3,fin=plan.turnos[1].habla+13
       const mirarArriba=plan.entorno==='mirador'?
        suave(inicio,inicio+14,f)*suave(fin,fin-10,f)+suave(plan.turnos.at(-1).fin,plan.turnos.at(-1).fin+18,f)*suave(t.salida+11,t.salida-9,f):0
       const nod=escucha*(elevacion+pulso*.077)+fade*.022*Math.sin(f*.093+i)-mirarArriba*.175-(plan.entorno==='observatorio'?llegada*.191:plan.entorno==='aerodromo'?llegada*.138:0)
       q.fromArray(b,u).multiply(g.setFromEuler(new Euler(nod,yaw,.027*Math.sin(i+f*.08)*fade,'YXZ'))).normalize().toArray(b,u)
     }else if(target.path==='rotation'&&espera&&/^(Left|Right)(Fore)?Arm$/.test(nombre)&&!(r.movimiento.interaccion?.disponible&&nombre.startsWith('Right'))&&!r.rig.weights?.prendas?.manosJuntas){
       const s=nombre.startsWith('Right')?-1:1
       const aire=Math.sin(f*.066+s*.8+i)
       const acomodarse=suave(0,20,f-t.entrada-44)
       const amp=fade*(.058*aire+.027*Math.sin(f*.126)+.045*acomodarse)+escucha*pulso*.057
       const eje=nombre.includes('Fore')?[0,s*amp,-s*amp*.4]:[0,s*.42*amp,-s*amp]
       q.fromArray(b,u).multiply(g.setFromEuler(new Euler(...eje))).normalize().toArray(b,u)
     }else if(target.path==='rotation'&&espera&&/^(Neck|Cola[1-8]|LeftShoulder|RightShoulder)$/.test(nombre)&&!(r.movimiento.interaccion?.disponible&&nombre==='RightShoulder')){
       const cola=nombre.startsWith('Cola'),cuello=nombre==='Neck'
       const fase=f*.097+i-(cola?Number(nombre.slice(4))*.41:0)
       const resp=fade*Math.sin(fase)
       const giro=cuello?escucha*signo*.102:cola?resp*.078:signo*escucha*.019
       const pitch=cuello?resp*.033+escucha*pulso*.029:resp*.018
       q.fromArray(b,u).multiply(g.setFromEuler(new Euler(pitch,giro,0,'YXZ'))).normalize().toArray(b,u)
     }else if(target.path==='weights'){
       for(let j=0;j<K.length;j++){
         const n=K[j]
         if(espera&&/^Parpadeo/.test(n)){
           const dt=(f+49*i)%93
           b[u+j]=Math.max(0,1-Math.abs(dt-5)/3)*fade
         }else if(espera&&n==='Respiracion')b[u+j]=b[u+j]*(1-fade)+fade*(.46+.33*Math.sin(f*.079+i))
         else if(espera&&/^Atencion[ID]$/.test(n))b[u+j]=(.66*escucha)*+(signo===(n.endsWith('D')?1:-1))+b[u+j]*(1-escucha)
         else if(espera&&n==='Ceja')b[u+j]=.24*escucha*pulso
         else if(espera&&n==='Sonrisa')b[u+j]=fade*(r.animo==='alegre'?.33:.07)
         else if(espera&&/^CierreMandibula/.test(n))b[u+j]=1
         else if(espera&&/^(Apertura|Lengua|ArcoMandibula)/.test(n))b[u+j]=0
       }
     }
   }
   s.input=reloj;s.output=atributo(b,tipo,{sustituir:s.output})
 }
 clip.name='viaje';doc.animations=[clip]
 return io.cerrar()
}
export function reunir(tomas,entorno='terminal',remodelar=entorno==='expreso'){
 const plan=planificar(tomas)
 if(entorno==='expreso'){
   plan.entorno=entorno
   for(const [i,t] of plan.turnos.entries()){
    t.x=[-.59,.56,-1.59,1.66][i];t.z=[.12,-.07,.72,.54][i]
   }
 }
 if(['mirador','bahia','regata','marea','vigilia','norte','aerodromo','observatorio'].includes(entorno))plan.entorno=entorno
 const wav=Buffer.alloc(44+plan.frames*2000)
 tomas[0].wav.copy(wav,0,0,44)
 wav.writeUInt32LE(wav.length-8,4);wav.writeUInt32LE(wav.length-44,40)
 const energia=new Float32Array(plan.frames+1)
 for(const [i,t] of plan.turnos.entries()){
   const toma=tomas[i]
   verificar(toma.wav.length===44+toma.report.tiempo.frames*2000,'Duración de audio incoherente')
   toma.wav.copy(wav,44+t.habla*2000,44+48000*2,44+(48+t.fin-t.habla)*2000)
   energia.set(toma.cues.energy.slice(48,48+t.fin-t.habla),t.habla)
 }
 return {plan,wav,actores:tomas.map((t,i)=>{
    const toma=(remodelar||entorno==='expreso')?{...t,bytes:rostro34(t.bytes,t.report,remodelar)}:t
    const b=coral(toma,plan,i,energia)
    const animado=entorno==='expreso'?naturalizar(b,t.report,plan.turnos[i],plan,i):b
    return remodelar?soporte34(animado,t.report):animado
 })}
}
// Enfoque sobre el punto medio entre ojos y mandíbula ya transformado por el esqueleto.
// La cámara se fija a la media de la frase para no repetir cada temblor del cuello.
export function foco(t){
 const {bytes,report:r}=t
 const a=r.cara?.anatomy
 const facial=a?.eyes.length&&a.mouths.length
 const volumen=r.rig?.cabeza?.centro
 if(!facial&&!volumen)return null
 const {doc,leer}=abrirGLB(bytes),clip=doc.animations[0],skin=doc.skins[0]
 const ruta=[],id=doc.nodes.findIndex(n=>n.name==='Head')
 if(id<0||!skin.joints.includes(id))return null
 const cara=new Vector3()
 if(facial){
   for(const o of a.eyes)cara.add(new Vector3(...o.center))
   cara.divideScalar(a.eyes.length).lerp(new Vector3(...a.mouths[0].center),.46)
 }else cara.fromArray(volumen)
 cara.applyMatrix4(new Matrix4().fromArray(leer(skin.inverseBindMatrices,'MAT4'),skin.joints.indexOf(id)*16))
 for(let i=id;i>=0;i=doc.nodes.findIndex(n=>n.children?.includes(i))){
   const pista=path=>{
     const c=clip.channels.find(c=>c.target.node===i&&c.target.path===path)
     return c?leer(clip.samplers[c.sampler].output,path==='rotation'?'VEC4':'VEC3'):null
   }
   ruta.push({q:pista('rotation'),p:pista('translation'),base:doc.nodes[i].translation??[0,0,0]})
   if(ruta.length>80)throw Error('Cadena cíclica')
 }
 const centro=new Vector3()
 let n=0
 for(let f=r.tiempo.inicioVoz;f<r.tiempo.finVoz;f+=3){
   const p=cara.clone()
   for(const j of ruta){
     if(j.q)p.applyQuaternion(new Quaternion().fromArray(j.q,4*f))
     p.add(j.p?new Vector3().fromArray(j.p,3*f):new Vector3(...j.base))
   }
   centro.add(p);n++
 }
 return centro.divideScalar(n).toArray()
}
export function crearEscena(tomas,nombres,voice,plan,general=false){
 if(plan.entorno==='expreso')return rodaje33(tomas,nombres,voice,plan,general)
 return escenario(tomas.map(x=>({...x.report,foco:foco(x)})),nombres,voice,plan,local,general,plan.entorno==='mirador')
}
