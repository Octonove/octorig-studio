// SPDX-License-Identifier: MIT
import {cortar} from './cortes-anatomicos.js'
import {colocarDedos,reconstruirMano} from './dedos.js'
import {palmaOrientada} from './palma-orientada.js'

const lados=[['Left',1],['Right',-1]]
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const mezclar=(a,b,t)=>a+(b-a)*t
const menor=(a,fn)=>a.reduce((x,y)=>x&&fn(x)<=fn(y)?x:y,null)
const distancia=(a,b)=>Math.hypot(...a.map((v,j)=>v-b[j]))
const media=(a,fn)=>a.reduce((s,q)=>s+fn(q),0)/a.length
const local=(p,s)=>({...p,x:s*p.x,x0:s>0?p.x0:-p.x1,x1:s>0?p.x1:-p.x0})
function pierna(filas,s){
  const bandas=[]
  for(const {nivel:y,contornos} of filas){
    if(y>.53||y<.025)continue
    const leg=contornos.map(p=>local(p,s)).filter(p=>p.x>.015&&p.x<.144&&p.x0>-.004&&
      p.ancho>.019&&p.ancho<.154&&p.fondo>.025&&p.fondo<.24)
    const p=menor(leg,p=>p.x-.17*p.fondo-.23*p.ancho)
    if(p)bandas.push(p)
  }
  const muslo=bandas.filter(p=>p.y>.34&&p.y<.46)
  if(muslo.length<14)return
  const tope=bandas.at(-1)
  const cadera=limitar(mezclar(tope.y+.027,.477,.44),.461,.487)
  const cabeza=menor(muslo,p=>Math.abs(p.y-(cadera-.082)))
  const rodilla=menor(bandas.filter(p=>p.y>.217&&p.y<.329),
    p=>p.ancho+.26*p.fondo+19*(p.y-(.54*cadera+.015))**2)
  const pie=menor(bandas.filter(p=>p.y>.054&&p.y<.10),
    p=>p.ancho+.36*p.fondo+25*(p.y-.075)**2)
  if(!rodilla||!pie)return
  return {cadera,rodilla,pie,cabeza}
}

function brazo(filas,s,alternativa){
  const muestras=[],niveles=[],torax=[]
  for(const {nivel:y,contornos} of filas){
    if(y<.30||y>.90)continue
    const partes=contornos.map(p=>local(p,s))
    const torso=menor(partes.filter(p=>p.x0<.04&&p.x1>.045),p=>-p.ancho)
    if(torso)torax.push(torso)
    const libres=partes.filter(p=>p.x>.102&&p.x<.355&&p.x0>.067&&p.fondo<.122&&p.ancho<.105)
    niveles.push({u:-y,partes:libres.map(p=>({...p,u:-y,v:p.x}))})
    if(!libres.length||y>.743)continue
    const q=menor(libres,p=>-p.fondo-.77*p.ancho)
    if(q.ancho<.014||q.fondo<.021)continue
    const interior=menor(partes.filter(p=>p.x<q.x-.03&&p.x1<=q.x0+.012&&p.x1>.03),p=>-p.x1)
    if(interior)muestras.push({...q,borde:(interior.x1+q.x0)/2})
  }
  const axila=muestras.at(-1)
  if(!axila||axila.y<.60||muestras.length<34)return
  const fuste=muestras.filter(p=>p.y>axila.y-.120)
  if(fuste.length<18)return
  const radio=limitar(media(fuste,p=>p.ancho)*.51,.018,.052)
  // Caída del contorno dorsal al estrecharse el cuello. Se mide desde la
  // axila de cada lado y no desde la altura de un casco o un peinado.
  const cima=torax.find(p=>p.y>Math.max(.762,axila.y+.045)&&p.x1<axila.x*.86)
  if(!cima)return
  const sy=limitar(cima.y-radio*1.10,.750,.824)
  const seccion=menor(torax,p=>Math.abs(p.y-sy))
  const sx=limitar(seccion.x1-radio*.89,.073,.150)
  if(axila.y>sy-.025||axila.y<sy-.19)return
  const sz=mezclar(axila.z,seccion.z,.45)
  const punta=niveles.find(f=>f.partes.some(p=>p.ancho>.002&&p.fondo>.003&&Math.abs(p.v-axila.x)<.19))
  if(!punta)return
  const tipY=-punta.u
  if(tipY<.300||tipY>.49||sy-tipY<.283)return
  const h=sy-tipY
  const w0=tipY+limitar(alternativa?h*.25:h*.266,.083,.117)
  const muneca=menor(muestras.filter(p=>p.y>w0-.032&&p.y<w0+.035),
    p=>p.ancho+.54*p.fondo+(alternativa?110:34)*(p.y-w0)**2)
  if(!muneca)return
  const e0=mezclar(sy,muneca.y,alternativa?.51:.535)
  const codo=menor(fuste.filter(p=>Math.abs(p.y-e0)<.044),p=>p.ancho+.40*p.fondo+
    (alternativa?140:46)*(p.y-e0)**2+.12*(p.z-axila.z))
  if(!codo)return
  const antebrazo=distancia([codo.x,codo.y,codo.z],[muneca.x,muneca.y,muneca.z])
  const brazo=distancia([sx,sy,sz],[codo.x,codo.y,codo.z])
  if(brazo<.108||brazo>.237||antebrazo<.091||antebrazo>.21||brazo/antebrazo<.68||brazo/antebrazo>1.68)return
  const m=[-muneca.y,muneca.x,muneca.z]
  const mano=reconstruirMano(niveles,m,-tipY)
  const costado=[]
  for(let i=0;i<=40;i++){
    const y=mezclar(sy,tipY,i/40)
    const muestra=menor(muestras,p=>Math.abs(p.y-y))
    const x=y<axila.y?muestra.borde:mezclar(axila.borde,sx*.84,(y-axila.y)/(sy-axila.y))
    costado.push({x,y})
  }
  return {sx,sy,sz,muneca,codo,tipY,costado,muestras:muestras.length,
    mano:mano&&{...mano,muneca:m,horizontal:false},axila:axila.y}
}

