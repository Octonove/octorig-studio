// SPDX-License-Identifier: MIT
import {choreography} from './motion-curves.js'
import {check} from './motion-glb.js'
import {actuar,dirigir} from './motion-direction.js'
const clamp=x=>Math.max(0,Math.min(1,x))
const suave=x=>clamp(x)**2*(3-2*clamp(x))
const {PI,sin,cos}=Math
const lados=['Left','Right']

export function planificar(rig,{frames,fps,inicioVoz,finVoz,energia,animo,dinamico=false}){
  const n=Math.round(fps*1.8)
  check([frames,fps,inicioVoz,finVoz].every(Number.isInteger)&&fps>=12&&fps<=120&&
    frames<=Math.min(7200,fps*60)&&inicioVoz>=n+1&&finVoz>inicioVoz&&frames-finVoz>=n+1,
    'La actuación requiere entre 12 y 120 fps, hasta 60 s y margen para caminar antes y después de la voz')
  if(energia!==undefined)check(energia.length===frames&&energia.every(x=>Number.isFinite(x)&&x>=0&&x<=1),'Energía incompatible con la actuación')
  const {limbs,scale}=rig
  const piernas=limbs.map(({leg:[,k,f]})=>(k.offset.length()+f.offset.length())/scale)
  const longitud=Math.min(...piernas)
  const falda=dinamico&&rig.prendas?.dobladillo
  const paso=longitud*(falda ? .21 : .415)
  const cruce=limbs.map(l=>Math.abs(l.leg[2].rest.x)/scale)
  const apoyos=[],activos=[null,null],planes=[]
  const duracion=(finVoz-inicioVoz)/fps
  const direccion=dinamico?dirigir({fps,inicioVoz,finVoz,energia,animo}):null
  if(direccion)direccion.mangasUnidas=rig.mangasUnidas??[]
  if(direccion&&rig.prendas?.manosJuntas)direccion.manosJuntas=true
  for(let f=0;f<frames;f++){
    const m=choreography('idle',0)
    const salida=f>=finVoz
    const reloj=clamp((salida?f-finVoz:f)/(dinamico?Math.min(n+2,inicioVoz,frames-finVoz-1):n))
    const fase=4*reloj+(dinamico?.043*sin(2*PI*reloj):0)
    const acumulado=salida?3:0
    // Posición y velocidad continuas, aceleración al primer paso y
    // frenada en el último. La raíz nunca se devuelve al origen.
    const avance=fase<1?fase*fase*.5:fase>3?3-(4-fase)**2*.5:fase-.5
    const t=(f-inicioVoz)/fps
    const voz=suave((t+.16)/.55)*suave((duracion+.16-t)/.55)
    const marcha=suave(fase/.81)*suave((4-fase)/.81)
    const balanceo=-sin(PI*fase)*suave(fase/.45)*suave((4-fase)/.45)
    const carga=Math.min(longitud*.107,cruce[balanceo>0?0:1]*.74)
    const oscilacion=cos(PI*fase)*marcha
    // Anticipar unas décimas el gesto sin seguir el ruido de cada sílaba.
    let pulso=0
    if(!dinamico&&energia){
      const radio=Math.max(2,Math.round(.22*fps)),centro=f+Math.round(.10*fps)
      for(let j=1-radio;j<radio;j++)pulso+=(energia[centro+j]??0)*(radio-Math.abs(j))/(radio*radio)
    }
    const acento=sin(2*PI*t*.87)+.46*sin(2*PI*t*1.29)+(energia?1.04*(pulso-.48):0)
    m.root=[balanceo*carga+voz*.016*sin(t*2.7),
      longitud*(-.023-.021*oscilacion**2)+voz*.003*sin(t*3.1),
      (acumulado+avance)*paso]
    m.hips=[0,5.5*oscilacion+voz*2.8,-1.7*balanceo]
    m.torso=[marcha*4+voz*(1+1.4*acento),-11*oscilacion+voz*(5.2+3.1*sin(t*2.2)),3*balanceo+voz*1.6*sin(t*2.8)]
    // pose() compensa en cuello y cabeza el giro del pecho. La mirada
    // es la dirección del cráneo, no hay rotación independiente del iris.
    m.look=[1.6*marcha+voz*(2*acento-.8),-1.6*oscilacion+voz*2.8*sin(t*2.1),voz*1.8*cos(t*2.7)]
    for(let i=0;i<2;i++){
      const s=i?-1:1,anterior=i===0?0:1
      const margen=dinamico?.077:.105
      const u=suave((fase-anterior-margen)/(1-2*margen))
      const v=suave((fase-anterior-2-margen)/(1-2*margen))
      const tramo=(u>0&&u<1)?u:v
      const arco=sin(PI*tramo)
      const z=acumulado+(i===0?u+2*v:2*u+v)
      m.feet[i].p=[s*.018*arco,longitud*.105*arco,z*paso]
      m.feet[i].pitch=arco*(5-10*tramo)
      if(dinamico){
        const talon=arco*(1-tramo),punta=arco*tramo
        m.feet[i].p=[s*.013*arco,longitud*(.082*talon+.052*punta),z*paso]
        m.feet[i].pitch=12*talon-9*punta
      }
      const plantado=(u===0||u===1)&&(v===0||v===1)
      if(!plantado)activos[i]=null
      else{
        if(!activos[i]){
          const ancla=limbs[i].leg[2].rest.toArray().map((a,k)=>a+m.feet[i].p[k]*scale)
          activos[i]={lado:lados[i],inicio:f,ancla}
          apoyos.push(activos[i])
        }
        activos[i].fin=f+1
      }
      if(dinamico)continue
      const h=m.hands[i]
      const gesto=voz*(energia ? .62+.51*pulso : 1)*(.63+.31*sin(t*3.38+s*1.14)+.055*cos(t*8.15))
      const frente=.112+s*.318*oscilacion
      h.target=[s*(.25+.049*marcha+.13*gesto),-.93+.1*marcha+.66*gesto,
        frente+(.684-frente)*gesto]
      h.pole=[s*(.47+.16*gesto),-.34-.52*gesto,-1]
      h.curl=.27-.18*gesto
      h.lift=3.8*gesto
      h.forward=5.1*gesto
      h.reach=.29*gesto
    }
    m.cola=t*4.8
    if(!dinamico&&(animo==='alegre'||animo==='atento')){
      m.look[0]+=voz*(animo==='alegre'?-2.4:2.1)
      m.look[2]+=voz*(animo==='alegre'?2.8:-3.8)
      m.hands[0].target[1]+=voz*(animo==='alegre' ? .095:-.055)
      m.hands[1].target[2]-=voz*.069
    }
    if(direccion)actuar(m,direccion,f,fps,inicioVoz,finVoz,fase)
    planes.push(m)
  }
  return {planes,apoyos,paso:paso*scale,direccion}
}
