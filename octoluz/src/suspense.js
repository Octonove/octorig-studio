// SPDX-License-Identifier: MIT
// Una partitura en segundos. La pausa se alarga con reveal, el sobresalto no.
import {choreography} from './motion-curves.js'
import {bake,esqueletoNativo} from './motion.js'
import {unpack,check,makeWriter} from './motion-glb.js'
import {mezclarSala} from './sala.js'

const sat=x=>Math.max(0,Math.min(1,x))
function paso(t,a,b){
  const u=sat((t-a)/(b-a))
  return u*u*(3-2*u)
}
const arco=(t,a,b,c,d)=>paso(t,a,b)*(1-paso(t,c,d))
// Respuesta al escalón de un resorte subamortiguado, continua al arrancar.
function resorte(t,w=18,k=11){
  return t<=0?0:1-Math.exp(-k*t)*(Math.cos(w*t)+k/w*Math.sin(w*t))
}
export function partitura(reveal=4,intensity=1,keys){
  check(Number.isFinite(reveal)&&reveal>=3&&reveal<=12,'reveal must be between 3 and 12 seconds')
  check(Number.isFinite(intensity)&&intensity>=.1&&intensity<=1,'intensity must be between 0.1 and 1')
  // La acción y los archivos empiezan en t=0. Claves de volumen, no de ganancia.
  const air=keys??[[0,.18],[.32*reveal,.79],[.60*reveal,.16],[.73*reveal,.69],[reveal,.69],
    [reveal+.19,1],[reveal+.59,.17],[reveal+.91,.87],[reveal+1.39,.14],
    [reveal+1.92,.72],[reveal+2.9,.18]]
  check(Array.isArray(air)&&air.length>=2&&air.length<=64&&air.every((k,i)=>
    Array.isArray(k)&&k.length===2&&k.every(Number.isFinite)&&k[0]>=0&&k[0]<=reveal+3&&
    k[1]>=0&&k[1]<=1&&(i===0?k[0]===0:k[0]-air[i-1][0]>=.08-1e-8)),
    'Expected 2 to 64 [seconds, volume] pairs starting at zero, at least 80 ms apart, volume 0 to 1')
  function lungs(t){
    let a=air[0]
    for(let i=1;i<air.length;i++){
      const b=air[i]
      if(t<=b[0])return a[1]+(b[1]-a[1])*paso(t,a[0],b[0])
      a=b
    }
    return a[1]
  }
  function at(t){
    const u=t-reveal
    const watch=arco(u,-1.23,-.88,.08,.51)
    const tension=arco(u,-1.03,-.39,.04,.32)
    const shock=(resorte(u)-resorte(u-.27,8,6))*intensity
    const recoil=(resorte(u-.08,11,9)-resorte(u-.41,7,5))*intensity
    const light=arco(u,-1.35,-1.16,-.81,-.65)*.43+arco(u,-.04,.04,.14,.77)
    const eye=arco(u,-1.41,-1.29,.04,.19)
    const blink=arco(u,.015,.085,.133,.255)
    const change=paso(u,0,.32)
    return {air:lungs(t),watch,tension,shock,recoil,light,eye,blink,change}
  }
  return {reveal,intensity,air,at,lungs,seconds:reveal+3}
}

export function actuar(score,t){
  const m=choreography('idle',0)
  const {watch,tension,shock,recoil,air}=score.at(t)
  const breath=air-.18, u=t-score.reveal
  const settle=arco(u,.44,.98,1.39,2.95)*score.intensity
  m.root=[.014*tension,-.013-.048*recoil-.019*settle,-.039*recoil]
  m.torso=[-3.8*breath+6*tension-10*recoil+6*settle,-10*tension+6*recoil,3*tension-3*shock]
  m.look=[25*watch-10*shock+9*settle-1.6*breath,-23*watch+6*shock,6*watch-4*shock]
  for(const [i,h] of m.hands.entries()){
    const s=i?-1:1, raise=i?arco(u,-1.03,-.39,.51,1.52)+.08*settle:0
    h.lift=3*breath+7*recoil+3*raise
    h.forward=4*raise+3*shock
    h.target=[s*(.42-.50*raise+.10*recoil),-.855+.93*raise+(i?-.065:.32)*recoil,.17+.54*raise+.15*recoil]
    h.pole=[s*.75,-.53,-.78]
    h.palma=77*raise
    h.muneca=21*raise-9*recoil
    h.falanges={}
    for(const [j,name] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
      // La ola viaja del meñique al índice. El rig reúne los dedos cosidos.
      const dt=u-(4-j)*.046-(i?0:.10)
      const curl=(resorte(dt-.04,13,10)-resorte(dt-.67,6,5))*score.intensity
      const amount=sat(.24-.19*raise+.025*breath+.49*curl)
      h.falanges[name]=(j?[62,76,45]:[27,39,22]).map(x=>x*amount)
    }
  }
  return m
}

