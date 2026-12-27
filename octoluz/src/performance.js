// SPDX-License-Identifier: MIT
import {elegirCara,orientar,comprobarGuia} from './guia-ia.js'
import {tejidos} from './secundario.js'
import {elegirMovimiento,juzgar} from './conducta.js'
import {elegirRig,dictamen} from './supervision.js'
import ciclos from './ciclos-cmu.json' with {type:'json'}
import {revisar,alternativa} from './performance-review.js'
import {abrirGLB,verificar} from './face-glb.js'
import {rigBody} from './body.js'
import {variable} from './face-variable.js'
import {auditarOjos} from './eye-audit.js'
import {pulsos,auditarHabla} from './sincronia.js'
import {voiceEnvelope,suave,actuacion} from './face-voice.js'
import {anchos,postes} from './performance-scene.js'
import {direccionOcular} from './performance-gaze.js'
import {expresion,intencion} from './performance-expression.js'
import {esCuadrupedo,rigCuadrupedo,actuarCuadrupedo,medirCuadrupedo} from './quad.js'
import {humano} from './face-projection.js'
import {localizarCraneo} from './skull.js'
import {marco} from './skull-frame.js'
import {restituirCentros} from './eye-pigmento.js'
import {localizarCabeza} from './performance-head.js'

// El mismo sonido con la cabecera de 44 bytes: sin los bloques extra que añaden FFmpeg y muchos editores.
export function cabeceraSimple(wav){
  let fmt,datos
  for(let i=12;i+8<=wav.length;){
    const k=wav.toString('ascii',i,i+4),n=wav.readUInt32LE(i+4)
    i+=8
    if(k==='fmt ')fmt=wav.subarray(i,i+16)
    if(k==='data'){datos=wav.subarray(i,i+n);break}
    i+=n+(n%2)
  }
  verificar(fmt&&datos,'WAV sin formato o sin sonido')
  const out=Buffer.concat([Buffer.alloc(20),fmt,Buffer.alloc(8),datos])
  out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16)
  out.write('data',36);out.writeUInt32LE(datos.length,40)
  return out
}

// Un solo reloj para las articulaciones, los fonemas y el archivo de sonido.
export function prepararVoz(original,visemas,fps=24){
  const energia=voiceEnvelope(original,fps),wav=cabeceraSimple(original)
  verificar(fps===24&&wav.readUInt16LE(22)===1&&wav.readUInt32LE(24)===24000,
    'Se requiere WAV mono PCM16 a 24 kHz y 24 fps. octoluz_importar_voz convierte cualquier otro')
  const inicioVoz=2*fps,finVoz=inicioVoz+energia.length,frames=finVoz+2*fps
  verificar(frames<=720&&Math.abs(visemas.duration-energia.length/fps)<=1/fps,'Duración de la frase incompatible')
  actuacion(visemas,fps)
  const muestra=24000/fps*2,salida=Buffer.alloc(44+muestra*frames)
  wav.copy(salida,0,0,44);wav.copy(salida,44+inicioVoz*muestra,44)
  salida.writeUInt32LE(salida.length-8,4);salida.writeUInt32LE(salida.length-44,40)
  const cues={duration:frames/fps,pulso:pulsos(salida),energy:voiceEnvelope(salida,fps),mouthCues:visemas.mouthCues.map(c=>({
    start:c.start+inicioVoz/fps,end:c.end+inicioVoz/fps,value:c.value}))}
  actuacion(cues,fps)
  return {wav:salida,cues,tiempo:{fps,frames,inicioVoz,finVoz}}
}

