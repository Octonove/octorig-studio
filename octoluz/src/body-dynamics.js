// SPDX-License-Identifier: MIT
// Péndulo invertido lineal con altura de referencia constante.
// Centro - altura/g * aceleración = punto de apoyo objetivo.
export function resolverZMP(puntos,altura,fps){
 const k=altura/9.81*fps*fps,n=puntos.length
 if(!(n>2&&k>0&&Number.isFinite(k)&&puntos.every(Number.isFinite)))throw Error('Trayectoria ZMP no válida')
 const b=new Float64Array(n),x=new Float64Array(n)
 x[0]=puntos[0];x[n-1]=puntos[n-1]
 for(let i=1;i<n-1;i++){
   const divisor=1+2*k+k*b[i-1]
   b[i]=-k/divisor
   x[i]=(puntos[i]+k*x[i-1])/divisor
 }
 for(let i=n-2;i>0;i--)x[i]-=b[i]*x[i+1]
 return x
}
export function regularCentro(filas,planes,fps,escala){
 const h=filas.reduce((s,f)=>s+f.c.y,0)/filas.length
 const salida={}
 for(const [eje,indice] of [['x',0],['z',2]]){
   const objetivo=filas.map(({c,centro,solo},i)=>{
     const peso=solo ? .93 : .34
     return i===0||i===filas.length-1||!centro?c[eje]:c[eje]*(1-peso)+centro[eje]*peso
   })
   const trayectoria=resolverZMP(objetivo,h,fps)
   const original=planes.map(m=>m.root[indice])
   let max=0
   for(let i=1;i<planes.length-1;i++){
     if(originalZEnReposo(planes,i))continue
     const margen=Math.min(1,i*.24,(planes.length-1-i)*.24)
     let delta=(trayectoria[i]-filas[i].c[eje])*.98/escala
     delta=margen*Math.max(-.105,Math.min(.105,delta))
     if(indice===2)delta=Math.max((original[i-1]-original[i])*.46,Math.min(delta,(original[i+1]-original[i])*.46))
     planes[i].root[indice]+=delta
     max=Math.max(max,Math.abs(delta)*escala)
   }
   salida[eje]=max
 }
 return {altura:h,correccion:salida}
}
function originalZEnReposo(planes,i){
 return planes[i-1].root[2]===planes[i].root[2]&&planes[i+1].root[2]===planes[i].root[2]
}
// El filtro de cinco puntos reduce la amplificación del ruido de redondeo en la segunda derivada.
export function evaluarZMP(filas,report,distancia){
 const {fps,inicioVoz,finVoz}=report
 const modelo={marcha:{muestras:0,fuera:0,max:0,rms:0},voz:{muestras:0,fuera:0,max:0,rms:0},sinApoyo:0}
 const suavizado=filas.map(({c},i)=>{
   const p=c.clone().multiplyScalar(0)
   for(let j=-2;j<=2;j++)p.addScaledVector(filas[Math.max(0,Math.min(filas.length-1,i+j))].c,[1,4,6,4,1][j+2]/16)
   return p
 })
 for(let i=1;i<filas.length-1;i++){
   const c=suavizado[i]
   const a=suavizado[i-1].clone().add(suavizado[i+1]).addScaledVector(c,-2).multiplyScalar(fps*fps)
   const d=distancia(filas[i].soporte,c.clone().addScaledVector(a,-c.y/9.81))
   if(d===null){modelo.sinApoyo++;continue}
   const met=i>=inicioVoz&&i<finVoz?modelo.voz:modelo.marcha
   met.muestras++
   if(d>.001)met.fuera++
   met.rms+=d*d;met.max=Math.max(met.max,d)
 }
 for(const v of [modelo.marcha,modelo.voz])v.rms=Math.sqrt(v.rms/Math.max(1,v.muestras))
 return modelo
}
// Segmento contra caja. El intervalo se recorta en los tres ejes.
export function barrerCaja(a,b,caja){
 let lo=0,hi=1
 for(let k=0;k<3;k++){
   const d=b[k]-a[k],min=caja.min[k],max=caja.max[k]
   if(!d){if(a[k]<min||a[k]>max)return null;continue}
   const t=(min-a[k])/d,u=(max-a[k])/d
   lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u))
   if(lo>hi)return null
 }
 return lo
}
// Mínimo exacto de distancia entre dos centros en interpolación lineal.
export function profundidadBarrida(a,b){
 if(!a.prev||!b.prev)return 0
 const dx=a.prev.x-b.prev.x,dy=a.prev.y-b.prev.y,dz=a.prev.z-b.prev.z
 const vx=a.p.x-b.p.x-dx,vy=a.p.y-b.p.y-dy,vz=a.p.z-b.p.z-dz
 const t=Math.max(0,Math.min(1,-(dx*vx+dy*vy+dz*vz)/(vx*vx+vy*vy+vz*vz||1)))
 return Math.max(0,a.r+b.r-Math.sqrt((dx+t*vx)**2+(dy+t*vy)**2+(dz+t*vz)**2))
}
