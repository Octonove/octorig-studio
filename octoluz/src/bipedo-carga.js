// SPDX-License-Identifier: MIT
import {Vector3} from 'three'

const rampa=x=>{const t=Math.max(0,Math.min(1,x));return t*t*t*(10+t*(6*t-15))}

// Una bola de aceleración desplazada por la gravedad en cada triple de
// cuadros. Proyección ortogonal de los tres puntos sobre esa restricción.
// El primer punto conserva el contacto con el asa y el último el destino.
export function limitarAceleracion(ruta,fps,maximo){
  if(!(fps>0&&Number.isFinite(fps)&&maximo>0&&Number.isFinite(maximo)))throw Error('Límite de aceleración no válido')
  const n=ruta.length,d=new Vector3(),g=9.81/(fps*fps),radio=maximo/(fps*fps)
  let pasos=0,pico=0
  for(;pasos<160;pasos++){
    pico=0
    for(let i=1;i<n-1;i++){
      const k=pasos%2?i:n-1-i
      d.copy(ruta[k-1]).add(ruta[k+1]).addScaledVector(ruta[k],-2)
      d.y+=g
      const r=d.length()
      pico=Math.max(pico,r)
      if(r<=radio)continue
      const a=Number(k>1),b=Number(k<n-2)
      d.multiplyScalar((1-radio/r)/(4+a+b))
      ruta[k].addScaledVector(d,2)
      if(a)ruta[k-1].sub(d)
      if(b)ruta[k+1].sub(d)
    }
    if(pico<=radio+1e-8)break
  }
  return {pasos,pico:pico*fps*fps,objetivo:maximo}
}
export function regularCarga({rig,A,B,planes,fps},pose,pinza){
  const {arm}=rig.limbs[1]
  const ruta=planes.slice(A).map(m=>{pose(rig,m);return arm[2].p.clone()})
  const original=ruta.map(q=>q.clone())
  const disponible=pinza.solucion.lectura.normal*pinza.mu/pinza.masaKg
  // La carga puede exceder la capacidad estática. Se conserva el dato
  // para la auditoría y no se intenta compensar con caída libre.
  if(disponible<=9.81)return {disponible,suficiente:false}
  const reposo=ruta.slice(Math.max(0,Math.min(B-A-1,Math.round(.59*fps))),Math.max(1,B-A))
  const elevacion=Math.max(...reposo.map(p=>p.y-ruta[0].y))
  const extra=Math.min(.13*rig.scale,Math.max(0,.115*rig.scale-elevacion))
  for(const [i,p] of ruta.entries()){
    p.y+=extra*rampa((i/fps-.04)/.59)*rampa(((B-A-i)/fps+.50)/.63)
  }
  const solucion=limitarAceleracion(ruta,fps,9.81+.77*(disponible-9.81))
  for(const [i,p] of ruta.entries())planes[A+i].hands[1].anclaCarga=p
  return {...solucion,disponible,suficiente:true,extra,desvioMax:Math.max(...ruta.map((p,i)=>p.distanceTo(original[i])))}
}

// Si la muñeca describe entre claves un arco que excede la holgura
// del asa, suavizar el transporte completo. El núcleo temporal se refleja
// respecto de cada extremo para mantener anclados el despegue y el destino.
export function suavizarCarga(ruta,fps,disponible){
  if(!(fps>0&&Number.isFinite(fps)&&disponible>9.81&&Number.isFinite(disponible)))return null
  const sigma=fps*.088,r=Math.min(ruta.length-1,Math.ceil(2.4*sigma))
  if(r<2)return null
  const fin=ruta.length-1
  const punto=i=>i<0?ruta[0].clone().multiplyScalar(2).sub(ruta[-i]):
    i>fin?ruta[fin].clone().multiplyScalar(2).sub(ruta[2*fin-i]):ruta[i]
  const nueva=ruta.map((a,i)=>{
    if(!i||i===fin)return a.clone()
    const b=new Vector3()
    let suma=0
    for(let j=-r;j<=r;j++){
      const w=Math.exp(-.5*(j/sigma)**2)
      b.addScaledVector(punto(i+j),w)
      suma+=w
    }
    return b.divideScalar(suma)
  })
  const medida=limitarAceleracion(nueva,fps,9.81+.42*(disponible-9.81))
  return {nueva,medida,desvio:Math.max(...nueva.map((q,i)=>q.distanceTo(ruta[i])))}
}