function manoHorizontal(p,h,modelo,fit,lado,s){
  const g=fit.regions[lado]
  const fin=fit.joints.find(j=>j.name===lado+'HandMiddle3').position[0]*s/h
  const inicio=g.wristX-.041
  const hasta=fin+.056
  if(hasta-inicio>.316||hasta-inicio<.11)return
  const filas=cortar(p,h,modelo,{eje:0,desde:s>0?inicio:-hasta,hasta:s>0?hasta:-inicio,paso:.003})
  const niveles=filas.map(f=>({u:s*f.nivel,partes:f.contornos.filter(a=>Math.abs(a.x-g.wristY)<.09)
    .map(a=>({...a,u:s*f.nivel,v:a.x}))})).filter(f=>f.partes.length).sort((a,b)=>a.u-b.u)
  if(niveles.length<24)return
  const punta=niveles.at(-1).u
  const cuello=menor(niveles.flatMap(f=>f.partes).filter(a=>Math.abs(a.u-g.wristX)<.024&&a.fondo>.023&&a.ancho>.016),
    a=>a.ancho+.6*a.fondo+31*(a.u-(punta-.097))**2)
  if(!cuello)return
  const m=[cuello.u,cuello.v,cuello.z]
  const mano=reconstruirMano(niveles,m,punta)
  return mano&&{...mano,muneca:m,horizontal:true}
}

// Un brazo pegado al torso todavía puede terminar en una manopla
// reconocible. Las guías sin piel siguen el volumen sin inventar
// articulaciones independientes en una superficie continua.
function vertical(fit,h,filas,alternativa){
  if(fit.pose!=='vertical')return
  for(const [lado,s] of lados){
    const hueso=n=>fit.joints.find(j=>j.name===lado+n)
    const g=fit.regions[lado]
    const partes=filas.flatMap(f=>f.contornos.map(p=>local(p,s)))
    const pie=menor(partes.filter(p=>p.y<.05&&p.x>.017&&p.x<.14&&p.fondo>.079),p=>Math.abs(p.y-.027))
    if(pie)hueso('ToeBase').position=[s*pie.x*h,pie.y*h,(pie.z0+.70*pie.fondo)*h]
    const mano=partes.filter(p=>p.y>.31&&p.y<g.wristY+.043&&p.x>.105&&p.x0>.082&&
      Math.abs(p.x-g.wristX)<.046&&p.fondo<.087&&p.ancho<.059)
    if(!mano.length||mano.length<10||g.wristY-mano[0].y<.040)continue
    const hasta=mano[0].y+.012
    for(let k=1;k<=3;k++){
      const y=mezclar(g.wristY,hasta,.18+.265*k)
      const palma=menor(mano,p=>Math.abs(y-p.y)-.10*p.fondo)
      for(const [j,n] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
        const z=palma.z+palma.fondo*.142*(2-j)
        const x=palma.x-(j===0?.19*palma.ancho:0)
        hueso('Hand'+n+k).position=[s*x*h,palma.y*h,z*h]
      }
    }
    if(alternativa){
      const w=menor(mano.filter(p=>Math.abs(p.y-g.wristY)<.025&&p.fondo>.026),
        p=>p.ancho+p.fondo+42*(p.y-g.wristY)**2)
      if(w){
        hueso('Hand').position=[w.x*s*h,w.y*h,w.z*h]
        Object.assign(g,{wristX:w.x,wristY:w.y})
      }
    }
  }
  fit.palmasVerticales=true
  return fit
}

