// SPDX-License-Identifier: MIT
// Componentes conectados después de unir las costuras con las mismas posiciones.
export function islas(p,t,h){
 const n=p.length/3,grupo=Int32Array.from({length:n},(_,i)=>i),puntos=new Map()
 const buscar=i=>{while(grupo[i]!==i){grupo[i]=grupo[grupo[i]];i=grupo[i]}return i}
 const unir=(i,j)=>{const a=buscar(i),b=buscar(j);if(a!==b)grupo[Math.max(a,b)]=Math.min(a,b)}
 for(let i=0;i<n;i++){
   const k=[0,1,2].map(j=>Math.round(p[3*i+j]*100000/h)).join('/')
   if(puntos.has(k))unir(i,puntos.get(k))
   else puntos.set(k,i)
 }
 for(let i=0;i<t.length;i+=3){unir(t[i],t[i+1]);unir(t[i],t[i+2])}
 const piezas=new Map()
 for(let i=0;i<n;i++){
   const r=buscar(i)
   if(!piezas.has(r))piezas.set(r,{ids:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]})
   const a=piezas.get(r)
   a.ids.push(i)
   for(let j=0;j<3;j++){
     const x=p[3*i+j]/h
     a.min[j]=Math.min(x,a.min[j]);a.max[j]=Math.max(x,a.max[j])
   }
 }
 return [...piezas.values()].map(a=>({...a,centro:a.min.map((x,j)=>(x+a.max[j])/2),tam:a.min.map((x,j)=>a.max[j]-x)}))
}
const limite=(v,a,b)=>Math.max(a,Math.min(v,b))
export function clasificarPiezas(p,h,{tri,raw}){
 const t=Uint32Array.from({length:tri.count},(_,i)=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4))
 const piezas=islas(p,t,h)
 const dorso=[]
 for(let i=0;i<p.length;i+=3)if(Math.abs(p[i])<.055*h&&p[i+1]>.51*h&&p[i+1]<.69*h)dorso.push(p[i+2]/h)
 dorso.sort((x,y)=>x-y)
 const z=dorso.length?(dorso[Math.floor(dorso.length*.08)]+dorso[Math.floor(dorso.length*.92)])/2:0
 const cola=new Set()
 for(const a of piezas){
    const [x,y,d]=a.centro
    if(a.ids.length>12&&a.min[1]>.12&&a.max[1]<.7&&a.min[2]<z-.121&&a.max[2]<z+.01&&
       d<z-.066&&Math.abs(x)<.39&&a.tam[0]<.46&&a.tam[1]<.46&&a.tam[2]<.53)
        for(const i of a.ids)cola.add(i)
 }
 const muestra=cola.size?p.filter((_,k)=>!cola.has(Math.floor(k/3))):p
 return {piezas,cola,muestra,z}
}
export function ajustarPiezas({piezas,cola,z},p,h,joints,{indices,weights,metrics}){
 const clases={},cambio=new Set()
 const cabeza=joints.findIndex(j=>j.name==='Head'),alto=joints[cabeza].position[1]/h
 const etiqueta=(a,tipo)=>{clases[tipo]??={islas:0,vertices:0};clases[tipo].islas++;clases[tipo].vertices+=a.ids.length}
 function fijar(i,id,otro=0,u=0){
   const k=i*4
   if(u>=1){id=otro;otro=0;u=0}
   if(indices[k]!==id||Math.abs(weights[k]-(1-u))>.00001)cambio.add(i)
   indices.set([id,u?otro:0,0,0],k);weights.set([1-u,u,0,0],k)
 }
 for(const a of piezas){
   const [x,y,d]=a.centro,[ancho,altoY,fondo]=a.tam
   if(cola.has(a.ids[0])){etiqueta(a,'apéndice posterior');continue}
   if(a.min[1]>alto-.023&&Math.abs(x)<.18&&ancho<.4){
     etiqueta(a,d>z+.03?'rasgo facial':'cabeza o tocado')
     for(const i of a.ids)fijar(i,cabeza)
   }else if(d>z+.047&&a.min[2]>z+.008&&Math.abs(x)<.092&&a.min[1]>alto-.19&&
     a.max[1]>alto-.008&&a.max[1]<alto+.11&&altoY<.17&&ancho<.19){
     etiqueta(a,'vello o accesorio facial')
     for(const i of a.ids)fijar(i,cabeza)
   }else if(a.min[1]>.275&&a.max[1]<alto&&ancho>.11&&Math.abs(x)<.056&&fondo>.042&&ancho<.35){
     etiqueta(a,'tronco y ropa')
     // Una isla central ancha puede solaparse con el campo del brazo o la falda con ambas piernas.
     for(const i of a.ids){
       const k=i*4
       if(!Array.from(indices.subarray(k,k+4)).some((id,j)=>weights[k+j]>.01&&/Arm|Hand|Shoulder/.test(joints[id].name)))continue
       const y=p[3*i+1]
       let b=0
       while(b<3&&y>joints[b+1].position[1])b++
       fijar(i,b,b+1,limite((y-joints[b].position[1])/(joints[b+1].position[1]-joints[b].position[1]),0,1))
     }
   }else etiqueta(a,'piel o extremidades')
 }
 if(cola.size){
   const base=joints[0].position,ids=[...cola]
   const puntos=ids.map(i=>Array.from(p.subarray(3*i,3*i+3)))
   const radio=a=>Math.hypot(...a.map((v,k)=>v-base[k]))
   const max=Math.max(1e-6,puntos.reduce((r,a)=>Math.max(r,radio(a)),0))
   // Cadena local con pesos lineales a lo largo de la distancia al sacro.
   const n=joints.length
   for(let j=1;j<=4;j++){
     const muestra=puntos.filter(a=>Math.abs(radio(a)/max-j/5)<.136)
     const position=muestra.length?[0,1,2].map(k=>muestra.reduce((s,a)=>s+a[k],0)/muestra.length):base.slice()
     joints.push({name:'Cola'+j,parent:j>1?'Cola'+(j-1):'Hips',position})
   }
   for(const [k,i] of ids.entries()){
      const x=limite(5*radio(puntos[k])/max-.55,0,4),j=Math.min(3,Math.floor(x))
      fijar(i,j?n+j-1:0,n+j,x-j)
   }
 }
 const sumas=new Float64Array(joints.length)
 for(let k=0;k<weights.length;k++)sumas[indices[k]]+=weights[k]
 metrics.influence=Object.fromEntries(joints.map((j,i)=>[j.name,+sumas[i].toFixed(3)]))
 metrics.unused=joints.filter((j,i)=>sumas[i]<.001&&!metrics.passive.includes(j.name)).map(j=>j.name)
 return {clases,cambiados:cambio.size,cola:cola.size}
}

