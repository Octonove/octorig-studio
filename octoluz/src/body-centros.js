// SPDX-License-Identifier: MIT
import {cortar} from './cortes-anatomicos.js'
import {medirVolumen} from './volumen-corporal.js'

const mediana=a=>a.sort((x,y)=>x-y)[a.length>>1]
const lados=[['Left',1],['Right',-1]]

// La entrepierna es la última sección doble ANTES de un contorno de
// pelvis común. Una manga o un extremo de la falda no basta como prueba.
export function horquilla(p,h,modelo,raiz){
  const filas=cortar(p,h,modelo,{desde:raiz-.16,hasta:raiz,paso:.003})
  const pares=[]
  for(const f of filas){
    const par=lados.map(([,s])=>f.contornos.find(a=>s*a.x>.024&&s*a.x<.104&&
      Math.abs(a.x)-a.ancho/2>-.002&&a.ancho>.046&&a.ancho<.136&&a.fondo>.053&&a.fondo<.18))
    if(par.every(Boolean)&&Math.abs(par[0].x+par[1].x)<.023){
      pares.push(par)
      continue
    }
    if(pares.length>=6&&f.contornos.some(a=>a.x0<-.064&&a.x1>.064&&a.fondo>.078)){
      const bandas=pares.slice(-6)
      const radio=mediana(bandas.flat().map(a=>Math.sqrt(a.ancho*a.fondo)/2))
      const y=(f.nivel+bandas.at(-1)[0].y)/2+radio
      if(y>raiz+.025||y<raiz-.065)return
      return {y:Math.min(y,raiz),union:y-radio,bandas}
    }
    pares.length=0
  }
}

// En T la sección sagital rodea el deltoides y el origen del húmero.
// Con brazo descendente la misma sección contiene también el brazo.
// En ese caso situar el centro un radio por debajo de la cúpula.
function deltoides(p,h,modelo,[x,y,z],horizontal){
  const cortes=cortar(p,h,modelo,{eje:0,desde:x-.009,hasta:x+.0091,paso:.003})
  const secciones=[]
  for(const {contornos} of cortes){
    const a=contornos.find(a=>a.x0<y&&a.x1>y&&a.z0<z&&a.z1>z&&
      a.x1-y<.085&&a.fondo>.036&&a.fondo<.15&&a.ancho>(horizontal?.045:.115)&&
      a.ancho<(horizontal?.165:.52))
    if(a)secciones.push(a)
  }
  if(secciones.length<4)return
  const nueva=mediana(secciones.map(a=>horizontal?a.x:a.x1-a.fondo/2))
  const centroZ=mediana(secciones.map(a=>a.z))
  if(Math.abs(nueva-y)>.035||Math.abs(centroZ-z)>.026)return
  return [x,nueva,(centroZ+z)/2]
}


