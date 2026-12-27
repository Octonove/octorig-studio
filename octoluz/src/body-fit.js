// SPDX-License-Identifier: MIT
import {ejeBrazo} from './body-axis.js'
// Las proporciones se miden en fracciones de la altura. +X es el lado
// izquierdo del personaje, +Z mira al espectador.
export function fitJoints(positions,height) {
  const count=positions.length/3, points=[]
  for(let i=0;i<count;i++)points.push([positions[3*i]/height,positions[3*i+1]/height,positions[3*i+2]/height])
  const joints=[],regions={}
  const add=(name,parent,x,y,z)=>joints.push({name,parent,position:[x*height,y*height,z*height]})
  function limits(rows,axis){
    let min=Infinity,max=-Infinity
    for(const p of rows){min=Math.min(p[axis],min);max=Math.max(p[axis],max)}
    return {min,max,mid:(min+max)/2,size:max-min}
  }
  function slice(rows,y,r=.007){
    const band=rows.filter(p=>Math.abs(p[1]-y)<r)
    if(!band.length)throw Error('Falta una sección horizontal del cuerpo en y='+y.toFixed(3))
    return band
  }
  function centerZ(y){
    return limits(slice(points,y).filter(p=>Math.abs(p[0])<.055),2).mid
  }
  const trunk=points.filter(p=>Math.abs(p[0])<.055)
  const neckSections=[]
  for(let i=84;i<=90;i++){
    const section=slice(trunk,i/100)
    neckSections.push([i/100,limits(section,2)])
  }
  const [neck,profile]=neckSections.sort((a,b)=>a[1].size-b[1].size)[0]
  const head=Math.max(.872,neck+.027)
  const rootY=.53
  add('Hips',null,0,rootY,centerZ(rootY))
  add('Spine','Hips',0,.59,centerZ(.59))
  add('Spine1','Spine',0,.666,centerZ(.666))
  add('Spine2','Spine1',0,.748,centerZ(.748))
  add('Neck','Spine2',0,Math.min(.846,neck),profile.mid)
  add('Head','Neck',0,head,centerZ(head))

  for(const [side,sign] of [['Left',1],['Right',-1]]){
    const pts=points.filter(p=>sign*p[0]>=0).map(([x,y,z])=>[x*sign,y,z])
    const put=(suffix,parent,x,y,z)=>add(side+suffix,['Spine2','Hips'].includes(parent)?parent:side+parent,x*sign,y,z)
    // El hueco entre el brazo y la cintura determina la separación real,
    // incluido el ancho de las mangas. Seguirlo por filas hasta la axila.
    const gaps=[]
    for(let i=40;i<=70;i++){
      const y=i/100,xs=slice(pts,y,.006).map(p=>p[0]).sort((a,b)=>a-b)
      let best=.013,edge
      for(let j=1;j<xs.length;j++){
        const a=xs[j-1],b=xs[j]
        if(a>.045&&b-a>best&&j<xs.length-5){best=b-a;edge={y,inner:a,outer:b,x:(a+b)*.5}}
      }
      if(edge)gaps.push(edge)
    }
    const nearest=y=>gaps.reduce((a,b)=>Math.abs(a.y-y)<Math.abs(b.y-y)?a:b)
    if(gaps.length<8||!gaps.some(g=>g.y>=.53))throw Error('Se necesita una pose A de pie con hueco visible entre brazos y tronco.')
    const shoulderY=.775
    const shoulder=slice(pts,shoulderY)
    const shoulderX=limits(shoulder,0).max*.695
    const shoulderZ=limits(shoulder.filter(p=>p[0]>shoulderX*.75),2).mid
    const palmBand=nearest(.48)
    const hand=pts.filter(p=>p[1]<.548&&p[0]>palmBand.x)
    const tipY=limits(hand,1).min
    if(tipY<.29||tipY>.49)throw Error('No se pudieron aislar las manos por encima de las rodillas.')
    const wristY=tipY+.126
    const wrist=slice(pts,wristY).filter(p=>p[0]>nearest(wristY).x)
    const wristX=limits(wrist,0).mid,wristZ=limits(wrist,2).mid
    const elbowY=(shoulderY+wristY)/2+.001
    const elbow=slice(pts,elbowY).filter(p=>p[0]>nearest(elbowY).x)
    const elbowX=limits(elbow,0).mid,elbowZ=limits(elbow,2).mid
    put('Shoulder','Spine2',shoulderX*.38,shoulderY+.018,shoulderZ*.72)
    put('Arm','Shoulder',shoulderX,shoulderY,shoulderZ)
    put('ForeArm','Arm',elbowX,elbowY,elbowZ)
    put('Hand','ForeArm',wristX,wristY,wristZ)
    const fingerBand=slice(hand,tipY+.039)
    const depth=limits(fingerBand,2)
    if(!(depth.size>.012&&depth.size<.19))throw Error('El perfil de la mano no se ha podido medir.')
    const thumb=hand.filter(p=>p[0]<wristX-.006&&p[2]>depth.mid&&p[1]<wristY)
    const thumbEnd=thumb.length?limits(thumb,1).min:tipY+.055
    const thumbX=thumb.length?limits(thumb,0).mid:wristX-.015
    const tx=thumb.length?limits(thumb,2).mid:depth.max
    for(let j=1;j<=3;j++) {
      const t=(j-1)/2
      put('HandThumb'+j,j===1?'Hand':'HandThumb'+(j-1),
        (wristX-.009)*(1-t)+thumbX*t,(wristY-.025)*(1-t)+(thumbEnd+.009)*t,
        (wristZ+.024)*(1-t)+tx*t)
    }
    for(const [finger,k] of [['Index',.89],['Middle',.67],['Ring',.39],['Pinky',.128]]){
      const z=depth.min+depth.size*k
      const strip=hand.filter(p=>Math.abs(p[2]-z)<depth.size*.105&&p[0]>wristX-.01)
      const end=strip.length?limits(strip,1).min:tipY
      for(let j=1;j<=3;j++){
        const t=(j-1)/2
        const y=(tipY+.064)*(1-t)+(end+.012)*t
        const segment=strip.filter(p=>Math.abs(p[1]-y)<.009)
        const x=limits(segment.length?segment:fingerBand,0).mid
        put('Hand'+finger+j,j===1?'Hand':'Hand'+finger+(j-1),x,y,z)
      }
    }
    const leg=y=>slice(pts,y).filter(p=>p[0]<palmBand.x)
    const thigh=leg(.39),knee=leg(.265),ankle=leg(.077),foot=leg(.028)
    const thighX=limits(thigh,0).mid,kneeX=limits(knee,0).mid,ankleX=limits(ankle,0).mid
    const toeZ=limits(foot,2)
    const toe=slice(pts,.028).filter(p=>p[2]>toeZ.mid)
    put('UpLeg','Hips',thighX*.91,.474,limits(thigh,2).mid)
    put('Leg','UpLeg',kneeX,.265,limits(knee,2).mid)
    put('Foot','Leg',ankleX,.077,limits(ankle,2).mid)
    put('ToeBase','Foot',limits(toe,0).mid,.028,toeZ.min+toeZ.size*.73)
    regions[side]={gaps,tipY,depth,shoulderX,shoulderY,elbowX,elbowY,wristX,wristY,thighX}
  }
  if(joints.some(j=>j.position.some(x=>!Number.isFinite(x))))throw Error('No se pudo determinar el centro de una sección anatómica.')
  return {joints,regions}
}

