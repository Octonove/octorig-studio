// SPDX-License-Identifier: MIT
// Busca dos máximos fotométricos compactos en el plano en reposo, sin
// recibir predicciones. Mide la supervivencia del mismo pigmento en cierre.
export function residuoLuminoso(reposo,cierre,n=512){
 const luz=(p,i)=>p[3*i]*.21+p[3*i+1]*.72+p[3*i+2]*.07
 const candidatos=[]
 const anillo=Array.from({length:24},(_,j)=>{
   const a=j*Math.PI/12
   return Math.round(7*Math.cos(a))+n*Math.round(7*Math.sin(a))
 })
 for(let y=10;y<n*.72;y++)for(let x=10;x<n-10;x++){
   const i=y*n+x,v=luz(reposo,i)
   if(v<76||v<luz(reposo,i+1)||v<luz(reposo,i-1)||v<luz(reposo,i-n)||v<luz(reposo,i+n))continue
   const bordes=anillo.map(k=>luz(reposo,i+k)).sort((a,b)=>a-b)
   if(bordes[18]>v*.5||bordes[11]+50>v)continue
   const pixels=[]
   for(let j=-5;j<=5;j++)for(let k=-5;k<=5;k++){
     const q=i+n*j+k
     if(luz(reposo,q)>v*.59)pixels.push(q)
   }
   if(pixels.length<6||pixels.length>77)continue
   candidatos.push({x,y,v,contraste:v-bordes[11],pixels})
 }
 const p=candidatos.sort((a,b)=>b.contraste-a.contraste).slice(0,100)
 let par,mejor=0
 for(const a of p)for(const b of p){
   const d=b.x-a.x
   if(d<.07*n||d>.46*n||Math.abs(b.y-a.y)>.16*d||Math.abs(a.x+b.x-n)>.32*d)continue
   const s=Math.min(a.contraste,b.contraste)-Math.abs(a.y-b.y)-Math.abs(a.x+b.x-n)*.4
   if(s>mejor){mejor=s;par=[a,b]}
 }
 if(!par)return null
 return par.map(({x,y,pixels,contraste})=>{
   const quedan=pixels.filter(i=>luz(cierre,i)>.65*luz(reposo,i)).length
   return {x,y,contraste:+contraste.toFixed(2),muestras:pixels.length,quedan}
 })
}
