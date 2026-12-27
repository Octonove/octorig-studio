import {articular} from './articular-031.js'
import {labial} from './sincronia.js'
import {verificar} from './face-glb.js'

export const faceControls=Object.freeze(['Mandibula','Sellar','Redondear','Estirar','Morder','Lengua','Parpadeo','Ceja','MiradaI','MiradaD','Duda'])
const limitar=x=>Math.max(0,Math.min(1,x))
export function suave(a,b,x){
  const u=limitar((x-a)/(b-a))
  return u*u*(3-2*u)
}

// Lectura PCM local. La energía modula la mandíbula sin cambiar los límites de los visemas.
export function voiceEnvelope(wav,fps=30){
  verificar(Buffer.isBuffer(wav)&&wav.length>=44&&wav.toString('ascii',0,4)==='RIFF'&&wav.toString('ascii',8,12)==='WAVE','Se requiere WAV PCM16')
  verificar(Number.isInteger(fps)&&fps>=1&&fps<=120,'Frecuencia inválida')
  let canales,hz,inicio,bytes
  for(let i=12;i+8<=wav.length;){
    const tag=wav.toString('ascii',i,i+4),n=wav.readUInt32LE(i+4)
    i+=8
    verificar(i+n<=wav.length,'WAV truncado')
    if(tag==='fmt '){
      verificar(n>=16&&wav.readUInt16LE(i)===1&&wav.readUInt16LE(i+14)===16,'Se requiere PCM16')
      canales=wav.readUInt16LE(i+2)
      hz=wav.readUInt32LE(i+4)
    }
    if(tag==='data'){inicio=i;bytes=n}
    i+=n+(n%2)
  }
  verificar((canales===1||canales===2)&&hz>=8000&&hz<=96000&&bytes>0&&bytes<=120*hz*2*canales,'WAV inválido o mayor de 120 segundos')
  const cuadros=Math.ceil(bytes*fps/(hz*2*canales)),valores=[]
  for(let f=0;f<cuadros;f++){
    const a=2*canales*Math.floor(f*hz/fps)
    const b=Math.min(bytes,2*canales*Math.floor((f+1)*hz/fps))
    let cuadrado=0
    for(let i=a;i+1<b;i+=2)cuadrado+=wav.readInt16LE(inicio+i)**2
    valores.push(Math.sqrt(2*cuadrado/(b-a)))
  }
  const alto=Math.max(1,[...valores].sort((a,b)=>a-b)[Math.floor(valores.length*.92)])
  return valores.map((x,i)=>{
    const media=(2*x+(valores[i-1]??x)+(valores[i+1]??x))/4
    return limitar((media/alto-.022)/.978)**.65
  })
}

