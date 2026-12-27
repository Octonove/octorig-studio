// SPDX-License-Identifier: MIT
import {cortar} from './cortes-anatomicos.js'
import {colocarDedos} from './dedos.js'
import {palmaOrientada} from './palma-orientada.js'
import {horquilla} from './body-centros.js'
import {medirVolumen} from './volumen-corporal.js'

const lados=[['Left',1],['Right',-1]]
const mediana=a=>a.sort((x,y)=>x-y)[a.length>>1]
const menor=(a,f)=>a.reduce((x,y)=>x&&f(x)<=f(y)?x:y,null)
const centrar=(x,y,z,h)=>[x*h,y*h,z*h]
const torax=a=>a.x0<-.052&&a.x1>.052&&a.fondo>.078

// En una A abierta, una franja horizontal puede dejar fuera las cuatro
// yemas. Comprobar la palma en su plano local y buscar el húmero y el codo
// en cortes sagitales, donde no se solapan con el resto del antebrazo.
export function brazosAbiertos(p,h,modelo,base){
  if(base.pose!=='A'||!base.palms||!base.diagnostico?.every(a=>a.metodo==='eje'))return
  const fit=structuredClone(base)
  const indice=new Map(fit.joints.map(j=>[j.name,j]))
  const poner=(n,x,y,z)=>{indice.get(n).position=centrar(x,y,z,h)}
  const palmas=lados.map(([lado,s])=>palmaOrientada(p,h,modelo,base,lado,s,false))
  if(!palmas.every(Boolean))return
  const filas=cortar(p,h,modelo,{desde:.0355,hasta:.90,paso:.004})
  const tronco=filas.flatMap(f=>f.contornos.filter(torax))
  const pecho=tronco.filter(a=>a.y>.62&&a.y<.69)
  if(pecho.length<10)return
  const semiancho=mediana(pecho.map(a=>a.ancho))/2
  const hombros=[]
  const manos=[]
  for(const [i,[lado,s]] of lados.entries()){
    const m={...palmas[i],lado,s},g=fit.regions[lado]
    const [u,wx,wz]=m.muneca,wy=-u
    const sagital=(x,y)=>{
      const f=cortar(p,h,modelo,{eje:0,desde:s*x,hasta:s*x})[0]
      return menor(f?.contornos.filter(a=>a.ancho>.026&&a.ancho<.172&&a.fondo>.025&&
        a.fondo<.148&&Math.abs(a.x-y)<.09)??[],a=>Math.abs(a.x-y))
    }
    const muestras=[]
    for(let k=1;k<=8;k++){
      const x=semiancho*(1+.05*k),a=sagital(x,g.shoulderY)
      if(a)muestras.push({x,a})
    }
    if(muestras.length<4)return
    const {x:sx,a}=muestras[Math.floor(muestras.length/3)]
    const sy=a.x
    if(sy-wy<.11||wx-sx<.14||sy<.7||sy>.85)return
    const ex=(sx+wx)/2,e=sagital(ex,(sy+wy)/2)
    if(!e)return
    poner(lado+'Shoulder',s*sx*.39,sy+.011,a.z*.79)
    poner(lado+'Arm',s*sx,sy,a.z)
    poner(lado+'ForeArm',s*ex,e.x,e.z)
    poner(lado+'Hand',s*wx,wy,wz)
    colocarDedos(fit,h,m)
    const tipY=Math.min(...m.dedos.map(d=>-d.at(-1)[0]))
    Object.assign(g,{shoulderX:sx,shoulderY:sy,wristX:wx,wristY:wy,elbowX:ex,elbowY:e.x,tipY,contorno:true})
    // La frontera avanza desde el torso hasta el centro del hueco axilar.
    g.costado=Array.from({length:41},(_,k)=>{
      const y=sy+(tipY-sy)*k/40
      const f=menor(filas,f=>Math.abs(f.nivel-y))
      const cuerpo=f.contornos.find(torax)
      const interior=cuerpo&&(s>0?cuerpo.x1:-cuerpo.x0)
      // Si una yema desaparece del corte, prolongar el eje hasta el
      // extremo de la muñeca. No volver al ancho del hombro, que puede
      // caer dentro de una bolsa, hebilla o manga del lado del torso.
      const eje=sx+(wx-sx)*Math.min(1,(sy-y)/(sy-wy))
      const rama=f.contornos.filter(q=>q.x*s>sx&&q.x*s>interior&&Math.abs(q.x*s-eje)<.069&&q.fondo>.014)
      const borde=Math.min(...rama.map(q=>q.x*s-q.ancho/2))
      const x=Number.isFinite(borde)?(interior+borde)/2:(semiancho+eje)/2
      return {x,y}
    })
    manos.push(m);hombros.push(sy)
  }
  const sy=(hombros[0]+hombros[1])/2
  const pelvis=horquilla(p,h,modelo,sy*.71)
  if(!pelvis||Math.abs(hombros[0]-hombros[1])>.025)return
  const y=pelvis.y
  for(const [nombre,nivel] of [['Hips',y],['Spine',y+.28*(sy-y)],['Spine1',y+.60*(sy-y)],
    ['Spine2',sy-.047],['Neck',sy+.046],['Head',sy+.085]]){
    const fila=menor(filas,f=>Math.abs(f.nivel-nivel))
    const a=menor(fila.contornos.filter(o=>o.x0<0&&o.x1>0),o=>-o.fondo)
    if(!a)return
    poner(nombre,0,nivel,a.z)
  }
  for(const [i,[lado,s]] of lados.entries()){
    const x=mediana(pelvis.bandas.map(par=>par[i].x))
    const z=mediana(pelvis.bandas.map(par=>par[i].z))
    poner(lado+'UpLeg',x,y,z)
    const pie=indice.get(lado+'Foot').position
    const fila=menor(filas,f=>Math.abs(f.nivel-(y+pie[1]/h)/2))
    const r=fila.contornos.find(a=>a.x*s>.02&&a.x*s<.14&&a.fondo>.04)
    if(!r)return
    poner(lado+'Leg',r.x,r.y,r.z)
    fit.regions[lado].entrepierna=pelvis.union
  }
  const joints=fit.joints.filter(j=>!j.name.includes('Hand')&&!j.name.endsWith('ToeBase'))
  if(medirVolumen(p,h,modelo,{joints}).dentro!==joints.length)return
  return {...fit,manos,anatomica:true,piernasMedidas:2,sagital:true}
}