// Desplazamiento tangencial de la zona central del iris. Sin soporte suficiente
// se conserva solo la orientación de la cabeza. No se toca el tejido nuevo.
function mirada(io,anatomy,originales){
  const m=io.doc.meshes[0],p=m.primitives[0],a=p.attributes
  const oclusion=new Set(m.extras.octoluzOclusion??[])
  const posiciones=io.leer(a.POSITION,'VEC3'),indices=new Map(),ojos=[]
  for(const [j,o] of anatomy.eyes.entries()){
    if(o.covered||!m.extras.targetNames.includes('Parpadeo'+(j+1)))continue
    const [x,y,z]=o.center,w=o.width,h=o.height
    const zona=[]
    for(let i=0;i<originales;i++){
      if(oclusion.has(i))continue
      const u=(posiciones[3*i]-x)/w,v=(posiciones[3*i+1]-y)/h,l=(posiciones[3*i+2]-z)/w
      const r=Math.hypot(u/.38,v/.39)
      if(r>=1||l<-.24||l>.32)continue
      const fuerza=1-suave(.38,1,r)
      // Una isla luminosa muy próxima al borde del párpado necesita
      // un desplazamiento tangente menor y concentrado en la pupila.
      const rango=o.evidence?.irisFotometrico?.027*(1-suave(.24,.69,r)):.074
      if(rango>0)zona.push([i,[rango*w*fuerza,0,-rango*w*fuerza*u*1.3]])
    }
    if(zona.length<9)continue
    ojos.push({ojo:j+1,vertices:zona.length})
    for(const [i,t] of zona)indices.set(i,t)
  }
  if(!indices.size||m.weights.length>124)return []
  const orden=[...indices].sort((a,b)=>a[0]-b[0])
  for(const lado of [-1,1,-2,2]){
    for(const q of m.primitives){
      const count=io.doc.accessors[q.attributes.POSITION].count
      q.targets.push({POSITION:io.forma(count,q===p?orden.map(([i,v])=>[i,Math.abs(lado)===1?v.map(x=>lado*x):[0,.256*lado*v[0],0]]):[])})
    }
    m.extras.targetNames.push(({'-1':'AtencionI','1':'AtencionD','-2':'AtencionBaja','2':'AtencionAlta'})[lado]);m.weights.push(0)
  }
  return ojos
}
export function fusionar(bytes,anatomy,originales,tiempo,cues,animo,report,campos){
  const io=abrirGLB(bytes),{doc,leer,atributo}=io,m=doc.meshes[0]
  const accion=doc.animations.find(c=>c.name==='actuacion'),cara=doc.animations.find(c=>c.name==='dialogo')
  verificar(accion&&cara&&doc.animations.length===2,'Se esperaba una acción corporal y un diálogo')
  const canal=cara.channels.find(c=>c.target.path==='weights'),sampler=cara.samplers[canal.sampler]
  const nombres=m.extras.targetNames.slice(),n=nombres.length
  const valores=leer(sampler.output,'SCALAR'),instantes=leer(sampler.input,'SCALAR')
  verificar(valores.length===n*instantes.length&&instantes.length===tiempo.frames+1,'Duración facial inesperada')
  const ojos=mirada(io,anatomy,originales),gesto=expresion(io,anatomy,cues,tiempo,animo,campos)
  const seguir=ojos.length&&report?direccionOcular(io,accion,anatomy,report):null
  let pesoMaximo=0,picoCierre=0,apertura=0,antes=0,despues=0,frameCierre=0,frameBoca=0
  const {fps,frames,inicioVoz,finVoz}=tiempo
  const ancho=m.weights.length,salida=new Float32Array(instantes.length*ancho)
  const curva=[]
  for(let f=0;f<=frames;f++){
    const fila=valores.subarray(n*f,n*(f+1))
    let cierre=0,boca=0
    nombres.forEach((nom,j)=>{
      if(nom.startsWith('Parpadeo'))cierre=Math.max(cierre,fila[j])
      if(nom.startsWith('Apertura'))boca=Math.max(boca,fila[j])
    })
    salida.set(fila,f*ancho)
    if(cierre>picoCierre){picoCierre=cierre;frameCierre=f}
    if(boca>apertura){apertura=boca;frameBoca=f}
    if(f<inicioVoz-1)antes=Math.max(antes,boca)
    if(f>=finVoz+1)despues=Math.max(despues,boca)
    let giro=0,elevacion=0
    if(ojos.length){
      const t=f/fps,fin=finVoz/fps
      giro=(.58*suave(.08,.31,t)*(1-suave(1.13,1.58,t))-.66*suave(fin,fin+.25,t)*(1-suave(fin+.74,fin+1.18,t)))
        *(1-suave(.02,.38,cierre))
      if(seguir){
        const fase=suave(1.34,1.96,t)*(1-suave(fin,fin+.33,t))
        const [u,v]=seguir(f)
        giro=giro*(1-fase)+u*fase*(1-suave(.02,.38,cierre))
        elevacion=v*fase*(1-suave(.02,.38,cierre))
      }
      salida[f*ancho+n+2]=Math.max(0,-elevacion);salida[f*ancho+n+3]=Math.max(0,elevacion)
      pesoMaximo=Math.max(pesoMaximo,Math.abs(giro))
      salida[f*ancho+n]=Math.max(0,-giro);salida[f*ancho+n+1]=Math.max(0,giro)
    }
    gesto.aplicar(f,salida,f*ancho,cierre)
    curva.push([boca,cierre,giro,elevacion])
  }
  doc.animations=[accion]
  sampler.output=atributo(salida,'SCALAR',{sustituir:sampler.output})
  accion.channels.push({target:canal.target,sampler:accion.samplers.length});accion.samplers.push(sampler)
  const node=doc.nodes[canal.target.node]
  node.extras={...node.extras,octoluzAnatomy:anatomy}
  return {bytes:io.cerrar(),detalle:{animo,expresiones:gesto.maximos,canales:m.extras.targetNames,mirada:ojos,pesoMaximo,picoCierre,frameCierre,
    apertura,frameBoca,antes,despues,curva,sincronia:auditarHabla(curva,cues,fps)}}
}
export async function representar(entrada,wav,visemas,{height,up='+Y',front='+Z',obstaculos=[],animo,giro,texto='',perfil='auto',supervisar=true,accion,intensidad=1,adaptativo=false,adaptarCara=true,adaptarCuerpo=true,prudente=false,rescate=false,zonas,consulta}={}){
  const voz=prepararVoz(wav,visemas),{tiempo,cues}=voz
  const cuatro=perfil==='cuadrupedo'||perfil==='auto'&&esCuadrupedo(entrada)
  if(cuatro&&obstaculos===postes)obstaculos=anchos
  height??=cuatro?1.15:1.78
  verificar(typeof texto==='string'&&texto.length<=4000,'Texto no válido')
  // La indicación explícita de dirección tiene prioridad sobre la puntuación y el ritmo.
  if(!animo&&/[¡!]/u.test(texto))animo='alegre'
  if(!animo&&/[¿?]/u.test(texto))animo='atento'
  animo??=intencion(cues,(tiempo.finVoz-tiempo.inicioVoz)/tiempo.fps)
  verificar(['alegre','atento','sereno'].includes(animo)&&['auto','cuadrupedo','bipedo'].includes(perfil),'Perfil o intención desconocidos')
  const zona=(...area)=>rescate&&(!zonas||area.some(k=>zonas.includes(k)))
  const corporal=adaptarCuerpo&&(cuatro?zona('marcha','piel'):zona('manos','agarre','piel','marcha'))
  const construirRig=alternativa=>(cuatro?rigCuadrupedo:rigBody)(entrada,{height,up,front,tejidos:true,alternativa,rescate:corporal,adaptativo:adaptativo&&adaptarCuerpo})
  const {interpretarCuerpo,medirActuacion,seleccionarReferencia}=await import('./motion.js')
  const animar=cuatro?actuarCuadrupedo:interpretarCuerpo
  verificar(!accion||['caminar','girar','correr','saltar','escaleras','agacharse','apoyar','sentarse','llevar'].includes(accion),'Acción desconocida')
  verificar(Number.isFinite(intensidad)&&intensidad>=.6&&intensidad<=1,'Intensidad fuera de rango')
  const referencia=!cuatro&&accion?seleccionarReferencia(ciclos,{accion,animo,intensidad}):undefined
  const op={...tiempo,obstaculos,energia:cues.energy,animo,giro,dinamico:true,accion,intensidad,referencia,rescate:corporal,ritmo:adaptativo&&adaptarCuerpo&&!prudente}
  const actuar=async rig=>{
    if(accion&&supervisar)return elegirMovimiento(animar,rig.bytes,op,rig.report)
    const mov=await animar(rig.bytes,op)
    if(supervisar)mov.report.inspeccion={intentos:[juzgar(mov,{tiempo:op,rig:rig.report})],seleccion:0}
    return mov
  }
  const {rig,mov,control}=await elegirRig(construirRig,actuar,!!accion&&supervisar&&!cuatro)
  if(accion)mov.report.orden={accion,fuente:referencia?.fuente,intensidad:mov.report.inspeccion?.intentos[mov.report.inspeccion.seleccion]?.intensidad??intensidad}
  const caja=rig.report.cabeza
  let reporte={},anatomy
  try{
    const proyeccion=cuatro?localizarCraneo(rig.bytes,caja,height):humano(rig.bytes,height)
    if(cuatro){
       anatomy=proyeccion
       reporte={via:proyeccion.audit.seleccion,craneo:proyeccion.audit}
    }else if(proyeccion?.eyes&&proyeccion.confidence>.82){
       anatomy=proyeccion;reporte={via:proyeccion.audit.seleccion}
    }else{
       const resultado=localizarCabeza(rig.bytes,height,caja)
       reporte=resultado.reporte;anatomy=resultado.anatomy
       if(proyeccion?.error)reporte.aviso=proyeccion.error
       if(proyeccion?.eyes&&!anatomy){
          anatomy=proyeccion;reporte.via=proyeccion.audit.seleccion
       }
    }
  }catch(e){reporte.error=e.message}
  if(consulta){
    const cara=elegirCara(anatomy,consulta,rig.report,cuatro)
    if(cara!==anatomy){anatomy=cara;reporte.via=cara.audit.seleccion}
  }
  const report={tiempo,animo,perfil:cuatro?'cuadrupedo':'bipedo',rig:rig.report,movimiento:mov.report,ventanas:reporte,clip:'actuacion',cara:null}
  let bytes=mov.bytes
  if(anatomy){
    try{
      const cambios=consulta&&!anatomy.oralOnly?orientar(anatomy,consulta,rig.report,adaptativo&&adaptarCara):null
      const local=marco(anatomy)
      function construir(ajusteFacial){
      const cara=variable(local.transformar(mov.bytes),structuredClone(local.cara),{cues,fps:tiempo.fps,ajusteFacial:{...ajusteFacial,rescate:zona('ojos')&&adaptarCara,oral:zona('boca')&&adaptarCara,animal:cuatro}})
      const {doc}=abrirGLB(rig.bytes)
      const n=doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION].count
      const integrado=fusionar(cara.bytes,cara.report.anatomy,cara.report.gazeLimit??n,tiempo,cues,animo,report,cara.report.campos)
      delete cara.report.campos
      integrado.bytes=local.transformar(integrado.bytes,true)
      if(cara.report.superficies?.length){
        cara.report.anatomiaInicial=anatomy
        cara.report.anatomy=restituirCentros(anatomy,local.cara,cara.report.anatomy)
        const io=abrirGLB(integrado.bytes)
        io.doc.nodes.find(n=>n.mesh===0).extras.octoluzAnatomy=cara.report.anatomy
        integrado.bytes=io.cerrar()
      }else cara.report.anatomy=anatomy
      // Leer la versión definitiva con los canales de atención incluidos.
      const lectura=abrirGLB(integrado.bytes)
      lectura.doc.animations[0].name='dialogo'
      const auditoria=auditarOjos(lectura.cerrar(),cara.report.anatomy)
      const detalle={...cara.report,orbits:lectura.doc.meshes[0].extras.octoluzOrbits,orbitalAudit:auditoria,...integrado.detalle,controls:integrado.detalle.canales,clip:'actuacion',clips:['actuacion'],bytes:integrado.bytes.length}
      return {bytes:integrado.bytes,detalle}
      }
      const amplitud=cuatro&&anatomy.mouths.some(m=>m.evidence?.semantic==='borde maxilar'&&m.width<height*.045)
      const lateral=adaptativo&&adaptarCara&&cuatro&&anatomy.eyes.some(o=>o.evidence?.semantic==='órbita en varias vistas')
      let toma=construir(lateral?{apertura:amplitud?1.26:1,margenOcular:prudente?.026:.024,radioOcular:prudente?1.24:1}:cuatro?(amplitud?{apertura:1.26}:{}):{apertura:.85})
      if(supervisar){
        const supervisor=report.supervisor={seleccion:0,intentos:[]}
        try{
          function evaluar(t){
            const r=revisar(t.bytes,height,cuatro,t.detalle)
            supervisor.intentos.push(r)
            return r
          }
          const base=evaluar(toma),ajuste=alternativa(base)
          if(ajuste){
            const aislado=cuatro&&toma.detalle.orbits?.some(o=>o.preserved)
            const variantes=[lateral?{...ajuste,radioOcular:1.24,margenOcular:.029}:ajuste,{radioOcular:base.exposicion?(cuatro?.92:1.24):aislado?1.24:1.16,margenOcular:aislado?.002:base.exposicion&&!cuatro?.023:.009,apertura:cuatro?1.31:.87}]
            for(const parametro of variantes){
              const actual=supervisor.intentos[supervisor.seleccion]
              if(!alternativa(actual))break
              const otra=construir(parametro),nuevo=evaluar(otra)
              if(nuevo.coste+.01<actual.coste&&nuevo.cruces<=actual.cruces&&nuevo.ausentes<=actual.ausentes){
                supervisor.seleccion=supervisor.intentos.length-1
                toma=otra
              }
            }
          }
        }catch(e){supervisor.error=e.message}
      }
      bytes=toma.bytes;report.cara=toma.detalle
      if(consulta)report.consulta=cambios?comprobarGuia(report.cara.anatomy,cambios,rig.report.height):[]
    }catch(e){report.falloFacial=e.message}
  }else report.falloFacial=reporte.error||'No hay órganos confirmados en las ventanas superiores'
  const inicial=abrirGLB(rig.bytes),final=abrirGLB(bytes)
  const atributo=(io,k)=>io.leer(io.doc.meshes[0].primitives[0].attributes[k],'VEC4',[5121,5123,5126])
  const pesos=atributo(inicial,'WEIGHTS_0'),juntas=atributo(inicial,'JOINTS_0')
  const finales=atributo(final,'WEIGHTS_0'),indices=atributo(final,'JOINTS_0')
  let cambios=0,invalido=0
  for(let i=0;i<finales.length;i+=4){
    let suma=0,cambio=false
    for(let j=i;j<i+4;j++){
      suma+=finales[j]
      if(pesos[j]!==finales[j]||juntas[j]!==indices[j])cambio=true
    }
    if(i<pesos.length&&cambio)cambios++
    if(!(Math.abs(suma-1)<.0001))invalido++
  }
  verificar(!invalido&&finales.length>=pesos.length&&final.doc.animations.length===1,'Vínculo de la cara al cuerpo incompleto')
  report.integracion={originales:pesos.length/4,finales:finales.length/4,cambios,
    pistas:final.doc.animations[0].channels.reduce((a,{target:{path}})=>({...a,[path]:(a[path]||0)+1}),{})}
  if(accion&&report.cara){
    bytes=tejidos(bytes,report,cues).bytes
    report.cara.bytes=bytes.length
  }
  report.medicion=await (cuatro?medirCuadrupedo:medirActuacion)(bytes,mov.report)
  if(accion||supervisar)report.control={...control,...dictamen(report)}
  return {bytes,wav:voz.wav,cues,report}
}