// Ajuste alternativo para brazos abiertos y manos sin falanges separables.
// Las secciones externas fijan la dirección de cada brazo. El tronco y las
// piernas se proporcionan respecto a la altura de los hombros, sin contar
// tocados altos ni asumir que la cabeza mide un octavo del cuerpo.
export function fitPalms(positions,height){
  const pts=[],joints=[],regions={}
  const add=(name,parent,x,y,z)=>joints.push({name,parent,position:[x*height,y*height,z*height]})
  for(let i=0;i<positions.length;i+=3)pts.push([positions[i]/height,positions[i+1]/height,positions[i+2]/height])
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
  function bounds(points,i){
    let min=Infinity,max=-Infinity
    for(const p of points){min=Math.min(p[i],min);max=Math.max(p[i],max)}
    return {min,max,mid:(min+max)*.5,size:max-min}
  }
  function plane(rows,axis,at,r=.009){
    let selected=rows.filter(p=>Math.abs(p[axis]-at)<r)
    if(selected.length<3)selected=rows.filter(p=>Math.abs(p[axis]-at)<r*2.7)
    return selected
  }
  const arms=[]
  for(const [side,s] of [['Left',1],['Right',-1]]){
    const half=pts.filter(p=>p[0]*s>=0).map(([x,y,z])=>[x*s,y,z])
    const reach=bounds(half.filter(p=>p[1]>.22&&p[1]<.87),0).max
    if(!(reach>.18&&reach<.78))return {}
    let outer=half.filter(p=>p[0]>reach*.77&&p[1]>.2&&p[1]<.87)
    // Los extremos del tocado pueden coincidir con una sección de la mano.
    // Si hay dedos, muñeca y antebrazo en la misma banda horizontal, se
    // limita el corte al entorno de la mano y se descartan los adornos.
    const fingers=plane(outer.filter(p=>p[1]<.8),0,reach-.012,.012)
    const level=bounds(fingers,1)
    const across=half.filter(p=>Math.abs(p[1]-level.mid)<.064)
    const flat=reach>.35&&level.size<.082&&[.65,.73,.83,.9].every(t=>plane(across,0,t*reach,.01).length)
    if(flat)outer=outer.filter(p=>Math.abs(p[1]-level.mid)<.105)
    const tips=bounds(outer,1)
    const tip=plane(outer,0,reach-.015,.015)
    if(tips.size>.31||!tip.length)return {}
    const eje=ejeBrazo(half,reach)
    if(eje){
      const tipY=bounds(tip,1).mid
      arms.push({side,s,half,reach,tipY,tips,...eje})
      continue
    }
    const wrist=plane(outer,0,reach*.83,.015)
    const h=bounds(wrist,1).mid
    const elbowRows=plane(half.filter(p=>Math.abs(p[1]-h)<.19),0,reach*.65,.014)
    const elbow=bounds(elbowRows,1)
    if(!Number.isFinite(elbow.mid))return {}
    let slope=clamp((h-elbow.mid)/(.18*reach),-1.6,.37)
    let horizontal=Math.abs(slope)<.43&&tips.size<.16
    const followHand=flat&&(!horizontal||Math.abs(elbow.mid-h)>.022)
    if(followHand){
      horizontal=true
      const close=bounds(plane(across,0,reach*.65,.014),1)
      slope=clamp((h-close.mid)/(.18*reach),-.19,.11)
    }
    const shoulderX=clamp(reach*(horizontal ? .30 : .345),.085,.15)
    const shoulderY=followHand?h+slope*(shoulderX-.83*reach):elbow.mid+slope*(shoulderX-.65*reach)
    const tipY=bounds(tip,1).mid
    if(!(shoulderY>.34&&shoulderY<.865)||(!horizontal&&tipY>shoulderY-.105))return {}
    arms.push({side,s,half,reach,shoulderX,shoulderY,slope,horizontal,tipY,tips})
  }
  const shoulderY=(arms[0].shoulderY+arms[1].shoulderY)/2
  if(Math.abs(arms[0].shoulderY-arms[1].shoulderY)>.09)return {}
  const horizontal=arms.every(a=>a.horizontal)
  const trunk=pts.filter(p=>Math.abs(p[0])<.064)
  function trunkZ(y){return bounds(plane(trunk,1,y,.014),2).mid}
  const yHips=shoulderY*.632
  const neck=shoulderY+.044,head=shoulderY+.081
  for(const [name,parent,y] of [['Hips',null,yHips],['Spine','Hips',shoulderY*.742],['Spine1','Spine',shoulderY*.84],
    ['Spine2','Spine1',shoulderY*.946],['Neck','Spine2',neck],['Head','Neck',head]]){
    add(name,parent,0,y,trunkZ(y))
  }
  for(const brazo of arms){
    const {side,s,half,reach,shoulderX,tipY,tips,horizontal,slope}=brazo
    const put=(suffix,parent,x,y,z)=>add(side+suffix,['Spine2','Hips'].includes(parent)?parent:side+parent,x*s,y,z)
    const armAt=x=>shoulderY+slope*(x-shoulderX)
    const limb=half.filter(p=>p[0]>shoulderX*.75&&Math.abs(p[1]-armAt(p[0]))<.105)
    function section(x,r=.014){
      const sample=plane(limb,0,x,r)
      return {y:bounds(sample,1).mid,z:bounds(sample,2).mid}
    }
    const wristX=brazo.wrist?.x??reach-(horizontal ? .081 : .053)
    const elbowX=brazo.elbow?.x??(wristX+shoulderX)*.5
    const wrist=brazo.wrist??section(wristX),elbow=brazo.elbow??section(elbowX)
    const shoulderZ=brazo.shoulderZ??section(shoulderX).z,wristY=wrist.y,elbowY=elbow.y
    put('Shoulder','Spine2',shoulderX*.39,shoulderY+.01,shoulderZ*.72)
    put('Arm','Shoulder',shoulderX,shoulderY,shoulderZ)
    put('ForeArm','Arm',elbowX,elbowY,elbow.z)
    put('Hand','ForeArm',wristX,wristY,wrist.z)
    const depth=bounds(plane(limb,0,reach-.036,.022),2)
    const endY=horizontal?tipY:tips.min+.014
    // Las guías definen el plano de la palma que usa el solucionador IK.
    // En un puño cerrado no se atribuye peso a una separación inexistente.
    for(const [finger,k] of [['Thumb',.96],['Index',.78],['Middle',.57],['Ring',.35],['Pinky',.14]]){
      for(let j=1;j<=3;j++){
        const t=(.23+j*.221)*(finger==='Thumb' ? .65 : 1)
        put('Hand'+finger+j,j===1?'Hand':'Hand'+finger+(j-1),wristX+(reach-wristX)*t,
          wristY+(endY-wristY)*t,depth.mid+(k-.5)*Math.max(.024,depth.size))
      }
    }
    const lower=half.filter(p=>p[0]<Math.max(.18,shoulderX*1.35))
    for(const [name,parent,t] of [['UpLeg','Hips',.566],['Leg','UpLeg',.31],['Foot','Leg',.103],['ToeBase','Foot',.039]]){
      const y=t*shoulderY,band=plane(lower,1,y,.014)
      const x=bounds(band,0),z=bounds(band,2)
      put(name,parent,x.mid*(name==='UpLeg' ? .93 : 1),y,name==='ToeBase'?z.min+z.size*.74:z.mid)
    }
    regions[side]={shoulderX,shoulderY,elbowX,elbowY,wristX,wristY,horizontal,tipY:tips.min,costado:brazo.costado}
  }
  if(joints.some(j=>j.position.some(x=>!Number.isFinite(x))))return {}
  const diagnostico=arms.map(a=>({lado:a.side,metodo:a.diagnostico?'eje':'extremos',...a.diagnostico}))
  return {joints,regions,palms:true,diagnostico,pose:horizontal?'T':'A',preferred:horizontal||arms.every(a=>a.tips.min>.425)}
}
