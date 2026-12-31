// SPDX-License-Identifier: MIT
import {verificar} from './face-glb.js'
export function sala(wav,{fps,frames,habla,apoyos},duracion){
 const hz=24000,n=Math.round(frames*hz/fps)
 let datos
 for(let i=12;i+8<=wav.length;){
  const k=wav.toString('ascii',i,i+4),z=wav.readUInt32LE(i+4)
  i+=8
  if(k==='fmt ')verificar(wav.readUInt16LE(i)===1&&wav.readUInt16LE(i+2)===1&&wav.readUInt32LE(i+4)===hz&&wav.readUInt16LE(i+14)===16,'Usa WAV PCM16 mono a 24 kHz')
  if(k==='data')datos=wav.subarray(i,i+z)
  i+=z+(z%2)
 }
 verificar(datos&&Math.abs(datos.length/2/hz-duracion)<.005,'No coinciden el audio y sus marcas')
 const voz=new Float64Array(n),s=new Float64Array(n)
 let pico=0,semilla=18976
 const azar=()=>((semilla=Math.imul(1664525,semilla)+1013904223>>>0)/2147483648)-1
 for(let i=0;i<datos.length/2;i++)pico=Math.max(pico,Math.abs(datos.readInt16LE(i*2)))
 verificar(pico>64,'Silencio en la grabación')
 for(let i=0;i<datos.length/2;i++)voz[Math.round(habla*hz/fps)+i]=datos.readInt16LE(i*2)*.79/pico
 // Impactos de suela y breve crujido de las tablas según el contacto calculado.
 for(const {inicio,lado,nivel=1} of apoyos){
  const t0=Math.round(inicio*hz/fps),g=nivel*(.12+.15*Math.min(1,inicio/34))
  let grava=0
  for(let i=0;i<.39*hz&&t0+i<n;i++){
   const t=i/hz,x=azar()
   grava+=.107*(x-grava)
   const golpe=Math.exp(-22*t)*Math.sin(6.283185*t*((lado==='Left'?67:59)+48*Math.exp(-52*t)))
   s[t0+i]+=g*(1-Math.exp(-1200*t))*(golpe+.62*grava*Math.exp(-19*t)+.076*x*Math.exp(-125*t)+.29*grava*Math.exp(-46*Math.abs(t-.084)))
  }
 }
 let aire=0,fuego=0,sala=0
 for(let i=0;i<n;i++){
  const x=azar()
  aire=aire*.974+x*.026
  fuego=.985*fuego+(azar()>.99945?azar()*.024:0)
  sala+=.23*(x-sala)
  s[i]+=(aire*.054+sala*fuego)*Math.min(1,i/420,(n-i)/4500)+voz[i]
 }
 return mezclarSala(s,hz)
}
export function mezclarSala(s,hz){
 const n=s.length
 const out=Buffer.alloc(44+2*n)
 out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16)
 out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(hz,24);out.writeUInt32LE(hz*2,28)
 out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(2*n,40)
 const rebotes=[[311,.079],[481,-.042],[701,.07],[889,.049],[1091,-.046],[1433,.032],[1891,.028],[2357,-.024],[2867,.019],[3691,.014],[4903,.008]]
 for(let i=0;i<n;i++){
  let y=s[i]
  for(const [d,g] of rebotes)if(i>=d)y+=s[i-d]*g
  out.writeInt16LE(Math.round(32600*Math.tanh(1.34*y)),44+2*i)
 }
 return out
}
