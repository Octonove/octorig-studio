// SPDX-License-Identifier: MIT
import {islas} from './body-islands.js'
import {identificarBandas} from './body-bandas.js'

const suave=(a,b,x)=>{
  const u=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return u*u*(3-2*u)
}

// Recortar por planos sin modificar la malla. Por debajo de las axilas
// una mano puede seguir separada del pantalón aun cuando sus proyecciones
// coincidan. Las costuras de UV se resuelven al medir los componentes.
export function prendas(p,h,{tri,raw},fit){
  const {joints,regions,pose,bajoSuperpuesto}=fit
  if(regions.Left.horizontal&&regions.Right.horizontal)return null
  const t=Uint32Array.from({length:tri.count},(_,i)=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4))
  function inferior(y){
    const caras=[]
    for(let i=0;i<t.length;i+=3){
      const a=t[i],b=t[i+1],c=t[i+2]
      if(Math.max(p[3*a+1],p[3*b+1],p[3*c+1])<=h*y)caras.push(a,b,c)
    }
    return islas(p,caras,h).filter(q=>q.ids.length>=12)
  }
  identificarBandas(p,h,fit,inferior)
  const bajo=inferior(.36)
  const puente=bajo.find(q=>q.min[0]<-.08&&q.max[0]>.08&&q.max[1]>.33)
  let dobladillo=null
  if(puente){
    // Exigir continuidad central en varias alturas. Los zapatos que
    // sólo se tocan en el suelo no justifican una prenda entre piernas.
    const centros=new Set()
    let inicio=1
    for(const i of puente.ids){
      const x=Math.abs(p[3*i])/h,y=p[3*i+1]/h
      if(x<.012&&y>.115){
        centros.add(Math.floor(y*50))
        inicio=Math.min(inicio,y)
      }
    }
    if(centros.size>=4&&inicio<.29&&puente.tam[0]>.205)dobladillo=inicio
  }
  const corte=pose==='vertical'?.556:Math.min(.62,Math.max(regions.Left.wristY,regions.Right.wristY)+.055)
  const partes=inferior(corte)
  const base=partes.find(q=>q.min[1]<.14&&q.min[0]<-.06&&q.max[0]>.06)
  if(!base)return null
  const juntas=partes.find(q=>q!==base&&q.min[0]<-.019&&q.max[0]>.019&&
    q.min[1]>.32&&q.min[2]>base.centro[2]+.057&&q.max[1]>corte-.022)
  const aisladas=new Uint8Array(p.length/3)
  const libres=['Left','Right'].filter((lado,k)=>{
    const g=regions[lado],s=k?-1:1
    const candidatas=partes.filter(q=>q!==base&&q.min[1]>.24&&q.max[1]>corte-.022&&
      s*q.centro[0]>.085&&Math.abs(q.centro[0]*s-g.wristX)<.052&&q.tam[1]>.035)
    if(g.contorno)for(const pieza of candidatas)for(const i of pieza.ids)aisladas[i]=k+1
    return candidatas.length>0
  })
  if(!libres.length&&!juntas&&!dobladillo)return null
  const id=n=>joints.findIndex(j=>j.name===n)
  const anchoTobillo=Math.abs(joints[id('LeftFoot')].position[0]-joints[id('RightFoot')].position[0])/(2*h)
  if(dobladillo){
    // Una falda ancha falsea la posición de rodilla medida por secciones.
    // Interpolar entre el tobillo visible y la cabeza femoral estimada.
    for(const [lado,s] of [['Left',1],['Right',-1]]){
      const muslo=joints[id(lado+'UpLeg')].position,rodilla=joints[id(lado+'Leg')].position
      const pie=joints[id(lado+'Foot')].position
      rodilla[0]=pie[0]*.53+muslo[0]*.47
      rodilla[2]=(pie[2]+muslo[2])*.5+.009*h
    }
  }
  if(juntas){
    // Mantener los dos antebrazos delante de la cintura sin abrir a la
    // fuerza una superficie donde los dedos de ambas manos se tocan.
    for(const [lado,s] of [['Left',1],['Right',-1]]){
      const objetivo=[s*juntas.tam[0]*.31*h,(juntas.max[1]-.12*juntas.tam[1])*h,juntas.centro[2]*h]
      const punta=[s*juntas.tam[0]*.052*h,(juntas.min[1]+.18*juntas.tam[1])*h,(juntas.centro[2]+.18*juntas.tam[2])*h]
      const codo=joints[id(lado+'ForeArm')].position
      codo[2]=.44*objetivo[2]+.56*codo[2]
      joints[id(lado+'Hand')].position=objetivo
      // Las guías inactivas de la palma siguen la dirección del puente
      // medido. No se asignan canales independientes sobre dedos soldados.
      for(const [d,n] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
        for(let k=1;k<=3;k++){
          const t=(.23+.24*k)*(d===0?.73:1)
          const q=objetivo.map((x,i)=>x+t*(punta[i]-x))
          q[2]+=(2-d)*.048*juntas.tam[2]*h
          joints[id(lado+'Hand'+n+k)].position=q
        }
      }
    }
  }
  const centrales=new Uint8Array(p.length/3)
  for(const i of base.ids)centrales[i]=1
  const manos=new Set(juntas?.ids??[])
  const informe={libres,manosJuntas:!!juntas,dobladillo,corte,corregidos:0}
  const tronco=id('Hips'),espalda=id('Spine'),pecho=id('Spine1')
  const piernas=['Left','Right'].map(lado=>[id(lado+'UpLeg'),id(lado+'Leg')])
  const brazo=joints.map(j=>/Hand|Arm|Shoulder/.test(j.name))
  function aplicar({indices,weights,metrics}){
    const asignar=(i,pares)=>{
      const a=pares.filter(q=>q[1]>1e-8).sort((a,b)=>b[1]-a[1]).slice(0,4)
      const suma=a.reduce((s,q)=>s+q[1],0)
      if(!(suma>0))return
      for(let j=0;j<4;j++){
        indices[i*4+j]=a[j]?.[0]??0
        weights[i*4+j]=(a[j]?.[1]??0)/suma
      }
      informe.corregidos++
    }
    for(let i=0;i<p.length/3;i++){
      const x=p[3*i]/h,y=p[3*i+1]/h,k=x<0?1:0
      if(y>.81||y<.08)continue
      const actual=Array.from({length:4},(_,j)=>[indices[4*i+j],weights[4*i+j]])
      const mezcla=(pares,u)=>asignar(i,[...pares.map(([id,w])=>[id,w*u]),
        ...actual.map(([id,w])=>[id,w*(1-u)])].reduce((a,[id,w])=>{
          const previo=a.find(q=>q[0]===id)
          if(previo)previo[1]+=w
          else a.push([id,w])
          return a
        },[]))
      // La proyección de un pulgar sobre la cara interna del antebrazo
      // puede confundirse con el pantalón. La conectividad del corte
      // prevalece sobre la proyección hasta el borde de la muñeca.
      if(!juntas&&aisladas[i]&&y<corte-.012){
        const lado=aisladas[i]===1?'Left':'Right'
        const g=regions[lado]
        const u=suave(g.wristY-.025,g.wristY+.023,y)
        const brazo=actual.filter(([j,w])=>w>0&&joints[j].name.startsWith(lado)&&/Arm|Hand/.test(joints[j].name))
        const peso=brazo.reduce((a,b)=>a+b[1],0)
        const pares=y<g.wristY-.025||peso<.01?[[id(lado+'Hand'),1-u],[id(lado+'ForeArm'),u]]:
          brazo.map(([j,w])=>[j,w/peso])
        mezcla(pares,1-suave(corte-.026,corte-.012,y))
        continue
      }
      if(juntas&&y>.42){
        // Las manos cerradas forman una sola pieza. Acompañan la
        // respiración del torso sin partir el puente por la mitad.
        if(manos.has(i)){
          const izq=suave(-.019,.019,x)
          const sobreMano=suave(juntas.max[1],juntas.centro[1]-.008,y)
          asignar(i,[[id('LeftHand'),izq*sobreMano],[id('RightHand'),(1-izq)*sobreMano],
            [id('LeftForeArm'),izq*(1-sobreMano)],[id('RightForeArm'),(1-izq)*(1-sobreMano)]])
          continue
        }
        const u=suave(.42,.512,y),v=suave(.52,.67,y)
        const seguir=[[tronco,1-u],[espalda,u*(1-v)],[pecho,u*v]]
        mezcla(seguir,1-suave(.63,.764,y))
        if(y>=.512)continue
      }
      if(bajoSuperpuesto&&centrales[i]&&!dobladillo){
        // El borde de la prenda cruza el plano medio sin una costura
        // entre piernas. La tela acompaña ambos fémures con una mezcla
        // continua, anclada en la pelvis y limitada al tramo observado.
        const {bajo,y:raiz}=bajoSuperpuesto
        const tela=suave(bajo-.078,bajo-.012,y)*(1-suave(raiz-.035,raiz+.045,y))
        if(tela>0){
          const izq=suave(-anchoTobillo*1.6,anchoTobillo*1.6,x)
          const caida=suave(raiz,bajo-.026,y)
          mezcla([[tronco,1-caida],[piernas[0][0],izq*caida],[piernas[1][0],(1-izq)*caida]],tela)
          continue
        }
      }
      if(dobladillo&&y<.525){
        // Reparto continuo entre ambas piernas desde la cintura hasta
        // el bajo. Recuperar la influencia individual en las pantorrillas.
        const tela=suave(Math.max(.088,dobladillo-.072),dobladillo+.026,y)
        if(tela<=0)continue
        const ancho=Math.max(.107,anchoTobillo*2.7)
        const izq=suave(-ancho,ancho,x)
        const soporte=suave(.50,.37,y)
        const tibia=suave(.355,.193,y)
        const pares=[[tronco,1-soporte]]
        for(const [j,[muslo,pierna]] of piernas.entries()){
          const parte=soporte*(j?1-izq:izq)
          pares.push([muslo,parte*(1-tibia)],[pierna,parte*tibia])
        }
        if(y<.48||centrales[i])mezcla(pares,tela)
        continue
      }
      if(!centrales[i]||!libres.includes(k?'Right':'Left')||y>=corte-.02)continue
      if(!actual.some(([id,w])=>brazo[id]&&w>0))continue
      // Retirar también los residuos subpíxel, conservando el campo de pierna si basta con normalizar.
      if(actual.every(([id,w])=>!brazo[id]||w<1e-6)){
        asignar(i,actual.filter(([id])=>!brazo[id]))
        continue
      }
      // Si toda la influencia fue asignada a un dedo desaparece
      // también el peso de referencia. Reconstruir la transición de
      // cadera y muslo a partir de las secciones del lado correspondiente.
      const u=suave(.4,.554,y),v=suave(.502,.646,y)
      const pierna=suave(.337,.193,y)
      asignar(i,[[tronco,u*(1-v)],[espalda,u*v],[piernas[k][0],(1-u)*(1-pierna)],[piernas[k][1],(1-u)*pierna]])
    }
    metrics.prendas=informe
  }
  return {informe,aplicar}
}
