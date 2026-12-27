// SPDX-License-Identifier: MIT
// Una intervención breve puede acabar antes de que llegue la pelvis al asiento.
// Comprimir ambas transiciones y reservar al menos tres cuadros centrales
// a 24 fps. Si no queda tiempo físico para bajar y subir, conservar la alerta.
export function ajustarAsiento({planes,A,B,long,fps}){
  if(planes.some(m=>m.sentado>.98))return
  const tramo=(B-A)/fps+.72
  const tiempo=(tramo-Math.max(.125,3/fps))/2
  if(tiempo<.68||tiempo>1||!Number.isFinite(tiempo))return
  const r=x=>{const t=Math.max(0,Math.min(1,x));return t**3*(10+t*(6*t-15))}
  const inclinar=v=>v*10+12*r(v/.7)*(1-r((v-.91)/.09))
  for(const [f,m] of planes.entries()){
    const t=(f-A)/fps+.31
    const v=r(t/tiempo)*r((tramo-t)/tiempo)
    m.torso[0]+=inclinar(v)-inclinar(m.sentado)
    m.sentado=v
    m.anticiparAsiento=.171*long*v
  }
  return {tiempo,cuadros:planes.filter(m=>m.sentado>.98).length}
}
// Tiempo entre el último apoyo y el primer contacto siguiente. El avance
// longitudinal ya sigue su propia ley de frenado. Desacoplar la elevación
// evita que la rodilla empiece a flexionar cuando la pierna se estira más.
export function transferirPeso({accion,planes,long,fps}){
  if(!['caminar','girar','correr','escaleras'].includes(accion))return
  const subir=accion==='escaleras',carrera=accion==='correr'
  const altura=long*(subir?.078:carrera?.072:.064)
  const anticipacion=Math.max(1,Math.round(.14*fps))
  let vuelos=0,traspasos=0
  for(const i of [0,1]){
    let inicio=-1
    for(const [fin,m] of planes.entries()){
      const pie=m.feet[i]
      if(!pie.plantado)continue
      if(inicio>=0&&fin-inicio>1){
        const [ ,y0,z0]=planes[inicio].feet[i].p,delta=pie.p[1]-y0
        // Durante el doble apoyo, orientar la presión hacia la planta que
        // seguirá en el suelo. La inversión de presión mueve el tronco.
        for(let k=inicio;k>=0&&inicio-k<anticipacion;k--){
          const m=planes[k]
          if(!m.feet.every(p=>p.plantado))break
          const u=1-(inicio-k)/anticipacion
          m.transferencia=(m.transferencia??0)+(i?1:-1)*.32*u*u*(3-2*u)
          if(k===inicio)traspasos++
        }
        vuelos++
        for(let k=inicio+1;k<fin;k++){
          const p=planes[k].feet[i],t=(k-inicio)/(fin-inicio)
          const u=t*t*(3-2*t),arco=Math.sin(Math.PI*t)**2
          p.p[1]=y0+delta*u+altura*arco*(1.12-.24*t)
          p.pitch=(carrera?17:11)*arco*(1-1.85*t)
          if(subir){
            // Ganar altura antes de cruzar la arista del escalón.
            const fase=t-.045*arco
            p.p[2]=z0+(pie.p[2]-z0)*fase*fase*(3-2*fase)
            p.pitch-=5*arco
          }
        }
      }
      inicio=fin
    }
  }
  // La extensión extrema amplifica pequeñas variaciones del tobillo en
  // la rodilla. Reservar flexión durante el ascenso y la carrera, con
  // una transición suave hacia cada pausa de doble apoyo largo.
  const reserva=long*(subir?.021:carrera?.014:0)
  if(subir)for(const m of planes)m.root[1]-=reserva
  if(carrera){
    const radio=Math.max(2,Math.ceil(fps*.24))
    const carga=planes.map(m=>Number(m.feet.some(p=>!p.plantado)))
    for(let i=1;i<carga.length;i++)carga[i]=Math.max(carga[i],carga[i-1]-1/radio)
    for(let i=carga.length-2;i>=0;i--)carga[i]=Math.max(carga[i],carga[i+1]-1/radio)
    for(const [i,t] of carga.entries())planes[i].root[1]-=reserva*t*t*(3-2*t)
  }
  return {vuelos,traspasos,altura,reserva}
}