// Apertura, cierre, redondeo, extensión lateral, labiodental y punta de lengua.
const visemas={
  A:[0,1,0,0,0,0],B:[.32,.08,0,.2,0,0],C:[.76,0,0,.46,0,.12],
  D:[.98,0,0,.1,0,.11],E:[.49,0,.77,0,0,.05],F:[.25,0,1,0,0,0],
  G:[.17,0,0,.12,.87,0],H:[.52,0,.06,.25,0,.89],X:[0,.48,0,0,0,0]
}
export function actuacion(cues,fps){
  verificar(Number.isInteger(fps)&&fps>=1&&fps<=120,'Usa entre 1 y 120 fotogramas por segundo')
  const marcas=cues?.mouthCues
  verificar(Array.isArray(marcas)&&marcas.length>=1&&marcas.length<=8000,'Faltan marcas de boca válidas')
  const duracion=cues.duration??marcas.at(-1)?.end
  verificar(Number.isFinite(duracion)&&duracion>0&&duracion<=120,'Duración fuera del intervalo admitido')
  let anterior=0
  for(const m of marcas){
    verificar(Number.isFinite(m?.start)&&m.start>=anterior-1e-6&&Number.isFinite(m.end)&&m.end>m.start&&m.end<=duracion+.03&&
      typeof m.value==='string'&&Object.hasOwn(visemas,m.value),'Marcas de boca superpuestas, fuera de rango o desconocidas')
    anterior=m.end
  }
  const energia=cues.energy
  verificar(energia===undefined||Array.isArray(energia)&&energia.length&&energia.every(x=>Number.isFinite(x)&&x>=0&&x<=1),'Energía de voz inválida')
  const pulso=cues.pulso
  verificar(pulso===undefined||Array.isArray(pulso)&&pulso.length===Math.ceil(duracion*fps)&&pulso.every(x=>Number.isFinite(x)&&x>=0&&x<=1),'Pulso de voz no válido')
  const cierres=pulso?labial(marcas,fps,pulso).cierres:null
  const pausa=marcas.find(m=>m.value==='X'&&m.end-m.start>.12&&(m.start+m.end)*.5>.65&&m.start<3.6)
  const instante=pausa?(pausa.start+pausa.end)*.5:Math.min(1.76,duracion*.58)
  const primerCierre=Math.round(Math.max(.18,Math.min(duracion-.22,instante))*fps)
  const intervalo=Math.round(3.28*fps)
  const tiempos=[],valores=[]
  let gesto=0
  const pico=(t,a,b,c)=>suave(a,b,t)*(1-suave(b,c,t))
  function pose(t){
    let inicio=0,fin=marcas.length
    while(inicio<fin){
      const centro=(inicio+fin)>>>1
      if(marcas[centro].end<=t)inicio=centro+1
      else fin=centro
    }
    const m=marcas[inicio]
    return m&&m.start<=t?visemas[m.value]:visemas.X
  }
  for(let f=0;f<=Math.ceil(duracion*fps);f++){
    const t=Math.min(f/fps,duracion)
    if(tiempos.length&&Math.fround(t)<=tiempos.at(-1))continue
    tiempos.push(Math.fround(t))
    // Una ventana corta anticipa la vocal, pero nunca borra un cierre bilabial.
    const pesos=[0,0,0,0,0,0]
    let cierre=0
    for(const [delta,w] of [[-.042,.09],[-.018,.21],[0,.36],[.024,.23],[.055,.11]]){
      const muestra=pose(t+delta)
      for(let d=0;d<6;d++)pesos[d]+=muestra[d]*w
      if(muestra===visemas.A)cierre=Math.max(cierre,1-suave(.012,.06,Math.abs(delta)))
    }
    const nivel=energia?energia[Math.min(f,energia.length-1)]:.83
    if(cierres?.has(f))cierre=1
    let abrir=pesos[0]*(.26+.84*nivel)*(1-cierre)
    if(pulso){
      const acento=.55*(pulso[f]??0)+.34*(pulso[f+1]??0)+.11*(pulso[f-1]??0)
      const voz=Math.min(1,pesos[0]*2.7)
      const redondo=1-.55*pesos[2]-.5*pesos[4]
      abrir=abrir*.64+.36*acento*voz*redondo*(1-cierre)
    }
    const centro=primerCierre+Math.max(0,Math.round((f-primerCierre)/intervalo))*intervalo
    const parpadeo=centro/fps<=duracion-.14?pico((f-centro)/fps,-.095,0,.14):0
    const giro=.74*pico(t,.36,.53,1.27)-.65*pico(t,2.1,2.22,2.98)
    gesto+=(nivel-gesto)*(1-Math.exp(-7/fps))
    valores.push(limitar(abrir),Math.max(cierre,pesos[1]),pesos[2],pesos[3],pesos[4],pesos[5],parpadeo,
      limitar((.09+.55*gesto+.28*pico(t,.43,1.12,1.79))*(1-parpadeo*.7)),Math.max(0,giro),Math.max(0,-giro),
      .57*pico(t,1.48,2.3,3.8))
  }
  if(pulso)articular(valores,faceControls.length,fps,cierres)
  return {tiempos:new Float32Array(tiempos),valores:new Float32Array(valores),duracion}
}
