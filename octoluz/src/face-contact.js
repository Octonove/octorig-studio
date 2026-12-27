// SPDX-License-Identifier: MIT
// Restricciones de no penetración en el espacio de reposo de la cabeza.
// El resultado se hornea en los desplazamientos de glTF. No hay un motor
// de física externo en el reproductor.
import {suave} from './face-voice.js'
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const cero=[0,0,0]
export function contactoFacial(perfil,unidad,claves,vista){
  const banda=perfil.regions?.mouth.band
  const hornear=perfil.mode!=='mask'&&banda?.length===61&&
    banda.every(p=>p?.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[0]<=p[1])
  const info={sellado:0,pares:0,correcciones:0,muestras:0,cruces:0,peorCruce:0,dientes:0,
    dientesAjustados:0,margenDental:null,pruebasDentales:0,arcadasEnContacto:0}
  const pacientes=[]
  // Incluye el reposo, formas aisladas y cada clave del diálogo.
  const poses=[Array(6).fill(0)]
  for(let k=0;k<6;k++){const a=Array(6).fill(0);a[k]=1;poses.push(a)}
  for(let i=0;i<(claves?.length??0);i+=11)poses.push(claves.subarray(i,i+6))
  info.poses=poses.length
  function ajustar(q,d,id){
    if(id===10&&perfil.mode!=='mask'&&q[1]>2){
      for(let j=0;j<6;j++)d[j]=null
      return d
    }
    if(id===9&&q[1]>2&&!perfil.exposedTeeth){
      // Anclar las fibras superiores para que no se estiren con el mentón.
      for(let j=0;j<5;j++)if(d[j])d[j]=d[j].map(v=>v*.25)
    }
    if(!hornear||!d[1])return d
    const [x,y,z]=q
    if(Math.abs(x)>=30||Math.abs(y)>26||z< -14||z>10)return d
    const i=Math.floor(x+30),t=x+30-i
    const lim=k=>banda[i][k]*(1-t)+banda[i+1][k]*t
    // Proyección de los dos frentes sobre una misma línea. La derivada
    // lateral se mantiene continua, también entre dos columnas de la máscara.
    const a=lim(0)-.7,b=lim(1)+.7,centro=b*.58+a*.42
    const borde=clamp(y,a,b),fuera=Math.abs(y-borde)
    const peso=suave(29,22,Math.abs(x))*suave(11,0,fuera)*suave(-14,-6,z)*suave(10,4,z)
    if(!peso)return d
    const esmalte=id===7||id===8
    const hundir=suave(-.6,2.1,Math.min(b-y,y-a))
    const dz=.8-(esmalte?3:2.4)*hundir
    d[1]=[0,d[1][1]*(1-peso)+peso*unidad*(centro-borde)*(perfil.exposedTeeth?.92:.998),d[1][2]*(1-peso)+peso*unidad*dz]
    info.sellado++
    return d
  }
  function par(q,bajo,alto){
    info.pares++
    // Proyectar los incrementos de cada forma contra el plano de contacto.
    // Una combinación lineal no negativa conserva el orden vertical.
    for(let k=0;k<6;k++){
      const a=bajo[k]??cero,b=alto[k]??cero
      if(a[1]<=b[1])continue
      const y=(a[1]+b[1])/2
      bajo[k]=[a[0],y,a[2]];alto[k]=[b[0],y,b[2]]
      info.correcciones++
    }
    const muestra={x:q[0],y:q[1],z:q[2],bajo,alto}
    pacientes.push(muestra)
    for(const w of poses){
      let gap=0
      for(let k=0;k<6;k++)gap+=w[k]*((alto[k]?.[1]??0)-(bajo[k]?.[1]??0))/unidad
      info.muestras++
      if(gap< -1e-5){info.cruces++;info.peorCruce=Math.max(info.peorCruce,-gap)}
    }
  }
  // Distancia anterior disponible medida sobre el perímetro real a la altura
  // de cada incisivo. Se excluyen las capas que quedan detrás de la cara.
  function arco(x,radio=2){
    let seleccion=pacientes.filter(p=>Math.abs(p.x-x)<radio)
    if(!seleccion.length)seleccion=pacientes.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x)).slice(0,3)
    const frente=Math.max(...seleccion.map(p=>p.z))
    return seleccion.filter(p=>p.z>=frente-4.5)
  }
  // Limitar la pieza completa y su encía por la envolvente frontal de la
  // mejilla y el mentón. En un mentón curvo el borde de corte es insuficiente.
  function envolvente(centro,radio){
    if(!vista)return Infinity
    const px=vista.px*unidad,my=(vista.top-perfil.mouth[1])*vista.px
    const x0=224+px*centro[0],y0=my-px*centro[1]
    let tope=Infinity
    for(let i=-4;i<=4;i++)for(let j=-6;j<=6;j++){
      const x=Math.round(x0+px*(radio[0]+1.2)*i/4),y=Math.round(y0+px*(radio[1]+1.2)*j/6)
      if(x<0||x>=448||y<0||y>=448)continue
      const z=(vista.z[y*448+x]-perfil.mouth[2])/unidad
      if(Number.isFinite(z)&&z> -35)tope=Math.min(tope,z)
    }
    return tope
  }
  function dental(centro,radio,d,signo){
    const zona=arco(centro[0],radio[0]+1.5)
    let margen=Infinity
    for(const p of zona)for(const deltas of [p.alto,p.bajo])for(const w of poses){
      let libre=p.z-centro[2]-radio[2]
      for(let k=0;k<6;k++)libre+=w[k]*((deltas[k]?.[2]??0)-(d[k]?.[2]??0))/unidad
      margen=Math.min(margen,libre);info.pruebasDentales++
    }
    if(!Number.isFinite(margen))throw Error('Falta el contorno de contacto dental')
    const encia=[centro[0],centro[1]+signo*(radio[1]+.62),centro[2]-.88]
    const piel=Math.min(envolvente(centro,radio)-radio[2],envolvente(encia,[2.5,1.58])-.55)
    margen=Math.min(margen,piel-centro[2]-1.15)
    const retroceso=Math.max(0,1.35-margen)
    centro[2]-=retroceso
    if(retroceso>0)info.dientesAjustados++
    info.dientes++
    info.margenDental=Math.min(info.margenDental??Infinity,margen+retroceso)
  }
  function separarArcadas(superior,inferior){
    let espacio=Infinity
    for(const w of poses){
      let hueco=superior.c[1]-superior.r[1]-inferior.c[1]-inferior.r[1]
      for(let k=0;k<6;k++)hueco+=w[k]*((superior.d[k]?.[1]??0)-(inferior.d[k]?.[1]??0))/unidad
      espacio=Math.min(espacio,hueco)
    }
    if(espacio<.22){inferior.c[1]-=.22-espacio;info.arcadasEnContacto++}
    info.margenArcadas=Math.min(info.margenArcadas??Infinity,Math.max(.22,espacio))
  }
  return {ajustar,par,arco,dental,separarArcadas,envolvente,info}
}
