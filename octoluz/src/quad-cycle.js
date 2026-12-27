// SPDX-License-Identifier: MIT
import {Vector3, Euler} from 'three'
import {check} from './motion-glb.js'
import {direccionQ,relieveQ} from './quad-direction.js'
import {abrirGLB} from './face-glb.js'
const V=(...x)=>new Vector3(...x)
const acotar=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const suave=x=>{const t=acotar(x);return t*t*(3-2*t)}
const pulso=(x,a,b)=>Math.exp(-((x-a)**2)/b**2)
const rad=Math.PI/180
// Medias de ciclo y apoyo del miembro posterior en Kano et al. (2016),
// tabla 2, DOI 10.1186/s12917-015-0631-2, CC BY 4.0.
const muestras={
  paso:{periodo:.75,apoyo:.6013},
  trote:{periodo:.43,apoyo:.4046}
}

// Un codo y una rodilla que flexionan hacia el mismo hueco central pueden
// ocupar el mismo punto aunque los cuatro pies tengan apoyos separados.
// En cuerpos cortos el codo se abre al exterior y la rodilla se recoge algo.
// El polo se mantiene en coordenadas del animal durante toda la toma.
export function rescatarCiclo(patas,separacion,longitud){
  const ancho=Math.max(...patas.map(p=>p.ancho))
  const espacio=acotar((longitud*.89+ancho-separacion)/(.36*longitud))
  const giro=espacio*Math.min(.36,Math.atan2(1.05*ancho,.27*longitud))
  const polos=patas.map(({cadena},i)=>{
    const lado=Math.sign(cadena[0].rest.x)|| (i<2?1:-1)
    return lado*(i%2?1:-.21)*Math.tan(giro)
  })
  return {espacio,ancho,polos}
}

