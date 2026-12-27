// SPDX-License-Identifier: MIT
// Diagnóstico conservador del sonido real. Todos los índices de tiempo están en bloques de 10 ms a 24 kHz.
const mediana=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
// La recurrencia de segundo orden de un seno puro tiene un residuo mínimo.
// Requiere además frecuencia alta estable, aislamiento temporal y voz posterior.
export function avisoTonal(a,activos){
  if(activos.length<27||activos[0]>35)return
  const p=activos.findIndex((t,i)=>i>0&&t-activos[i-1]>22)
  if(p<12||activos[p-1]>150||activos.length-p<13)return
  const tonos=[]
  const rms=t=>{let suma=0;for(let i=240*t;i<240*(t+1);i++)suma+=a[i]*a[i];return Math.sqrt(suma/240)}
  const tramo=activos.slice(0,p),pico=Math.max(...tramo.map(rms))
  const fuertes=tramo.filter(t=>rms(t)>.18*pico)
  if(fuertes.length<10)return
  for(const t of fuertes){
    let xx=0,xy=0,yy=0
    for(let i=240*t+1;i<240*(t+1)-1;i++){
      const x=2*a[i],y=a[i-1]+a[i+1]
      xx+=x*x;xy+=x*y;yy+=y*y
    }
    const c=xy/xx
    if(1-xy*xy/(xx*yy)<.007&&Math.abs(c)<1)tonos.push(Math.acos(c)*12000/Math.PI)
  }
  const f=mediana(tonos)
  if(f>900&&tonos.filter(h=>Math.abs(h-f)<.026*f).length>.78*fuertes.length)
    return {fin:activos[p-1]+1,hz:Math.round(f)}
}
export function firmaVocal(pcm){
 const a=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2)
 const tonos=[]
 for(let i=0;i+1200<=a.length;i+=240){
    let x=0
    for(let t=0;t<816;t+=2)x+=a[i+t]**2
    if(x<408*450**2)continue
    let mejor=.64,hz=0,antes=0,anterior=0
    for(let d=55;d<=350;d++){
      let y=0,z=0
      for(let t=0;t<816;t+=2){const b=a[i+t+d];y+=b*b;z+=a[i+t]*b}
      const r=z/Math.sqrt(x*y+1)
      if(anterior>antes&&anterior>=r&&anterior>mejor){
        hz=24000/(d-1)
        mejor=anterior+.075
      }
      antes=anterior;anterior=r
    }
    if(hz)tonos.push(hz)
 }
 const m=mediana(tonos)
 return {ventanas:tonos.length,medianaHz:tonos.length<7?null:Math.round(m*10)/10}
}
export function cotejarVoces(a,b){
  const x=a.medianaHz,y=b.medianaHz
  if(!x||!y||![x,y].every(h=>Number.isFinite(h)&&h>0))return {estado:'sin evidencia'}
  const diferencia=12*Math.abs(Math.log2(x/y))
  return {diferenciaSemitonos:+diferencia.toFixed(2),estado:diferencia>4?'revisar registro':'registro próximo',advertencia:'La frecuencia no verifica la identidad de un hablante.'}
}