export function anatomia(p,h,modelo,base,alternativa=false){
  const fit=structuredClone(base)
  const indice=new Map(fit.joints.map(j=>[j.name,j]))
  const poner=(n,x,y,z)=>{indice.get(n).position=[x*h,y*h,z*h]}
  const horizontal=fit.pose==='T'
  const filas=cortar(p,h,modelo,{desde:.0255,hasta:.90,paso:.004})
  if(!filas.length)return
  const brazos=horizontal?[]:lados.map(([,s])=>brazo(filas,s,alternativa))
  if(!horizontal&&(!brazos.every(Boolean)||Math.abs(brazos[0].sy-brazos[1].sy)>.047))return vertical(fit,h,filas,alternativa)
  const piernas=lados.map(([,s])=>pierna(filas,s))
  const caderaT=horizontal&&piernas.every(Boolean)&&Math.abs(piernas[0].cadera-piernas[1].cadera)<.025
  if(caderaT){
    const cadera=media(piernas,p=>p.cadera)
    const tronco=filas.flatMap(f=>f.contornos.filter(p=>p.x0<-.023&&p.x1>.023))
    for(const [nombre,y] of [['Hips',cadera+.043],['Spine',cadera+.117]]){
      const muestra=menor(tronco,p=>Math.abs(p.y-y)-.009*(p.ancho+p.fondo))
      if(muestra&&y<indice.get('Spine1').position[1]/h-.02)poner(nombre,0,y,muestra.z)
    }
  }
  const manos=[]
  const diagnostico=[]
  if(!horizontal){
    const y=(brazos[0].sy+brazos[1].sy)/2
    const cadera=piernas.every(Boolean)?media(piernas,p=>p.cadera):.475
    const tronco=filas.flatMap(f=>f.contornos.filter(p=>p.x0<-.023&&p.x1>.023))
    if(!tronco.length)return
    for(const [n,nivel] of [['Hips',cadera+.043],['Spine',cadera+.117],['Spine1',mezclar(cadera,y,.602)],
      ['Spine2',y-.047],['Neck',y+.046],['Head',y+.085]]){
      const muestra=menor(tronco,p=>Math.abs(p.y-nivel)-.009*(p.ancho+p.fondo))
      poner(n,0,nivel,muestra.z)
    }
  }
  lados.forEach(([lado,s],i)=>{
    const g=fit.regions[lado],a=brazos[i]
    if(a){
      const {sx,sy,sz,codo:e,muneca:w,tipY,costado}=a
      poner(lado+'Shoulder',sx*.39*s,sy+.011,sz*.79)
      poner(lado+'Arm',sx*s,sy,sz)
      poner(lado+'ForeArm',e.x*s,e.y,e.z)
      poner(lado+'Hand',w.x*s,w.y,w.z)
      Object.assign(g,{shoulderX:sx,shoulderY:sy,elbowX:e.x,elbowY:e.y,wristX:w.x,wristY:w.y,
        horizontal:false,tipY,costado,contorno:true})
      if(!a.mano){
        // Una manopla sin bifurcación conserva guías de orientación sin peso.
        for(const [j,d] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
          for(let k=1;k<=3;k++)poner(lado+'Hand'+d+k,s*w.x,mezclar(w.y,tipY,.21+.21*k),w.z+.011*(2-j))
        }
      }
      diagnostico.push({lado,metodo:'contornos',muestras:a.muestras,axila:a.axila})
    }
    const mano=(horizontal?manoHorizontal(p,h,modelo,fit,lado,s):a.mano)??palmaOrientada(p,h,modelo,fit,lado,s,horizontal)
    if(mano){
      const [u,v,z]=mano.muneca
      if(!horizontal&&mano.orientada){
        poner(lado+'Hand',s*v,-u,z)
        Object.assign(g,{wristX:v,wristY:-u})
      }
      if(horizontal){
        poner(lado+'Hand',s*u,v,z)
        Object.assign(g,{wristX:u,wristY:v})
        // El mínimo local del antebrazo puede estar lejos del codo.
        // Recentrar el corte entre los dos extremos ya localizados.
        const nivel=mezclar(g.shoulderX,u,alternativa?.51:.54)
        const seccion=cortar(p,h,modelo,{eje:0,desde:s*nivel,hasta:s*nivel})[0]
        const codo=menor(seccion?.contornos.filter(o=>Math.abs(o.x-g.elbowY)<.09&&o.ancho>.015&&o.fondo>.016)??[],
          o=>Math.abs(o.x-g.elbowY))
        if(codo){
          poner(lado+'ForeArm',s*nivel,codo.x,codo.z)
          Object.assign(g,{elbowX:nivel,elbowY:codo.x})
        }
      }
      const m={lado,s,...mano}
      manos.push(m)
      colocarDedos(fit,h,m)
    }
    const pierna=piernas[i]
    if(pierna&&(!horizontal||caderaT||alternativa)){
      const {cadera,cabeza,rodilla,pie}=pierna
      if(cadera>rodilla.y+.161&&rodilla.y>pie.y+.14){
        poner(lado+'UpLeg',s*cabeza.x*.93,cadera,cabeza.z)
        poner(lado+'Leg',s*rodilla.x,rodilla.y,rodilla.z)
        poner(lado+'Foot',s*pie.x,pie.y,pie.z)
      }
    }
  })
  if(horizontal&&!manos.length&&!alternativa)return
  if(!horizontal){
    fit.pose=brazos.every(a=>Math.abs(a.muneca.x-a.sx)<.19*(a.sy-a.muneca.y))?'vertical':'A'
    fit.diagnostico=diagnostico
  }
  fit.manos=manos
  fit.palms=true
  fit.anatomica=true
  fit.piernasMedidas=piernas.filter(p=>p&&(!horizontal||caderaT||alternativa)).length
  return fit
}