// Un bajo ancho que encierra otra sección de ropa o del cuerpo no da
// la cota de unión de los muslos. Recuperar el centro a partir de la raíz
// y del estrechamiento de la cintura, con apoyo bilateral en las piernas.
export function bajoSuperpuesto(p,h,modelo,fit){
  if(fit.pose!=='A'||fit.piernasMedidas!==2||fit.sagital||fit.regions.Left.entrepierna)return
  const filas=cortar(p,h,modelo,{desde:.2255,hasta:.63,paso:.004})
  const dobles=filas.filter(f=>f.nivel>.35&&f.nivel<.47&&f.contornos.filter(torax).length>=2)
  if(dobles.length<5)return
  const cintura=menor(filas.flatMap(f=>f.contornos.filter(a=>torax(a)&&a.y>.53&&a.y<.62)),a=>a.ancho)
  if(!cintura)return
  const indice=new Map(fit.joints.map(j=>[j.name,j]))
  const raiz=indice.get('Hips').position[1]/h
  const y=(raiz+cintura.y-cintura.fondo/2)/2
  if(y<raiz||y>raiz+.035)return
  const fila=menor(filas,f=>Math.abs(f.nivel-y))
  const centro=fila.contornos.find(torax)
  if(!centro)return
  const joints=[{name:'Hips',position:centrar(0,y,centro.z,h)}]
  for(const [lado,s] of lados){
    const [x,,z]=indice.get(lado+'UpLeg').position
    const altura=indice.get(lado+'Foot').position[1]/h
    const f=menor(filas,f=>Math.abs(f.nivel-(altura+y)/2))
    const rodilla=f.contornos.find(a=>a.x*s>.02&&a.x*s<.14&&a.fondo>.04)
    if(!rodilla)return
    joints.push({name:lado+'UpLeg',position:[x,y*h,z]},
      {name:lado+'Leg',position:centrar(rodilla.x,rodilla.y,rodilla.z,h)})
  }
  if(medirVolumen(p,h,modelo,{joints}).dentro!==joints.length)return
  for(const {name,position} of joints)indice.get(name).position=position
  return {cortes:dobles.length,cintura:cintura.y,raiz,y,bajo:dobles[0].nivel}
}