// La derivada del volumen mueve dos bandas de ruido, con silencio al contener el aire.
export function foley(score){
  const hz=24000,n=Math.round(score.seconds*hz),samples=new Float64Array(n)
  let seed=547,low=0,mid=0,high=0
  for(let i=0;i<n;i++){
    const t=i/hz,u=t-score.reveal
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const white=seed/2147483648-1
    low+=.085*(white-low);mid+=.30*(white-mid);high+=.66*(white-high)
    const flow=(score.lungs(t+.002)-score.lungs(t-.002))/.004
    const breath=(flow>0?high-mid:mid-low)*Math.min(1,Math.abs(flow)*.26)
    const impact=u<0?0:Math.min(1,u*190)*Math.exp(-u*8)*
      (.66*Math.sin(2*Math.PI*(48*u+.89*(1-Math.exp(-32*u))))+.31*low+.08*white)
    samples[i]=.62*breath+score.intensity*impact
  }
  return mezclarSala(samples,hz)
}

function face(doc,score,times,morph){
  const tracks=[]
  let found=0
  for(const [node,obj] of doc.nodes.entries()){
    const mesh=doc.meshes?.[obj.mesh], names=mesh?.extras?.targetNames
    if(!Array.isArray(names)||!names.length)continue
    const custom=morph?names.indexOf(morph):-1
    if(custom>=0)found++
    if(custom<0&&!names.some(k=>['lookRight','blinkLeft','blinkRight','jawOpen','browUp'].includes(k)))continue
    const weights=obj.weights??mesh.weights??names.map(()=>0)
    check(weights.length===names.length&&mesh.primitives.every(p=>p.targets?.length===names.length),'Invalid face targets')
    const values=times.flatMap(t=>{
      const s=score.at(t),controls={lookRight:.51*s.eye,lookDown:.45*s.eye,
        blinkLeft:s.blink,blinkRight:s.blink,jawOpen:.45*sat(s.shock),browUp:.79*s.tension}
      return names.map((k,i)=>i===custom?s.change:Object.hasOwn(controls,k)?controls[k]:weights[i])
    })
    tracks.push({node,path:'weights',values,width:names.length})
  }
  check(!morph||found===1,'The requested reveal shape must occur on exactly one mesh node')
  return tracks
}

export function suspense(bytes,{reveal,intensity,morph,air}={}){
  const fps=24
  if(reveal!==undefined)check(Number.isFinite(reveal)&&reveal>=3&&reveal<=12,'Expected a reveal at 3 to 12 seconds')
  const score=partitura(reveal===undefined?4:Math.round(reveal*fps)/fps,intensity,air)
  const asset=unpack(bytes),rig=esqueletoNativo(asset.doc),writer=makeWriter(asset)
  check(!asset.doc.animations?.some(a=>a.name==='suspense'),'Use the original character. A suspense clip already exists')
  const clip=bake(rig,'suspense',fps,writer,score.seconds,t=>actuar(score,t),
    times=>face(asset.doc,score,times,morph))
  const timing={fps,seconds:score.seconds,reveal:score.reveal,intensity:score.intensity,
    air:score.air,frames:Array.from({length:clip.samples},(_,i)=>({t:i/fps,...score.at(i/fps)}))}
  return {glb:writer.finish(),wav:foley(score),timing,clip}
}