export function revisarAnatomia(fit,h,metrics,alternativa){
  const alertas=[]
  const resultados=lados.map(([lado])=>{
    const j=n=>fit.joints.find(a=>a.name===lado+n).position
    const longitud=(...cadena)=>cadena.slice(1).reduce((a,n,k)=>a+distancia(j(cadena[k]),j(n)),0)
    const brazo=longitud('Arm','ForeArm'),antebrazo=longitud('ForeArm','Hand')
    const mano=longitud('Hand','HandMiddle1','HandMiddle2','HandMiddle3')
    const ratio=mano/(brazo+antebrazo)
    const muslo=longitud('UpLeg','Leg'),tibia=longitud('Leg','Foot')
    if(brazo<.095*h||brazo>.244*h||antebrazo<.080*h||antebrazo>.216*h||ratio>.47||ratio<.125||
       brazo/antebrazo<.62||brazo/antebrazo>1.85)alertas.push(lado+' · proporción de brazo o mano')
    if(muslo<.127*h||muslo>.332*h||tibia<.114*h||tibia>.319*h||muslo/tibia<.62||muslo/tibia>1.74)
      alertas.push(lado+' · proporción de pierna')
    const dedos=['Thumb','Index','Middle','Ring','Pinky'].filter(d=>[1,2,3].every(k=>metrics.influence[lado+'Hand'+d+k]>.001))
    const cortes=fit.manos?.find(m=>m.lado===lado)
    return {lado,brazo,antebrazo,mano,ratio,muslo,tibia,articulados:dedos.length===5,dedos,
      puntasSimultaneas:cortes?.cuenta??0,cortesPulgar:cortes?.pulgar??0,orientada:cortes?.orientada??false,
      anguloPalma:cortes?.angulo,dedosSolidarios:cortes?.solidarios??false}
  })
  if(metrics.unused.length)alertas.push('Huesos sin peso')
  return {metodo:fit.anatomica?'contornos 3D':fit.palmasVerticales?'perfiles y guías verticales':'perfiles',alternativa,valido:!alertas.length,
    piernasMedidas:fit.piernasMedidas??0,alertas,lados:resultados}
}