export function cicloQ(rig,{accion,referencia,intensidad=1,ritmo=false,rescate=false,fps,inicioVoz,finVoz,frames}){
  check(Number.isFinite(intensidad)&&intensidad>=.6&&intensidad<=1,'Intensidad de locomoción fuera de rango')
  check(['caminar','girar','correr','agacharse','saltar'].includes(accion),'Acción cuadrúpeda no disponible')
  const trotar=accion==='correr',tipo=trotar?'trote':'paso'
  const {patas,h}=rig
  const longitud=Math.min(...patas.map(({cadena:[a,,,b]})=>a.rest.y-b.rest.y))
  const separacion=Math.min(...[0,2].map(i=>patas[i+1].cadena[3].rest.z-patas[i].cadena[3].rest.z))
  const ancho=Math.max(...patas.map(p=>Math.max(p.ancho,p.largoZ)))
  check(longitud>.04*h&&separacion>.08*h,'Proporciones incompatibles con la marcha')
  const esbeltez=acotar(longitud/separacion,.45,1.35)
  const ref=referencia??muestras[tipo]
  check(Number.isFinite(ref.periodo)&&ref.periodo>=.25&&ref.periodo<=2.4&&
        Number.isFinite(ref.apoyo)&&ref.apoyo>=.31&&ref.apoyo<=.82,'Referencia de paso no válida')
  // La velocidad de la captura no se impone al animal. El período escala
  // con la raíz de la longitud de pata y se cuantiza al número de zancadas.
  const duracion=(Math.min(inicioVoz,frames-finVoz)-1)/fps
  const objetivo=ref.periodo*Math.sqrt(longitud/.34)*(1.12-.12*intensidad)
  const fase=trotar?[0,.5,.5,0]:[0,.25,.5,.75]
  const apoyo=acotar(ref.apoyo+(1-intensidad)*.12,trotar?.525:.615,trotar?.59:.70)
  const aire=1-apoyo
  const cola=Math.max(...fase)+aire-1
  const n=acotar(Math.round(duracion/objetivo-cola),1,Math.min(trotar?3:2,Math.max(1,Math.floor(duracion/(trotar?.55:.73)))))
  const ciclos=n+cola,periodo=duracion/ciclos
  const amplitud=Math.min(.433*h,.69*separacion,.69*longitud,Math.max(separacion-ancho*1.25,.25*longitud))
  // Una pata larga admite más recorrido. Los contactos y la presión se vuelven a validar en cada candidato.
  const ampliar=ritmo&&['caminar','girar','correr'].includes(accion)
  const factor=ampliar?1+.13*acotar(longitud/h*1.95,.58,1):1
  const ajuste=rescate?rescatarCiclo(patas,separacion,longitud):null
  const escala=ajuste&&ampliar?1+.16+.025*ajuste.espacio:1
  const paso=amplitud*factor*(trotar?.88:.81)*(.53+.47*intensidad)*escala
  const movilidad=intensidad*(.72+.28*suave((intensidad-.65)/.35))*acotar((longitud/h-.28)*3.2)
  const altura=(ajuste&&ampliar?.92-.06*ajuste.espacio:1)*Math.min((.058+.039*movilidad)*h,(.115+.056*movilidad)*longitud)*
    (.72+.28*intensidad)*(trotar?.78+.24*movilidad:.86+.06*movilidad)*acotar(.82+.21*esbeltez,.85,1.06)
  // Reservar algo de flexión al liberar un apoyo. Un miembro en extensión
  // completa acumula un cambio de ángulo brusco al empezar a recogerse.
  if(ajuste&&ampliar)ajuste.reserva=.022*longitud*(1-.5*ajuste.espacio)
  // Una zancada ocupa un número entero de ventanas pero no tiene por qué
  // agotar todo el plano. El tramo sobrante se reparte entre salida y parada.
  const activo=ajuste&&ampliar?1:acotar(objetivo/periodo*(ampliar?.93:1),1-(ampliar?.16:.10)*intensidad**3,1)
  const flexion=movilidad*(trotar?18:17)*(ampliar?1.24:1)
  return {tipo,accion,origen:referencia?'externa':'Kano 2016, tabla 2',referencia:{periodo:ref.periodo,apoyo:ref.apoyo},
    periodo:periodo*activo,activo,flexion,apoyo,aire,fase,ciclos,n,intensidad,paso,altura,separacion,longitud,esbeltez,
    velocidad:paso*n/duracion,desplazamiento:paso*n,...(ajuste?{rescate:{...ajuste,escala}}:{})}
}

