// SPDX-License-Identifier: MIT
// Partitura para el clip de actuación. Los acentos se eligen una sola
// vez por frase, antes del cálculo de equilibrio y de las colisiones.
const {sin,cos,PI}=Math
const limitar=x=>Math.max(0,Math.min(1,x))
function suave(t){
  const u=limitar(t)
  return u*u*u*(10+u*(6*u-15))
}
const gesto=(t,a,b,c,d)=>suave((t-a)/(b-a))*suave((d-t)/(d-c))

export function dirigir({fps,inicioVoz,finVoz,energia,animo}){
  const alegre=animo==='alegre',atento=animo==='atento'
  const lapso=alegre?.81:atento?1.12:.96
  const r=Math.max(1,Math.round(.13*fps))
  const energiaLocal=f=>{
    let e=0
    for(let k=1-r;k<r;k++)e+=(energia?.[f+k]??0)*(r-Math.abs(k))/(r*r)
    return e
  }
  const picos=[]
  const n=finVoz-inicioVoz
  for(let f=inicioVoz;f<finVoz;f++){
    const fuerza=energiaLocal(f)
    if(fuerza>.12&&fuerza>=energiaLocal(f-1)&&fuerza>energiaLocal(f+1))
      picos.push({f,fuerza})
  }
  const elegidos=[]
  for(const p of picos.sort((a,b)=>b.fuerza-a.fuerza)){
    if(elegidos.every(a=>Math.abs(p.f-a.f)>fps*lapso))elegidos.push(p)
  }
  if(!energia)for(let f=inicioVoz+Math.floor(Math.min(.43*fps,n*.5));f<finVoz;f+=Math.ceil(fps*lapso))elegidos.push({f,fuerza:.7})
  const intenciones=alegre?['presentar','abrir','subrayar']:atento?['concretar','subrayar','ofrecer']:['ofrecer','concretar','abrir']
  const acentos=elegidos.sort((a,b)=>a.f-b.f).map(({f,fuerza},i)=>({
    frame:f,intensidad:.53+.47*fuerza,mano:(i+Number(atento))%2,accion:intenciones[i%3]
  }))
  return {animo,acentos}
}

// Gesto de arco con recogida previa, apertura de dedos antes del golpe
// de voz, respuesta de cabeza y recuperación retardada de la muñeca.
export function actuar(m,{acentos,animo,mangasUnidas=[]},f,fps,inicio,fin,fase){
  const t=(f-inicio)/fps,d=(fin-inicio)/fps
  const feliz=animo==='alegre',atento=animo==='atento'
  const sostener=gesto(t,-.32,.37,d-.24,d+.35)
  const paso=gesto(fase,0,.76,3.06,4),ciclo=PI*fase
  const giro=cos(ciclo-.22)*paso,carga=-sin(ciclo)*paso
  const respirar=sin(2*PI*t*.32)*sostener
  const impulso=gesto(t,d-.32,d+.06,d+.13,d+.54)
  const freno=gesto(t,-.67,-.29,-.20,.16)
  const orientacion=atento?-1:1
  const manos=m.hands
  const energia=feliz?1:atento?.86:.8
  const oscilacion=cos(ciclo-.34)*paso
  m.hips=[1.2*paso,5.8*giro+orientacion*2.7*sostener,-2.5*carga]
  m.torso=[2.6*paso+.68*respirar+3*impulso-2*freno,-11.8*cos(ciclo-.41)*paso+orientacion*3*sostener,4.1*carga]
  m.look=[1.5*paso-.52*respirar+(atento?2.3:-1.7)*sostener+2*impulso,
    -1.6*oscilacion+orientacion*(4.1*freno-5.8*impulso),-.7*carga+(feliz?1.5:-1)*sostener]
  m.root[1]-=.011*freno+.014*impulso
  m.root[1]+=.019*gesto(t,-.25,.33,d-.33,d+.25)
  m.transferencia=0
  for(let i=0;i<2;i++){
    const s=i?-1:1,h=manos[i],vaiven=s*oscilacion
    const z=.128+.30*vaiven
    // Radio casi constante respecto al hombro durante la marcha. Evita
    // entrar o salir de la singularidad del codo en cada balanceo.
    h.target=[s*(.331+.022*paso),-Math.sqrt(.794-z*z)+.127*sostener,z+.167*sostener]
    h.pole=[s*.48,-.41,-1]
    h.curl=.27-.09*sostener
    h.forward=1.6*vaiven
    h.lift=.61*respirar
    h.muneca=5*s*sin(ciclo-.73)*paso
    h.reach=0
    h.palma=0
  }
  for(const {mano,accion,frame,intensidad} of acentos){
    const a=(f-frame)/fps
    if(a<-.87||a>.93)continue
    const s=mano?-1:1,k=energia*intensidad
    const abierto=accion==='abrir',alto=accion==='presentar'
    const foco=gesto(a,-.52,-.16,.01,.46)*k
    const anticipar=gesto(a,-.66,-.39,-.32,-.05)*k
    const ataque=gesto(a,-.54,-.024,.084,.65)*k
    const peso=gesto(a,-.67,-.18,.06,.72)*k
    const responder=gesto(a,-.16,.079,.12,.43)*k
    const eco=gesto(a,-.24,.088,.15,.68)*k
    m.transferencia+=s*peso
    m.hips[1]+=s*(2.5*anticipar-2.7*peso)
    m.torso[1]+=s*(5.2*anticipar-9.4*foco+2.7*eco)
    m.torso[2]+=s*(2.8*peso-1.6*responder)
    m.look[0]+=4.4*responder-2.4*foco
    m.look[1]+=s*((alto?9:5.7)*foco-2.4*eco)
    m.look[2]+=s*(2.9*foco-1.6*responder)
    for(let i=0;i<2;i++){
      const h=manos[i],signo=i?-1:1
      const aMano=i===mano?1:abierto?.87:alto?.32:.17
      const ancho=abierto?.19:alto?.084:accion==='concretar'?-.147:-.117
      const elevacion=alto?.74:abierto?.49:accion==='concretar'?.54:.38
      const largo=abierto?.22:accion==='ofrecer'?.39:.30
      h.target[0]+=signo*aMano*(ancho*ataque+.14*(foco-ataque)+.065*anticipar)
      h.target[1]+=aMano*(elevacion*ataque+.067*(foco-eco)-.057*anticipar)
      h.target[2]+=aMano*(largo*ataque+.082*(eco-ataque)-.054*anticipar)
      h.pole[0]+=signo*aMano*(.31*foco)
      h.pole[1]-=aMano*.61*ataque
      h.lift+=aMano*((alto?10:6)*foco-1.7*anticipar)
      h.forward+=aMano*7*peso
      h.curl=Math.max(.035,h.curl+aMano*(.15*anticipar-.154*foco+.076*responder))
      h.palma+=aMano*(accion==='subrayar'?17:54)*ataque
      h.muneca+=aMano*(12*eco-8*foco)
    }
  }
  for(const [i,h] of manos.entries()){
    // Una manga soldada al cuerpo carece de axila libre. Se conserva
    // el gesto de muñeca y se reduce la excursión del brazo completo.
    if(mangasUnidas.includes(i?'Right':'Left')){
      const s=i?-1:1
      h.target=[s*.211+h.target[0]*.23,-.76+h.target[1]*.19,.09+h.target[2]*.27]
      h.palma*=.37
      h.lift*=.3
      h.forward*=.4
    }
    const r=Math.hypot(...h.target)
    if(r>.966)h.target=h.target.map(x=>x*.966/r)
  }
}
