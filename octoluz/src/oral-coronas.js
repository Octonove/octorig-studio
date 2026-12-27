// SPDX-License-Identifier: MIT
// Dientes modelados uno por uno. Una pieza clara aislada no demuestra una boca.
// Exigimos coronas de volumen apreciable, dos filas enfrentadas y simétricas,
// y un mentón independiente que pueda llevarse las raíces inferiores.
import {distanciaDental} from './distancia-dental32.js'
import {barridoDental} from './oclusion32.js'
import {islas} from './body-islands.js'
import {suave} from './face-voice.js'
const mediana=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
function marfil(datos,i){
  const uv=datos.TEXCOORD_0?.a,col=datos.COLOR_0,m=datos.map
  const u=uv?.[2*i]??0,v=uv?.[2*i+1]??0
  const offset=m?3*(Math.floor((u-Math.floor(u))*m.w)+Math.floor((v-Math.floor(v))*m.h)*m.w):0
  const c=[0,1,2].map(j=>(m?m.pixels[offset+j]:255)*Math.max(0,col?.a[i*col.d+j]??1)**(1/2.2))
  return Math.min(...c)>125&&Math.max(...c)-Math.min(...c)<66
}
function fila(piezas){
  const inicio=Math.min(...piezas.map(p=>p.min[0])),fin=Math.max(...piezas.map(p=>p.max[0]))
  const x=(inicio+fin)/2,ancho=fin-inicio
  const y=mediana(piezas.map(p=>p.centro[1])),z=mediana(piezas.map(p=>p.centro[2]))
  const orden=piezas.slice().sort((a,b)=>a.centro[0]-b.centro[0])
  const huecos=orden.slice(1).map((a,i)=>a.centro[0]-orden[i].centro[0])
  if(ancho<.35||ancho>3.5||Math.max(...huecos)>.41*ancho||Math.min(...huecos)<.009*ancho)return
  if(piezas.some(a=>Math.abs(a.centro[1]-y)>.18*ancho||Math.abs(a.centro[2]-z)>.42*ancho))return
  const esmalte=piezas.filter(a=>a.esmalte>=.028*a.ids.length).length
  if(esmalte<.65*piezas.length)return
  return {x,y,z,ancho,piezas,esmalte,ids:piezas.flatMap(a=>a.ids)}
}
export function buscarCoronas(datos,tri,m){
  if(!datos.map&&!datos.COLOR_0)return
  const p=datos.POSITION.a,w=m.width,[cx,cy,cz]=m.center.map(x=>x/w)
  const piezas=islas(p,tri,w)
  if(piezas.length<8)return
  const candidatas=piezas.filter(({centro:[x,y,z],tam:[a,b,c],ids})=>
    ids.length>=8&&Math.abs(cx-x)<1.76&&Math.abs(y-cy)<1.55&&Math.abs(z-cz)<1.25&&
    a>.025&&a<.62&&b>.045&&b<1.17&&c>.032&&c<.82&&b>.62*a&&c>.37*a&&c<3*a)
  if(candidatas.length<8||candidatas.length>80)return
  for(const a of candidatas)a.esmalte=a.ids.reduce((s,i)=>s+Number(marfil(datos,i)),0)
  const dientes=candidatas.filter(a=>a.esmalte>0).sort((a,b)=>a.centro[1]-b.centro[1])
  if(dientes.length<8)return
  let corte=0,hueco=0
  for(let i=4;i<=dientes.length-4;i++){
    const d=dientes[i].centro[1]-dientes[i-1].centro[1]
    if(d>hueco){corte=i;hueco=d}
  }
  if(!corte)return
  const baja=fila(dientes.slice(0,corte)),alta=fila(dientes.slice(corte))
  if(!baja||!alta)return
  const l=(alta.ancho+baja.ancho)/2,x=(baja.x+alta.x)/2
  if(Math.abs(x-cx)>.45*l||Math.abs(baja.x-alta.x)>.15*l||Math.abs(baja.z-alta.z)>.57*l||
      Math.abs(alta.ancho-baja.ancho)>.55*l||hueco<.105*l||alta.y-baja.y>.94*l)return
  const soporte=piezas.filter(a=>a.ids.length>=20&&Math.abs(a.centro[0]-x)<.19*l&&
    a.tam[0]>.84*l&&a.tam[0]<2.5*l&&a.tam[1]>.35*l&&a.tam[1]<2.65*l&&
    a.min[1]<baja.y-.06*l&&a.max[1]>baja.y&&a.min[2]<baja.z-.35*l&&
    a.max[2]>baja.z-.18*l&&a.max[2]<baja.z+.58*l)
  const menton=soporte.length===1?soporte[0]:null
  const dientesAltos=new Set(alta.ids),dientesBajos=new Set(baja.ids)
  function caras(ids){
    const t=[]
    for(let i=0;i<tri.length;i+=3)if(ids.has(tri[i]))t.push([tri[i],tri[i+1],tri[i+2]])
    return t
  }
  return {coronas:true,alta,baja,menton,ancho:l*w,superior:caras(dientesAltos),inferior:caras(dientesBajos)}
}