// Progreso de la raíz trapezoidal. La huella apunta al centro temporal del
// próximo apoyo. Al principio y al final las cuatro extremidades quedan fijas.
function progreso(t,d){
  t=acotar(t,0,d)
  const a=Math.min(.7,d*.45)
  return (t<a?t*t/(2*a):t>d-a?d-a-(d-t)**2/(2*a):t-a/2)/(d-a)
}
export function paseo(rig,opciones){
  const {h,patas}=rig,{frames,fps,inicioVoz,finVoz,energia,animo='atento',terreno,accion}=opciones
  const ciclo=cicloQ(rig,opciones)
  const {tipo,n,ciclos,fase,aire,desplazamiento,altura,intensidad,separacion}=ciclo
  const giro=opciones.giro??(accion==='girar'?15:6)
  const dir=direccionQ(rig,{animo,giro,energia,inicioVoz,finVoz,fps},desplazamiento,separacion)
  const piso=relieveQ(terreno)
  const planes=[],apoyos=[],activos=[]
  const guion={...dir.guion,ciclo}
  guion.eventos.push({frame:0,accion},{frame:finVoz,accion})
  const salto=accion==='saltar'
  const vueloF=Math.min(Math.floor((frames-finVoz-1)*.38),Math.max(3,Math.round(.31*fps*Math.sqrt(h/1.15))))
  const centroF=Math.floor(finVoz+(frames-finVoz)*.51)
  const despegar=centroF-Math.floor(vueloF/2)
  if(salto){
    const distancia=Math.min(.205*h,.44*ciclo.longitud,.69*desplazamiento)
    guion.salto={inicio:despegar,fin:despegar+vueloF,altura:9.81*(vueloF/fps)**2/8,distancia}
    guion.eventos.push({frame:despegar,accion:'despegar'},{frame:despegar+vueloF,accion:'aterrizar'})
  }
  for(let i=0;i<frames;i++){
    const salida=i>=finVoz,k=salida?1:0
    const u=salida?(i-finVoz)/(frames-finVoz-1):Math.min(1,i/(inicioVoz-1))
    const saltando=salto&&salida
    const aerea=(i-despegar)/vueloF
    const f=saltando?(aerea>=1?ciclos:0):acotar((u-.5)/ciclo.activo+.5)*ciclos
    const fraccion=saltando?guion.salto.distancia/desplazamiento:1
    // Acelerar antes de despegar, vuelo horizontal uniforme y frenada.
    const avance=saltando?fraccion*progreso(aerea+1,3):progreso(f,ciclos)
    const marcha=suave(f*1.94)*suave((ciclos-f)*1.94)
    const t=(i-inicioVoz)/fps,voz=suave((t+.1)/.4)*suave(((finVoz-i)/fps+.1)/.4)
    let e=0
    const radio=Math.max(2,Math.round(.16*fps))
    for(let j=1-radio;j<radio;j++)e+=(energia?.[i+j]??.45)*(radio-Math.abs(j))/radio**2
    const objetivos=patas.map(({cadena,label,suelo},j)=>{
      const r=f-fase[j],a=acotar(Math.floor(r),0,n-1)
      const tiempo=saltando?acotar(aerea):acotar((r-a)/aire)
      const inicio=a+fase[j],antes=a===0?0:progreso(inicio-.5*ciclo.apoyo,ciclos)
      const despues=a===n-1?1:progreso(inicio+aire+.5*ciclo.apoyo,ciclos)
      const avancePie=ciclo.rescate?.reserva
        ?suave(tiempo)+.45*tiempo**2*(1-tiempo)**2*3*(2*tiempo-1)
        :suave(tiempo)
      const v=saltando?fraccion*suave(tiempo):antes+(despues-antes)*avancePie
      const p=dir.huella(cadena[3].rest,k).lerp(dir.huella(cadena[3].rest,k+1),v)
      const yaw=dir.anclas[k].yaw*(1-v)+dir.anclas[k+1].yaw*v
      const vuelo=tiempo>1e-8&&tiempo<1-1e-8,alto=vuelo?Math.sin(Math.PI*tiempo)**2:0
      const nivel=piso(p.z)
      const impulso=saltando?.72:(j%2?1:.94)*(ciclo.rescate?.reserva?1.04-.08*tiempo:1.10-.2*tiempo)
      p.y+=altura*alto*impulso-suelo+nivel.y
      p.x+=(j<2?1:-1)*.008*h*alto
      if(vuelo)activos[j]=null
      else{
        if(!activos[j]){
          activos[j]={lado:label,inicio:i,ancla:p.toArray()}
          apoyos.push(activos[j])
        }
        activos[j].fin=i+1
      }
      const flexion=saltando?0:ciclo.flexion*alto*(1.28-.56*tiempo)
      const pitch=nivel.pitch-9*alto*Math.sin(2*Math.PI*tiempo)+flexion*.66
      return {p,vuelo,yaw,pitch,flexion:j%2?flexion:-flexion,altura:nivel.y,poloX:ciclo.rescate?.polos[j]}
    })
    const raiz=rig.todos[0].rest.clone()
    const gesto=dir.actuar(i,raiz,salida,avance,marcha)
    const rit=Math.sin(4*Math.PI*(f-.12))*marcha
    const pausa=suave(t*.98)*(1-suave((i-finVoz)/fps*3+.95))
    const bajar=accion==='agacharse'?suave((t+.42)*2.1)*suave(((finVoz-i)/fps+.44)*2.3):0
    const acento=(i-guion.acento)/fps
    const caracter=animo==='alegre'?1:animo==='sereno'?.42:.72
    gesto.bajar=gesto.bajar*intensidad+14*bajar+intensidad*(1.9*rit+.83*Math.sin(t*2.4)*pausa)
    gesto.ladear*=intensidad*(.75+caracter*.44)
    gesto.mirar+=intensidad*(2.3*caracter*pulso(acento,-.22,.16)-1.9*pulso(acento,.26,.23))
    // Preparación de la llegada y retorno diferido. El hocico inicia
    // el gesto, el pecho recibe el peso y la cola lo acompaña después.
    const escucha=voz*(.38+.62*caracter)
    const cambio=escucha*(pulso(acento,-.18,.34)-.7*pulso(acento,.59,.39))
    const orientar=escucha*(pulso(acento,-.31,.27)-.54*pulso(acento,.42,.31))
    gesto.mirar+=4.5*orientar
    gesto.bajar+=2.8*escucha*(pulso(acento,.16,.17)-.53*pulso(acento,-.11,.16))
    gesto.ladear+=2.9*cambio
    raiz.x+=h*.008*cambio
    raiz.y-=h*.0045*escucha*pulso(acento,.18,.27)
    gesto.carga+=1.2*bajar
    gesto.cola={impulso:(.58+caracter*.53+.21*escucha*pulso(acento,.33,.32))*intensidad,frecuencia:2.55+caracter*1.62,rit}
    raiz.y+=objetivos.reduce((s,p)=>s+.25*p.altura,0)
    raiz.y+=h*(.003*Math.sin(2.7*t)-.003*rit-.043*bajar-.002*voz*e)
    const cuadro={objetivos,raiz,voz,pulso:e,marcha,fase:f*4,t,avance:raiz.z-rig.todos[0].rest.z,accion:gesto}
    if(ciclo.rescate?.reserva)cuadro.reserva=ciclo.rescate.reserva*marcha
    if(saltando){
      const vuelo=4*guion.salto.altura*acotar(aerea)*acotar(1-aerea)
      const flexion=acotar(Math.min(1+aerea/1.49,1-(aerea-1)/1.49))
      raiz.y-=.34*h*flexion**2*(1-flexion)
      gesto.bajar+=44*flexion**2*(1-flexion)-3*vuelo/guion.salto.altura
      for(const meta of objetivos)meta.p.y+=vuelo
      cuadro.salto={altura:vuelo}
    }
    planes.push(cuadro)
  }
  return {planes,apoyos,paso:desplazamiento,direccion:guion}
}

// Reconstrucción de la huella en las coordenadas del último hueso.
export function huellasQ(bytes,rig){
  const {doc,leer}=abrirGLB(bytes),a=doc.meshes[0].primitives[0].attributes
  const P=leer(a.POSITION,'VEC3'),W=leer(a.WEIGHTS_0,'VEC4'),J=leer(a.JOINTS_0,'VEC4',[5121,5123])
  return rig.patas.map(({huesos,cadena})=>{
    const pie=cadena[3].rest,lista=[]
    let min=Infinity
    for(let i=0;i<P.length/3;i++)if(J[4*i]===huesos[3]&&W[4*i]>.8){
      min=Math.min(min,P[3*i+1])
      lista.push(i)
    }
    const suela=lista.filter(i=>P[3*i+1]<=min+.009*rig.h).map(i=>V().fromArray(P,i*3).sub(pie))
    if(!suela.length)suela.push(V())
    return ({p,yaw,pitch})=>{
      const q=new Euler(pitch*rad,yaw*rad,0,'YXZ')
      return suela.map(s=>s.clone().applyEuler(q).add(p))
    }
  })
}
