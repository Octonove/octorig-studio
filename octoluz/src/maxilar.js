// SPDX-License-Identifier: MIT
// En el marco local de cada arco, los dos canales de mandíbula describen
// y(t) = y0 + fin*t + 4*arco*t*(1-t). Incluir el vértice de la parábola.
export function extremo(y,fin,arco){
 const t=arco>0?Math.max(0,Math.min(1,.5+fin/(8*arco))):fin>0?1:0
 return {y:y+t*fin+4*t*(1-t)*arco,t}
}
export function holgura({xyz,delta},arcadas,m,iA,arco){
 const [cx,cy]=m.center,w=m.width
 const columnas=Array.from({length:6},()=>({techo:Infinity,piso:-Infinity,t:0}))
 for(const [lado,[inicio,n]] of arcadas.entries()){
   for(let i=inicio;i<inicio+n;i++){
     const x=(xyz[i*3]-cx)/w
     const y=(xyz[i*3+1]-cy-4*(m.curve||0)*x*x)/w
     const c=columnas[Math.floor((i-inicio)*6/n)]
     if(!lado)c.techo=Math.min(c.techo,y)
     else{
       const p=extremo(y,(delta[iA].get(i)?.[1]??0)/w,(delta[arco]?.get(i)?.[1]??0)/w)
       if(p.y>c.piso){c.piso=p.y;c.t=p.t}
     }
   }
 }
 const muestras=columnas.map(c=>({margen:c.techo-c.piso,t:c.t}))
 if(!muestras.every(q=>Number.isFinite(q.margen)))throw Error('Arcada incompleta')
 return {minimo:Math.min(...muestras.map(v=>v.margen)),columnas:muestras}
}
// Sólo coronas procedurales. Las dos hileras se desplazan como sólidos,
// sin cambiar las comisuras, la costura, el esqueleto ni la dentadura nativa.
export function equilibrar(interior,arcadas,m,iA,arco,rotacion){
 const antes=holgura(interior,arcadas,m,iA,arco)
 const reserva=.007,desplazar=Math.max(0,reserva-antes.minimo)*.51
 if(desplazar>.04)return {antes,desplazamiento:0,despues:antes,rechazo:'El ajuste excede la cavidad'}
 if(!desplazar)return {antes,desplazamiento:0,despues:antes}
 const {xyz,delta}=interior,original=[]
 for(const [lado,[inicio,n]] of arcadas.entries()){
   for(let i=inicio;i<inicio+n;i++){
     const k=3*i+1
     original.push([i,xyz[k],delta[iA].get(i),delta[arco]?.get(i)])
     xyz[k]+=m.width*desplazar*(lado?-1:1)
     if(lado){
       const [d,c]=rotacion(xyz.slice(k-1,k+2))
       delta[iA].set(i,d)
       delta[arco]?.set(i,c)
     }
   }
 }
 const despues=holgura(interior,arcadas,m,iA,arco)
 if(despues.minimo<.005){
   for(const [i,y,d,c] of original){
     xyz[i*3+1]=y
     for(const [j,v] of [[iA,d],[arco,c]])if(delta[j]){
       if(v)delta[j].set(i,v)
       else delta[j].delete(i)
     }
   }
   return {antes,despues:antes,desplazamiento:0,rechazo:'No hay margen en todo el recorrido'}
 }
 return {antes,despues,desplazamiento:desplazar*m.width}
}