const cero=[0,0,0]
export function actuarCoronas(datos,m,conjunto,apertura,j){
  const {alta,baja,menton,ancho:w,inferior,superior}=conjunto
  const p=datos.POSITION.a
  const fijos=new Set(alta.ids),moviles=new Set([...baja.ids,...(menton?.ids??[])])
  const todos=[...alta.ids,...baja.ids],dientes=new Set(todos)
  const x0=.5*(alta.x+baja.x)*m.width
  const y=(alta.y-baja.y)*m.width
  const y0=alta.y*m.width-.4*y,z0=baja.z*m.width-.93*w
  const alertas=[]
  const info={boca:j+1,metodo:'coronas individuales',dientes:alta.piezas.length+baja.piezas.length,
    arcadaSuperior:alta.piezas.length,arcadaInferior:baja.piezas.length,menton:menton?.ids.length??0,
    eje:[x0,y0,z0],ancho:w,control:{metodo:'separación por planos de soporte de las trayectorias dentales',direcciones:13,alertas}}
  let cierre=0,giro=0,deslizamiento=0
  function mover(i,[x,y,z]){
    if(fijos.has(i)||!giro)return [cero,cero,cero,cero]
    if(!moviles.has(i)){
      // El redondeo sólo actúa en la piel alrededor de la arcada fija.
      const u=(x-x0)/w,v=(y-alta.y*m.width)/w,q=(z-alta.z*m.width)/w
      const t=w*suave(.7,.4,Math.abs(u))*suave(.21,.045,Math.abs(v))*suave(.28,.11,Math.abs(q))
      return [cero,[-.04*t*u,0,.022*t],cero,cero]
    }
    const a=y-y0,b=z-z0
    const rotar=t=>[0,(Math.cos(t)-1)*a-Math.sin(t)*b,Math.sin(t)*a+(Math.cos(t)-1)*b]
    const cerrar=rotar(-cierre),abrir=rotar(giro)
    const arco=rotar((giro-cierre)*.5).map((r,k)=>r-(cerrar[k]+abrir[k])*.5)
    // La traslación se aplica a la mandíbula completa y es lineal en el
    // canal de cierre. No dobla las raíces ni cambia la posición relativa.
    cerrar[2]+=deslizamiento
    return [abrir,cero,arco,cerrar]
  }
  // Una misma transformación esquelética mantiene la separación tras el skin.
  const pesos=datos.WEIGHTS_0?.a,huesos=datos.JOINTS_0?.a
  if(!menton)alertas.push('Mentón independiente sin confirmar')
  else if(pesos&&huesos&&[...fijos,...moviles].some(i=>pesos[4*i]<.99999||huesos[4*i]!==huesos[4*alta.ids[0]]))
    alertas.push('Articulación no rígida en la mordida')
  else if(superior.length*inferior.length>6000000)alertas.push('Exceso de pares dentales')
  if(!alertas.length){
    const barrer=barridoDental(p,conjunto)
    if(!barrer(mover).libre)alertas.push('Separación inicial sin confirmar')
    else{
      // La altura se mide en las piezas más cercanas a la línea media.
      // Se usan los puntos de la malla, no los centros de las coronas.
      function centrales(fila){
        const dist=a=>Math.abs(a.centro[0]-fila.x)
        const umbral=Math.max(.15*fila.ancho,Math.min(...fila.piezas.map(dist))+1e-8)
        return fila.piezas.filter(a=>dist(a)<=umbral).flatMap(a=>a.ids)
      }
      const arriba=centrales(alta),abajo=centrales(baja)
      const borde=arriba.reduce((v,i)=>Math.min(v,p[3*i+1]),Infinity)
      const hueco=t=>{
        const c=Math.cos(t),s=Math.sin(t)
        return borde-abajo.reduce((v,i)=>Math.max(v,y0+c*(p[3*i+1]-y0)+s*(p[3*i+2]-z0)),-Infinity)
      }
      // Mayor giro que deja al menos el margen frontal. Una trayectoria
      // con colmillos laterales puede necesitar un pequeño deslizamiento.
      const objetivo=.002*w
      let min=0,max=.50
      for(let k=0;k<22;k++){
        const medio=(min+max)*.5
        if(hueco(medio)>=objetivo)min=medio
        else max=medio
      }
      giro=Math.min(.11,.18*y/w)*apertura
      let intentos=0,prueba
      function probar(t,dz){
        cierre=t;deslizamiento=dz*w;intentos++
        prueba=barrer(mover)
        return prueba.libre
      }
      const recorrido=[0,-.006,.006,-.012,.012,-.024,.024,-.048,.048]
      // Si ningún eje admite el recorrido completo mantener la última
      // propuesta barrida con éxito. Nunca asumir que el contacto es monótono.
      if(recorrido.some(dz=>probar(min,dz))){
        // Recuperar el máximo de la profundidad original que pueda
        // certificarse sin acercarse más de la tolerancia de seguridad.
        if(deslizamiento){
          let a=0,b=deslizamiento/w
          for(let k=0;k<6;k++){
            const dz=(a+b)*.5
            if(probar(min,dz))b=dz
            else a=dz
          }
          probar(min,b)
        }
      }else{
        if(!probar(0,0)){
          giro=0
          alertas.push('Recorrido dental sin confirmar')
        }else{
          let a=0,b=min
          for(let k=0;k<8;k++){
            const t=(a+b)*.5
            if(probar(t,0))a=t
            else b=t
          }
          probar(a,0)
        }
      }
      if(prueba.libre){
        let distancias=distanciaDental(p,conjunto,mover,arriba,abajo)
        // En superficies oblicuas dos puntas pueden coincidir en Y sin
        // aproximarse en el espacio. Optimizar el resalte sin mover dientes
        // individualmente. Conservar la primera posición segura equivalente.
        if(distancias.distancia3D>.005*w){
          let mejor=deslizamiento/w
          for(const dz of recorrido.slice(1)){
            if(!probar(cierre,dz))continue
            const d=distanciaDental(p,conjunto,mover,arriba,abajo)
            if(d.distancia3D<distancias.distancia3D&&d.incisivos3D<=distancias.incisivos3D){
              mejor=dz;distancias=d
              if(d.distancia3D<=.003*w)break
            }
          }
          probar(cierre,mejor)
        }
        Object.assign(info.control,distancias)
        if(distancias.distancia3D>.005*w)alertas.push('Mordida abierta en tres dimensiones')
      }
      const delante=arriba.reduce((v,i)=>Math.min(v,p[3*i+2]),Infinity)
      const delanteBajo=abajo.reduce((v,i)=>Math.max(v,p[3*i+2]+mover(i,p.slice(i*3,i*3+3))[3][2]),-Infinity)
      const vertical=hueco(cierre),fondo=Math.max(0,delante-delanteBajo)
      info.control.pares=superior.length*inferior.length
      info.control.posiblesContactos=prueba.libre?0:null
      info.control.oclusion={intentos,refinados:prueba.refinados,margen:prueba.margen??null,
        verticalInicial:hueco(0),vertical,fondoMinimo:fondo,deslizamiento,
        frontal:vertical>=0&&vertical<=.003*w,posibleSeparacion:Math.hypot(fondo,Math.max(0,vertical))>.01*w}
      if(vertical>.003*w)alertas.push('Abertura frontal residual')
      if(info.control.incisivos3D>.02*w)alertas.push('Incisivos separados en profundidad')
    }
  }
  info.giroMaximo=giro
  info.cierreMaximo=cierre
  info.sinMovimiento=!giro
  return {info,mover,contiene:i=>fijos.has(i)||moviles.has(i),dientes,cierre:true}
}