// En una prenda alta, el pivote inicial del cráneo puede caer entre dos
// superficies. Buscar la transición cuello-mandíbula en la prolongación
// del eje cervical. Exigir volumen interior también alrededor del centro.
function baseCraneal(p,h,modelo,indice){
  const cabeza=indice.get('Head')
  if(!cabeza||!indice.has('Neck')||medirVolumen(p,h,modelo,{joints:[cabeza]}).dentro)return
  const [x,y,z]=cabeza.position.map(v=>v/h)
  const [nx,ny,nz]=indice.get('Neck').position.map(v=>v/h)
  const hasta=Math.min(y+.043,ny+.085,.93)
  if(!(y>ny&&hasta>y+.012))return
  const filas=cortar(p,h,modelo,{desde:y,hasta,paso:.003})
  const eje=filas.map(f=>f.contornos.filter(a=>Math.abs(a.x-nx)<.012&&a.ancho>.04&&a.ancho<.12&&
    a.fondo>.04&&a.fondo<.135&&a.z0<nz&&a.z1>z).sort((a,b)=>b.fondo-a.fondo)[0]).filter(Boolean)
  if(eje.length<6)return
  // La mandíbula se proyecta hacia delante. El centro de rotación sigue
  // el tercio posterior del plano que ya se ensancha en profundidad.
  const cuello=Math.min(...eje.map(q=>q.fondo))
  const vecinos=[[0,0,0],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
  for(const a of eje){
    if(a.fondo<1.17*cuello||a.ancho>a.fondo)continue
    const centro=[a.x,a.y,a.z0+a.fondo/3]
    if(Math.hypot(centro[0]-x,centro[1]-y,centro[2]-z)>.04)continue
    const joints=vecinos.map((v,name)=>({name,position:v.map((d,k)=>(centro[k]+.002*d)*h)}))
    if(medirVolumen(p,h,modelo,{joints}).dentro===joints.length)return centro
  }
}

// Se puede medir la pelvis y el eje del brazo aunque los cortes de la mano
// no separen cinco dedos. No usar la altura de la raíz provisional como
// techo de búsqueda: una pose A abierta puede llevarla bajo la horquilla.
export function recuperarCentros(p,h,modelo,base){
  if(base.pose!=='A'||!base.palms||!base.regions||modelo.tri.count>1800000)return
  const techo=.72*(base.regions.Left.shoulderY+base.regions.Right.shoulderY)/2
  if(!(techo>.48&&techo<.61))return
  const pelvis=horquilla(p,h,modelo,techo)
  if(!pelvis)return
  const radio=pelvis.y-pelvis.union
  if(!(radio>.022&&radio<.079))return
  const filas=cortar(p,h,modelo,{desde:.0355,hasta:.856,paso:.003})
  const central=a=>a.x0<-.052&&a.x1>.052&&a.fondo>.078
  const torax=filas.flatMap(f=>f.contornos.filter(central))
  const pecho=torax.filter(a=>a.y>.62&&a.y<.69)
  if(pecho.length<10)return
  const ancho=mediana(pecho.map(a=>a.ancho))/2
  const menor=(a,f)=>a.reduce((x,y)=>x&&f(x)<=f(y)?x:y,null)
  const fit=structuredClone(base)
  const indice=new Map(fit.joints.map(j=>[j.name,j]))
  const cambios=[]
  function poner(name,x,y,z,metodo){
    const j=indice.get(name)
    cambios.push({hueso:name,anterior:j.position,metodo})
    j.position=[x*h,y*h,z*h]
  }
  const axial=y=>menor(torax.filter(q=>Math.abs(q.y-y)<.005),q=>Math.abs(q.y-y))
  const raiz=pelvis.y+radio*.6
  const union=axial(pelvis.y),sacro=axial(raiz)
  if(!union||!sacro||raiz>=indice.get('Spine').position[1]/h-.01)return
  poner('Hips',sacro.x,raiz,sacro.z,'sacro sobre horquilla')
  for(const [i,[lado,s]] of lados.entries()){
    const region=fit.regions[lado]
    const x=mediana(pelvis.bandas.map(par=>par[i].x))
    poner(lado+'UpLeg',x,pelvis.y,union.z,'horquilla')
    region.entrepierna=pelvis.union
    const inferiores=filas.flatMap(f=>f.nivel<pelvis.union?f.contornos.filter(
      a=>a.x*s>.02&&a.x*s<.16&&a.ancho>.024&&a.ancho<.126&&a.fondo>.03&&a.fondo<.135):[])
    // Con zapato y calcetín dos pieles se pueden superponer. Verificar
    // el apoyo en 3D antes de escoger la sección más estrecha. Si el
    // calzado cubre todo el tobillo conservar el pivote inicial.
    const ref=indice.get(lado+'Foot').position.map(a=>a/h)
    const candidatos=inferiores.filter(a=>a.y<.085&&Math.abs(a.x-ref[0])<.025&&Math.abs(a.z-ref[2])<.025)
    const muestras=candidatos.map((a,name)=>({name,position:[a.x*h,a.y*h,a.z*h]}))
    const {fuera,indeterminados}=medirVolumen(p,h,modelo,{joints:muestras})
    const validos=candidatos.filter((a,j)=>!fuera.includes(j)&&!indeterminados.includes(j))
    const pie=menor(validos,a=>a.ancho+.5*a.fondo+60*(a.y-.05)**2)??{x:ref[0],y:ref[1],z:ref[2]}
    const medio=(pie.y+pelvis.y)/2
    const rodilla=menor(inferiores.filter(a=>Math.abs(medio-a.y)<.024),
      a=>a.ancho+.23*a.fondo+48*(a.y-medio)**2)
    if(!rodilla)return
    poner(lado+'Foot',pie.x,pie.y,pie.z,'estrechamiento de tobillo')
    poner(lado+'Leg',rodilla.x,rodilla.y,rodilla.z,'centro tras horquilla')
    // En el extremo libre del húmero la sección transversal estima
    // el radio del brazo. Sobre el tórax usar una sección sagital.
    const libres=filas.flatMap(f=>f.nivel>.67&&f.nivel<.73?
      f.contornos.filter(q=>q.x*s>ancho+.025&&q.x*s<.25&&q.fondo>.03&&q.fondo<.12&&q.ancho>.025):[])
    if(libres.length<8)return
    const sx=ancho+.25*mediana(libres.map(a=>a.fondo))
    const sagital=(x,y)=>menor(cortar(p,h,modelo,{eje:0,desde:s*x,hasta:s*x})[0]?.contornos.filter(
      a=>a.ancho>.035&&a.ancho<.17&&a.fondo>.022&&a.fondo<.15&&Math.abs(a.x-y)<.066)??[],
      a=>Math.abs(a.x-y))
    const hombro=sagital(sx,region.shoulderY)
    if(!hombro)return
    const sy=hombro.x
    const ex=sx+.56*(region.wristX-sx)
    const codo=sagital(ex,(sy+region.wristY)/2)
    if(!codo||ex-sx<.045||sy-codo.x<.045||codo.x-region.wristY<.035)return
    poner(lado+'Arm',s*sx,sy,hombro.z,'sección sagital de hombro')
    poner(lado+'ForeArm',s*ex,codo.x,codo.z,'sección sagital de codo')
    Object.assign(region,{shoulderX:sx,shoulderY:sy,elbowX:ex,elbowY:codo.x})
  }
  const craneo=baseCraneal(p,h,modelo,indice)
  if(craneo)poner('Head',...craneo,'transición cervical')
  const joints=cambios.map(a=>indice.get(a.hueso))
  if(medirVolumen(p,h,modelo,{joints}).dentro!==joints.length)return
  return {...fit,anatomica:true,piernasMedidas:2,sagital:true,centrosProximales:cambios}
}

export function refinarCentros(p,h,modelo,fit){
  if(fit.centrosProximales)return fit.centrosProximales
  if(!fit.anatomica||modelo.tri.count>1800000)return
  const indice=new Map(fit.joints.map(j=>[j.name,j]))
  const centro=n=>indice.get(n).position.map(a=>a/h)
  const raiz=centro('Hips')[1]
  const pelvis=fit.piernasMedidas===2&&horquilla(p,h,modelo,raiz)
  const pares=[]
  if(pelvis){
    const piernas=lados.map(([lado],i)=>{
      const name=lado+'UpLeg',[x,y,z]=centro(name)
      const eje=mediana(pelvis.bandas.map(par=>par[i].x))
      if(Math.abs(eje-x)>.025||pelvis.y<y||pelvis.y-y>.055)return
      const profundidad=mediana(pelvis.bandas.map(par=>par[i].z))
      return {name,lado,position:[(x+eje)/2,pelvis.y,(profundidad+centro('Hips')[2]+z)/3]}
    })
    if(piernas.every(Boolean))pares.push(piernas)
  }
  const hombros=lados.map(([lado])=>{
    const name=lado+'Arm'
    const position=deltoides(p,h,modelo,centro(name),fit.pose==='T')
    return position&&{name,position}
  })
  if(hombros.every(Boolean)&&Math.abs(hombros[0].position[1]-hombros[1].position[1])<.025)pares.push(hombros)
  const cambios=[]
  if(pares.length){
    const joints=pares.flat()
    for(const a of joints)a.position=a.position.map(x=>h*x)
    const {fuera,indeterminados}=medirVolumen(p,h,modelo,{joints})
    for(const par of pares){
      if(par.some(a=>fuera.includes(a.name)||indeterminados.includes(a.name)))continue
      for(const {name,position,lado} of par){
        const j=indice.get(name)
        cambios.push({hueso:name,anterior:j.position,metodo:name.endsWith('Arm')?'deltoides':'horquilla'})
        j.position=position
        if(lado)fit.regions[lado].entrepierna=pelvis.union
      }
    }
  }
  // Al reubicar la cabeza femoral puede quedar la rodilla en el tercio
  // inferior del nuevo segmento. Repetir el corte entre los dos extremos
  // medidos. Las dos rodillas deben encontrar soporte interior.
  if(pelvis&&cambios.some(a=>a.metodo==='horquilla')&&!fit.sagital){
    const juntas=lados.map(([lado,s])=>{
      const name=lado+'Leg',anterior=centro(name)
      const superior=centro(lado+'UpLeg'),inferior=centro(lado+'Foot')
      const largo=superior[1]-inferior[1]
      const proporcion=(anterior[1]-inferior[1])/largo
      if(!(largo>.32&&proporcion<.47&&proporcion>.36))return
      const y=inferior[1]+largo*.507
      const filas=cortar(p,h,modelo,{desde:y-.006,hasta:y+.0061,paso:.003})
      const partes=filas.map(f=>f.contornos.find(a=>a.x*s>.02&&Math.abs(a.x-anterior[0])<.025&&
        a.fondo>.033&&a.fondo<.135&&a.ancho>.027&&a.ancho<.12&&Math.abs(a.z-anterior[2])<.04))
        .filter(Boolean)
      if(partes.length<4)return
      return {name,position:[mediana(partes.map(a=>a.x)),y,mediana(partes.map(a=>a.z))].map(x=>x*h)}
    })
    if(juntas.every(Boolean)&&medirVolumen(p,h,modelo,{joints:juntas}).dentro===2)
      for(const {name,position} of juntas){
        const j=indice.get(name)
        cambios.push({hueso:name,anterior:j.position,metodo:'centro tras horquilla'})
        j.position=position
      }
  }
  return cambios
}
