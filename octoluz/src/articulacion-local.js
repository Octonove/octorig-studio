// SPDX-License-Identifier: MIT
// Alineación monótona de grupos escritos con ventanas acústicas de 10 ms.
// Se conserva el audio. El coste combina energía, cruces por cero y duración.
function grupos(frase,lang){
 const letras=frase.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 const unidades=[]
 for(let palabra of letras.split(/[^a-z']+/).filter(Boolean)){
   if(lang==='es')palabra=palabra.replace(/qu/g,'k').replace(/ch/g,'s').replace(/ll/g,'y').replace(/h/g,'').replace(/v/g,'b')
   else palabra=palabra.replace(/igh/g,'ai').replace(/ee|ea/g,'i').replace(/ai|ay/g,'e').replace(/oo/g,'u').replace(/ow|oa/g,'o').replace(/ph/g,'f').replace(/th|sh|ch/g,'s').replace(/([^aeiou])e$/,'$1')
   for(const a of palabra){
     if(a==="'")continue
     const v='mbp'.includes(a)?'A':'fv'.includes(a)?'G':a==='l'?'H':a==='a'?'D':'eiy'.includes(a)?'C':a==='o'?'E':'uw'.includes(a)?'F':'B'
     const peso='CDEF'.includes(v)?1.65:v==='A'?1.08:.87
     if(unidades.at(-1)?.v===v)unidades.at(-1).peso+=.53*peso
     else unidades.push({v,peso})
   }
 }
 return unidades
}
export function alinear(pcm,frase,lang){
 const n=Math.floor(pcm.length/480)
 if(n<10||n>2600||!['es','en'].includes(lang))throw Error('Entrada fonética inválida')
 const letras=grupos(frase,lang)
 if(!letras.length)throw Error('Falta el diálogo')
 const a=[]
 for(let i=0;i<n;i++){
   let tono=0,cruces=0,prev=0
   for(let j=0;j<240;j++){
     const x=pcm.readInt16LE(480*i+2*j)
     tono+=x*x
     if(prev*x<0)cruces++
     prev=x
   }
   a.push({r:Math.sqrt(tono/240),s:Math.min(1,cruces/48)})
 }
 const alto=a.map(x=>x.r).sort((a,b)=>a-b)[Math.floor(n*.92)]
 if(alto<25)throw Error('Sin evidencia acústica')
 const marcas=Array(n).fill('X'),activos=[]
 for(let i=0;i<n;i++){
   const e=(a[i].r*2+(a[i-1]?.r||0)+(a[i+1]?.r||0))/(4*alto)
   if(e>.032)activos.push({i,e:Math.min(1,Math.sqrt(e)),s:a[i].s})
 }
 const N=activos.length,L=letras.length
 if(N<L)throw Error('No hay tiempo para el texto proporcionado')
 const dur=N/letras.reduce((a,x)=>a+x.peso,0)
 let prev=new Float64Array(N+1).fill(Infinity)
 prev[0]=0
 const saltos=[]
 for(const {v,peso} of letras){
   const ideal=peso*dur,salto=new Uint16Array(N+1),coste=new Float64Array(N+1).fill(Infinity)
   const vocal='CDEF'.includes(v)
   for(let j=1;j<=N;j++){
     let suma=0
     for(let k=j-1;k>=Math.max(0,j-Math.ceil(ideal*3+5));k--){
       const {e,s,i}=activos[k]
       suma+=vocal?(1-e)*.85+s*.74:v==='A'?e*.99+s*.67:v==='G'?.74*(1-s)+e*.28:.32*e
       if(k<j-1&&activos[k+1].i-i>7)suma+=4
       const valor=prev[k]+suma+1.6*(j-k-ideal)**2/Math.max(2,ideal)
       if(valor<coste[j]){coste[j]=valor;salto[j]=k}
     }
   }
   prev=coste;saltos.push(salto)
 }
 let j=N
 if(!Number.isFinite(prev[N]))throw Error('No se pudo alinear la toma')
 for(let l=L-1;l>=0;l--){
   const k=saltos[l][j]
   for(let t=activos[k].i;t<=activos[j-1].i;t++)marcas[t]=letras[l].v
   j=k
 }
 // No atravesar las pausas aunque falten letras en una frase muy breve.
 for(let i=1;i<N;i++)if(activos[i].i-activos[i-1].i>=8)marcas.fill('X',activos[i-1].i+1,activos[i].i)
 const mouthCues=[]
 for(let i=0;i<n;i++){
   const value=marcas[i]
   if(mouthCues.at(-1)?.value===value)mouthCues.at(-1).end=(i+1)/100
   else mouthCues.push({start:i/100,end:(i+1)/100,value})
 }
 return {mouthCues,costePorVentana:+(prev[N]/N).toFixed(4)}
}
