// SPDX-License-Identifier: MIT
import {verificar} from './face-glb.js'
import {faceControls,suave} from './face-voice.js'

// Conservar la sonrisa de reposo del modelo en los clips corporales. El clip
// hablado interpreta la apertura desde el espacio entre dientes de esa sonrisa.
export function ajustarCierre(perfil,valores){
  if(!perfil.auto||perfil.mode!=='open')return
  for(let n=0;n<valores.length;n+=faceControls.length){
    const bilabial=valores[n+1]
    // Los labios ya están separados en la malla de reposo. Para un fonema
    // bilabial, llévalos al contacto. En pausa deja un poco de aire.
    const neutro=perfil.exposedTeeth?.82:.94
    const sello=neutro*(1-suave(0,.82,valores[n]))
    valores[n+1]=Math.max(bilabial,sello)
  }
}

// Funciones en el mismo espacio local que el rig normalizado de los labios.
// La semianchura entre comisuras equivale a 24 unidades.
export function prepararBoca(perfil,unidad,oy){
  const {mode='closed',mouthHeight,exposedTeeth=false,eyeClosed=false}=perfil
  verificar(['closed','beard','mask','open'].includes(mode)&&typeof exposedTeeth==='boolean'&&typeof eyeClosed==='boolean',
    'Modo de boca o rasgo ocular no admitido')
  verificar(mouthHeight===undefined||Number.isFinite(mouthHeight)&&mouthHeight>=0&&mouthHeight<=unidad*72,
    'Altura de boca fuera de proporción')
  const abierta=mode==='open',tapada=mode==='mask',barba=mode==='beard'
  const dientes=abierta&&exposedTeeth
  const cortar=!(tapada||abierta&&!dientes)
  const altura=Math.min(36,Math.max(4,mouthHeight/unidad||(tapada?22:14)))
  const recorrido=Math.min(1.18,Math.max(.63,oy/58))
  const compacta=barba||dientes

  function deformar(d,{x,y,z,superior,rotY,rotZ,labio,abertura}){
    if(!tapada&&!abierta&&!barba)return
    const lateral=suave(43,19,Math.abs(x))
    // Los salientes muy próximos a la cámara y por encima del mentón
    // corresponden a protecciones o al extremo de la nariz.
    const saliente=suave(5,11,z)*suave(-3,2,y)
    const frente=suave(-54,-16,z)*(1-saliente)
    const banda=lateral*frente*suave(-Math.max(32,oy*.9),-Math.max(21,oy*.4),y)
    const interior=suave(26,12,Math.abs(x))*frente
    if(tapada){
      // La prenda permanece cerrada. La mitad inferior sigue el mentón,
      // la tela libre se separa y frunce sobre el aire de la articulación.
      const fondo=suave(-27,-altura*.39,y)*suave(Math.min(.67*oy,altura*.91),altura*.17,y)
      const aire=interior*fondo
      const arrastre=banda*suave(.46*altura,-.31*altura,y)
      d[0]=[-x*aire*.06,rotY*arrastre*.87,rotZ*arrastre*.43+aire*4.4]
      d[1]=[0,arrastre*1.3,-aire*1.6]
      d[2]=[-x*aire*.15,aire*.76,aire*4.05]
      d[3]=[x*aire*.088,aire*1.32,-aire*.9]
      d[4]=[0,arrastre*1.85,-aire*1.2]
      d[5]=[0,0,.7*aire]
      return
    }

    if(barba){
      // Reducir el movimiento de la zona pilosa sobre el labio superior.
      // El pelo inferior comparte el descenso y no queda suspendido.
      d[0][1]*=.83-(superior?.32*abertura:0)
      d[0][2]*=.48
      d[1][2]*=.5
      d[2]=[-x*labio*.22,d[2][1]*.7,d[2][2]*.73]
      d[3][0]*=.76
      d[3][1]*=.53
      d[4][1]*=abertura
      d[4][2]*=abertura
      return
    }

    // Si hay cavidad, plegar la apertura existente desplazando la mandíbula
    // y comprimiendo gradualmente la dentadura dentro de la ranura. La zona
    // posterior de la nariz y las órbitas se quedan fuera del pliegue.
    const mitad=.5*altura
    const plano=Math.max(-1,Math.min(1,y/mitad))
    const caida=suave(Math.min(oy*.77,altura+9),.48*altura,y)
    const sonrisa=suave(29,13,Math.abs(x))*frente*caida*suave(-Math.max(39,oy*.94),-altura*.66,y)
    const cierre=sonrisa*(dientes?.73:.88)
    const presion=interior*suave(altura*.94+6,mitad,Math.abs(y))
    const abajo=suave(.8,-.81,plano)
    const giro=dientes?(superior?0:1):abajo
    const torque=1-abertura
    const mandibula=banda*((1-torque)*giro+torque*suave(mitad,-mitad,y))
    const apertura=recorrido*(dientes?1:.66)
    d[0]=[0,mandibula*rotY*apertura+abertura*presion*1.35*(1-giro),
      mandibula*rotZ*apertura*.64+presion*.18]
    // Las defensas sobresalientes de la arcada inferior acompañan el
    // mentón sin comprimirse tanto como el resto de la ranura.
    const defensa=dientes?0:suave(8,12,Math.abs(x))*suave(18,15,Math.abs(x))*
      suave(-4,-.5,z)*suave(1,-2,y)
    const sellado=plano+(Math.min(plano,-.69)-plano)*.64*defensa
    d[1]=[0,-mitad*(sellado-.21)*cierre,1.6*presion]
    d[2]=[-x*presion*.23,0,presion*5.1]
    d[3]=[x*presion*.14,torque*presion*1.35,-presion*.95]
    d[4]=[0,presion*abajo*1.28,-presion*abajo*1.65]
    d[5]=[0,.62*presion*abajo,1.02*presion*abajo]
  }
  return {mode,cortar,compacta,altura,deformar,eyeClosed}
}
