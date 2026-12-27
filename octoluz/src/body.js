// SPDX-License-Identifier: MIT
// Preparación nativa del cuerpo. Entrada y salida GLB autocontenidas.
import {Matrix3,Matrix4,Vector3} from 'three'
import {prepareInput} from './body-input.js'
import {fitJoints,fitPalms} from './body-fit.js'
import {clasificarPiezas,ajustarPiezas} from './body-islands.js'
import {erguido} from './body-upright.js'
import {skinWeights} from './body-weights.js'
import {suavizarMangas} from './body-diffusion.js'
import {prendas} from './body-clothing.js'
import {anatomia,revisarAnatomia} from './anatomia.js'
import {pesarDedos} from './dedos.js'
import {regularTransicion,interiorMetacarpo} from './manos31.js'
import {separarSuperficies} from './superficies32.js'
import {protegerCintura} from './cintura33.js'
import {protegerMangas} from './manga33.js'
import {acondicionarPlantas} from './body-sole.js'
import {separarPaso,inclinarPies,alinearCaderas} from './body-base31.js'
import {asentarPaso,brazosVerticales,verticalEstrecha} from './body-scan.js'
import {medirVolumen} from './volumen-corporal.js'
import {vincularManga} from './manga.js'
import {redistribuirHombros} from './hombros.js'
import {refinarCentros,recuperarCentros} from './body-centros.js'
import {explorarManos,regularPiel,separarSuelas} from './body-escaneo.js'
import {reconstruirPivotes,reconstruirCosturas} from './body-reconstruccion.js'
import {repararPalmas} from './manos30.js'
import {rescatarPalmas} from './body-rescate.js'
import {interpolarBandas} from './body-bandas.js'
import {controlDedos} from './body-dedos.js'
import {recuperarManos} from './manos-radiales.js'
import {separarCabeza} from './cabeza-grande.js'
import {fijarPiezas} from './piezas-altas.js'
import {brazosAbiertos,bajoSuperpuesto} from './body-abierto.js'

const check=(condition,message)=>{if(!condition)throw Error(message)}
const align=n=>Math.ceil(n/4)*4
function parse(bytes){
  check(Buffer.isBuffer(bytes)&&bytes.length>=32&&bytes.length<=128*1024*1024,'Se requiere un GLB de hasta 128 MiB')
  const n=bytes.readUInt32LE(12)
  check(bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length&&
    n<24*1024*1024&&n%4===0&&n+28<bytes.length&&bytes.toString('ascii',16,20)==='JSON'&&
    bytes.readUInt32LE(n+24)===0x004e4942&&bytes.readUInt32LE(n+20)===bytes.length-n-28,'Cabecera o secciones GLB no válidas')
  const gltf=JSON.parse(bytes.toString('utf8',20,n+20))
  const raw=Buffer.from(bytes.subarray(n+28))
  check(gltf.asset?.version==='2.0'&&gltf.buffers?.length===1&&gltf.buffers[0].byteLength<=raw.length&&
    ![...gltf.buffers,...gltf.images||[]].some(o=>o.uri!==undefined),'El GLB debe incluir imágenes y datos internos')
  return prepareInput(gltf,raw)
}
const axes=['X','Y','Z']
function normalize({gltf,raw,pos,nor,matrix,planar,uv,tri},height,{up='auto',front:frontAxis='auto',tejidos,adaptativo}){
  for(const a of [up,frontAxis])check(a==='auto'||typeof a==='string'&&/^[+-][XYZ]$/.test(a),'Eje inválido. Elige auto, +X, -X, +Y, -Y, +Z o -Z')
  const node=gltf.nodes[0]
  const normalMatrix=new Matrix3().getNormalMatrix(matrix)
  const values=new Float64Array(pos.count*3),positions=new Float32Array(pos.count*3)
  const normales=tejidos?new Float32Array(pos.count*3):null
  const lo=new Vector3(Infinity,Infinity,Infinity),hi=new Vector3(-Infinity,-Infinity,-Infinity)
  const p=new Vector3()
  function get(accessor,i){
    const k=accessor.start+i*accessor.stride
    return p.set(raw.readFloatLE(k),raw.readFloatLE(k+4),raw.readFloatLE(k+8))
  }
  function put(accessor,i){
    const k=accessor.start+i*accessor.stride
    raw.writeFloatLE(p.x,k);raw.writeFloatLE(p.y,k+4);raw.writeFloatLE(p.z,k+8)
  }
  for(let i=0;i<pos.count;i++){
    get(pos,i).applyMatrix4(matrix).toArray(values,3*i)
    check(Number.isFinite(p.lengthSq()),'Posición de vértice no válida')
    lo.min(p);hi.max(p)
  }
  // El eje de menor extensión suele ser la profundidad. En caso de duda,
  // la separación entre las dos plantas distingue los pies de una corona
  // ancha y de los dedos de una mano en una pose T.
  const dims=hi.clone().sub(lo).toArray(),sorted=[0,1,2].sort((a,b)=>dims[b]-dims[a])
  const depth=frontAxis==='auto'?sorted.findLast(i=>axes[i]!==up[1]):axes.indexOf(frontAxis[1])
  const vertical=up==='auto'?sorted.find(i=>i!==depth):axes.indexOf(up[1])
  check(depth!==vertical,'Los ejes de altura y frente no pueden coincidir')
  const candidates=sorted.filter(i=>i!==depth)
  const low=lo.toArray(),top=hi.toArray()
  function verticalScore(axis,s){
    const across=3-axis-depth,m=(low[across]+top[across])/2
    let extent=0,left=0,right=0,gap=Infinity
    for(let i=0;i<values.length;i+=3){
      const d=s>0?top[axis]-values[i+axis]:values[i+axis]-low[axis]
      const x=(values[i+across]-m)/dims[axis]
      if(d<.047*dims[axis])extent=Math.max(extent,Math.abs(x))
      if(d>.934*dims[axis]){
        left=Math.max(left,-x)
        right=Math.max(right,x)
        gap=Math.min(gap,Math.abs(x))
      }
    }
    const legs=gap>.005&&gap<.078&&Math.min(left,right)>.05&&Math.max(left,right)<.235&&Math.abs(left-right)<.054
    return extent-(legs ? .43 : 0)
  }
  const options=up==='auto'?candidates.flatMap(i=>[1,-1].map(s=>({i,s,score:verticalScore(i,s)+
    .55*(1-dims[i]/dims[vertical])+(s<0 ? .035 : 0)+(i!==1 ? .015 : 0)}))):[{i:vertical,s:up[0]==='+'?1:-1}]
  const {i:axis,s:polarity}=options.sort((a,b)=>a.score-b.score)[0]
  const yAxis=new Vector3().setComponent(axis,polarity)
  const zAxis=new Vector3().setComponent(depth,frontAxis[0]==='-'?-1:1)
  const basis=new Matrix4().makeBasis(new Vector3().crossVectors(yAxis,zAxis),yAxis,zAxis).transpose()
  if(!basis.equals(new Matrix4())){
    normalMatrix.premultiply(new Matrix3().setFromMatrix4(basis))
    lo.set(Infinity,Infinity,Infinity);hi.set(-Infinity,-Infinity,-Infinity)
    for(let i=0;i<values.length;i+=3){
      p.fromArray(values,i).applyMatrix4(basis).toArray(values,i)
      lo.min(p);hi.max(p)
    }
  }
  const measure=hi.clone().sub(lo)
  check(measure.y>0&&measure.x/measure.y>(tejidos ? .184 : .25)&&measure.x/measure.y<1.6&&measure.z/measure.y>.045&&measure.z/measure.y<.62,
    'El personaje debe estar de pie. Revisa los ejes up y front')
  const origin=lo.clone().lerp(hi,.5);origin.y=lo.y
  const factor=height/measure.y
  // La extensión de la punta del pie respecto al tobillo da el frente.
  let front=-Infinity,back=Infinity,ankleMin=Infinity,ankleMax=-Infinity
  for(let i=0;i<values.length;i+=3){
    const h=(values[i+1]-lo.y)/measure.y,z=values[i+2]
    if(h<.054){front=Math.max(front,z);back=Math.min(back,z)}
    if(h>.085&&h<.135){ankleMin=Math.min(ankleMin,z);ankleMax=Math.max(ankleMax,z)}
  }
  check(frontAxis!=='auto'||Number.isFinite(front+back+ankleMin+ankleMax),'No se pudo determinar el frente a partir de los pies')
  const sign=frontAxis==='auto'&&(front+back)<(ankleMin+ankleMax)?-1:1
  lo.set(Infinity,Infinity,Infinity);hi.set(-Infinity,-Infinity,-Infinity)
  for(let i=0;i<pos.count;i++){
    p.fromArray(values,3*i).sub(origin).multiplyScalar(factor)
    p.x*=sign;p.z*=sign
    p.toArray(positions,3*i)
    p.fromArray(positions,3*i)
    lo.min(p);hi.max(p);put(pos,i)
    get(nor,i).applyNormalMatrix(normalMatrix)
    check(Number.isFinite(p.lengthSq())&&p.lengthSq()>.9,'Normal ausente o inválida')
    p.x*=sign;p.z*=sign;put(nor,i)
    if(normales)p.toArray(normales,3*i)
  }
  if(tejidos&&measure.x/measure.y<=.25)check(verticalEstrecha(positions,height),
    'No se pudo identificar la postura estrecha de pie. Revisa los ejes up y front')
  const paso=tejidos&&adaptativo?separarPaso(positions,height,normales,{raw,tri}):undefined
  const suelas=tejidos&&adaptativo&&!paso?separarSuelas(positions,height,normales,{raw,tri}):undefined
  let asentamiento=paso??(tejidos?asentarPaso(positions,height,normales,{raw,tri}):undefined)
  const angulos=tejidos&&adaptativo?inclinarPies(positions,height,normales):[]
  if(angulos.length)asentamiento={...asentamiento,angulos}
  const plantas=tejidos?acondicionarPlantas(positions,height,normales):undefined
  if(suelas||asentamiento||plantas?.some(q=>q.modificados)){
    if(suelas||asentamiento){lo.set(Infinity,Infinity,Infinity);hi.set(-Infinity,-Infinity,-Infinity)}
    for(let i=0;i<pos.count;i++)if(suelas||asentamiento||positions[3*i+1]<height*.054){
      p.fromArray(positions,3*i);put(pos,i)
      if(suelas||asentamiento){lo.min(p);hi.max(p)}
      p.fromArray(normales,3*i);put(nor,i)
    }
  }
  // Solo para piezas sin textura. La proyección UV frontal no modifica los
  // canales de las piezas que sí los traían.
  for(const [from,to] of planar){
    for(let i=from;i<to;i++){
      raw.writeFloatLE((positions[i*3]-lo.x)/(hi.x-lo.x),uv.start+i*8)
      raw.writeFloatLE(1-positions[i*3+1]/height,uv.start+i*8+4)
    }
  }
  pos.a.min=lo.toArray();pos.a.max=hi.toArray()
  delete nor.a.min;delete nor.a.max
  for(const key of ['rotation','translation','scale','matrix'])delete node[key]
  return {positions,plantas,transform:{...(suelas?{suelas}:{}),...(asentamiento?{asentamiento}:{}),scale:factor,origin:origin.toArray(),turnY:sign<0?180:0,up:'+Y',front:'+Z',
    sourceUp:(polarity>0?'+':'-')+axes[axis],sourceFront:(sign*zAxis.getComponent(depth)>0?'+':'-')+axes[depth]}}
}
function escribir(gltf,blocks,length){
  gltf.buffers[0].byteLength=length
  const json=Buffer.from(JSON.stringify(gltf)),text=Buffer.alloc(align(json.length),32)
  json.copy(text)
  const header=Buffer.alloc(20),bin=Buffer.alloc(8)
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+length,8)
  header.writeUInt32LE(text.length,12);header.write('JSON',16)
  bin.writeUInt32LE(length);bin.writeUInt32LE(0x004e4942,4)
  return Buffer.concat([header,text,bin,...blocks])
}
// El personaje en una sola malla con los mismos puntos que verá el rig, para mirarlo antes de actuar.
export function unificar(bytes){
  const {gltf,raw}=parse(bytes)
  return escribir(gltf,[raw],raw.length)
}
function pack({gltf,raw,attrs},joints,indices,weights){
  const blocks=[raw]
  let length=raw.length
  function append(data,type,componentType,count,vertex=true){
    const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
    const start=align(length)
    if(start>length)blocks.push(Buffer.alloc(start-length))
    blocks.push(bytes)
    const bufferView=gltf.bufferViews.push({buffer:0,byteOffset:start,byteLength:bytes.length,...vertex?{target:34962}:{}})-1
    length=start+bytes.length
    return gltf.accessors.push({bufferView,type,componentType,count})-1
  }
  attrs.JOINTS_0=append(indices,'VEC4',5121,indices.length/4)
  attrs.WEIGHTS_0=append(weights,'VEC4',5126,weights.length/4)
  const bind=new Float32Array(joints.length*16),bones=new Map(),ids=[]
  joints.forEach(({name,parent,position},i)=>{
    const ancestor=bones.get(parent)
    const translation=position.map((x,k)=>x-(ancestor?.position[k]??0))
    const id=gltf.nodes.push({name,translation})-1
    ids.push(id)
    bones.set(name,{id,position})
    if(parent)(gltf.nodes[ancestor.id].children??=[]).push(id)
    else gltf.scenes[0].nodes.push(id)
    new Matrix4().makeTranslation(-position[0],-position[1],-position[2]).toArray(bind,16*i)
  })
  const inverseBindMatrices=append(bind,'MAT4',5126,joints.length,false)
  gltf.skins=[{name:'OctoLuz',joints:ids,skeleton:ids[0],inverseBindMatrices}]
  gltf.nodes[0].skin=0
  return escribir(gltf,blocks,length)
}
export async function rigBody(inputBuffer,{height=2.1,up='auto',front='auto',tejidos=false,alternativa=false,adaptativo=false,rescate=false}={}) {
  check(Number.isFinite(height)&&height>=.1&&height<=100,'Altura entre 0,1 y 100')
  const model=parse(inputBuffer)
  const {positions,transform,plantas}=normalize(model,height,{up,front,tejidos,adaptativo})
  const semantica=tejidos?clasificarPiezas(positions,height,model):null
  const contorno=semantica?.muestra??positions
  const palms=fitPalms(contorno,height)
  let fit,result
  if(!palms.preferred){
    try{
      fit=fitJoints(contorno,height)
      result=skinWeights(positions,height,fit)
    }catch(e){if(e.constructor!==Error||!tejidos&&!palms.joints)throw e}
  }
  if(!result){
    fit=palms.joints||!tejidos?palms:erguido(contorno,height)
    try{result=skinWeights(positions,height,fit)}catch(e){
      if(!tejidos||fit.pose==='vertical')throw e
      fit=erguido(contorno,height);result=skinWeights(positions,height,fit)
    }
  }
  let ajuste=anatomia(positions,height,model,fit,alternativa)
  if(tejidos&&!ajuste)ajuste=brazosAbiertos(positions,height,model,fit)
  if(tejidos&&!ajuste)ajuste=recuperarCentros(positions,height,model,fit)
  if(alternativa&&!ajuste&&fit.pose==='A'&&fit.diagnostico?.some(a=>a.metodo==='extremos')){
    const vertical=erguido(contorno,height)
    ajuste=anatomia(positions,height,model,vertical,true)??vertical
  }
  let centros
  if(ajuste){
    try{
      const refinados=tejidos?refinarCentros(positions,height,model,ajuste):undefined
      if(tejidos)ajuste.bajoSuperpuesto=bajoSuperpuesto(positions,height,model,ajuste)
      const segundo=skinWeights(positions,height,ajuste)
      centros=refinados
      fit=ajuste
      result=segundo
    }catch(error){
      if(!error.message.startsWith('No se pudieron aislar'))throw error
    }
  }
  if(transform.asentamiento?.metodo){
    transform.asentamiento.caderas=alinearCaderas(positions,height,model,fit)
  }
  const {indices,weights,metrics}=result
  const ropa=tejidos?prendas(positions,height,model,fit):null
  if(tejidos)suavizarMangas(positions,height,model,fit,result)
  if(tejidos)redistribuirHombros(positions,height,model,fit,result)
  if(ropa){
    ropa.aplicar(result)
    if(ropa.informe.manosJuntas)fit.manos=[]
    const m=model.gltf.meshes[0]
    m.extras={...m.extras,prendas:ropa.informe}
  }
  if(metrics.mangas?.unidas.length){
    const m=model.gltf.meshes[0]
    m.extras={...m.extras,mangasUnidas:metrics.mangas.unidas}
  }
  const piezas=tejidos?ajustarPiezas(semantica,positions,height,fit.joints,result):undefined
  if(tejidos&&fit.palms&&!ropa?.informe.manosJuntas)recuperarManos(positions,height,model,fit,result)
  const escaneo=adaptativo&&tejidos&&fit.bandas&&!fit.manos?.length?explorarManos(positions,height,model,fit):undefined
  const salvadas=rescate&&tejidos&&!escaneo?rescatarPalmas(positions,height,model,fit,result):undefined
  let volumen=medirVolumen(positions,height,model,fit,{centrar:!!escaneo||!!fit.anatomica||!!fit.manos?.some(m=>m.radial)})
  if(salvadas?.length&&volumen.fuera.length){
    const antes=volumen
    for(const n of antes.fuera){
      const dedo=n.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)3$/)
      if(!dedo||!salvadas.some(a=>a.lado===dedo[1]))continue
      const j=fit.joints.find(z=>z.name===n)
      const prev=fit.joints.find(z=>z.name===j.parent).position
      const mano=fit.manos.find(m=>m.lado===dedo[1])
      const rama=mano.dedos[['Thumb','Index','Middle','Ring','Pinky'].indexOf(dedo[2])]
      const previo=j.position,local=rama[2]
      // En un borde corto, contraer la última articulación hacia la
      // interfalángica dentro de la misma rama. Exigir paridad 3D.
      for(const ratio of [.78,.56,.47,.39,.30,.23]){
        j.position=prev.map((x,k)=>x+ratio*(previo[k]-x))
        const b=medirVolumen(positions,height,model,fit)
        if(!b.fuera.includes(n)&&!b.indeterminados.includes(n)){
          rama[2]=rama[1].map((x,k)=>x+ratio*(local[k]-x))
          salvadas.find(a=>a.lado===dedo[1]).recentrado={hueso:n,ratio}
          volumen=b
          break
        }
        j.position=previo
      }
    }
  }
  const mangas=tejidos&&!ropa?.informe.manosJuntas?vincularManga(positions,height,fit.joints,result):[]
  const verticales=escaneo?interpolarBandas(positions,height,model,fit,result):tejidos&&!ropa?.informe.manosJuntas?brazosVerticales(positions,height,model,fit,result):[]
  const fusion=salvadas&&!fit.manos?.length&&fit.pose==='vertical'&&metrics.mangas?.unidas.length===2
  if(fusion){
    // Realinear la muñeca en un plano de sección transversal si el
    // pivote cae al exterior de una prenda unida al muslo.
    for(const n of volumen.fuera.filter(k=>/^(Left|Right)Hand$/.test(k))){
      const j=fit.joints.find(z=>z.name===n)
      const [x,y,z]=j.position,s=Math.sign(x)
      let limite=-Infinity
      for(let k=0;k<positions.length;k+=3)
        if(Math.hypot(y-positions[k+1],z-positions[k+2])<height*.012)
          limite=Math.max(limite,s*positions[k])
      if(limite<=.065*height||Math.abs(limite-s*x)>.022*height)continue
      const dx=s*(limite-.009*height)-x
      const grupo=fit.joints.filter(a=>a.name.startsWith(n))
      for(const a of grupo)a.position[0]+=dx
      const b=medirVolumen(positions,height,model,fit)
      if(!b.fuera.includes(n)&&!b.indeterminados.includes(n)){
        volumen=b
        salvadas.push({metodo:'transversal de muñeca',hueso:n,dx})
      }else for(const a of grupo)a.position[0]-=dx
    }
    const superficie=regularPiel(positions,height,model,fit,result,true)
    salvadas.push({metodo:'transición manga y muslo',...superficie})
    const m=model.gltf.meshes[0]
    m.extras={...m.extras,prendas:{...m.extras?.prendas,escaneo:true}}
  }
  let reconstruccion
  if(salvadas){
    reconstruccion=reconstruirPivotes(positions,height,model,fit,volumen)
    if(reconstruccion.pivotes.length)volumen=medirVolumen(positions,height,model,fit)
    if(fusion){
      reconstruccion.costuras=reconstruirCosturas(positions,height,model,fit,result)
      if(reconstruccion.costuras)pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
    }
  }
  if(reconstruccion&&volumen.fuera.length){
    const cambios=interiorMetacarpo(positions,height,model,fit,volumen)
    if(cambios.length){
      reconstruccion.metacarpos=cambios
      volumen=medirVolumen(positions,height,model,fit)
    }
  }
  pesarDedos(positions,height,fit,result)
  if(escaneo){
    escaneo.piel=regularPiel(positions,height,model,fit,result)
    // Recalcular las influencias de la malla exportada sin proyectar de nuevo.
    pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
    const m=model.gltf.meshes[0]
    m.extras={...m.extras,prendas:{...m.extras?.prendas,escaneo:true}}
  }
  if(reconstruccion&&fit.manos?.length===1){
    const cambios=repararPalmas(positions,height,model,fit,result,()=>medirVolumen(positions,height,model,fit))
    if(cambios?.length){
      reconstruccion.palmas=cambios
      volumen=medirVolumen(positions,height,model,fit)
      pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
    }
  }
  if(reconstruccion){
    const antes=indices.slice(),previos=weights.slice()
    const cambios=regularTransicion(positions,height,model,fit,result)
    if(cambios.length){
      const contar=()=>pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
      const pasivos=metrics.passive.slice()
      contar()
      const rechazo=cambios.some(v=>v.retencion<.5)||metrics.unused.length||metrics.passive.some(x=>!pasivos.includes(x))
      if(rechazo){indices.set(antes);weights.set(previos);contar()}
      reconstruccion.transicion={cambios,rechazo:!!rechazo}
      if(!rechazo&&cambios.some(v=>v.fusion)&&metrics.passive.length===30){
        const m=model.gltf.meshes[0]
        const fijas=cambios.filter(v=>v.fusion).map(v=>v.lado)
        m.extras={...m.extras,munecasFijas:fijas}
        reconstruccion.transicion.munecasFijas=fijas
      }
    }
  }
  if(reconstruccion?.costuras?.dominantes&&!reconstruccion.costuras.rechazo&&metrics.passive.length===30){
    // Sin ramas digitales, conservar el ángulo entre muñeca y puño de la manga.
    const m=model.gltf.meshes[0]
    reconstruccion.costuras.munecasFijas=['Left','Right']
    m.extras={...m.extras,munecasFijas:reconstruccion.costuras.munecasFijas}
  }
  let superficies
  if(tejidos&&fit.pose==='vertical'&&!fit.manos?.length&&metrics.passive.length===30){
    const copia=indices.slice(),original=weights.slice()
    superficies=separarSuperficies(positions,height,model,fit,result)
    if(superficies&&!superficies.rechazo){
      const contar=()=>pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
      contar()
      if(metrics.unused.length){
        superficies.rechazo='huesos sin influencia'
        indices.set(copia);weights.set(original);contar()
      }
    }
  }
  const cintura=tejidos?protegerCintura(positions,height,model,fit,result,reconstruccion?.costuras):null
  if(cintura){
    pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
    // Una prenda sin ramales bajos puede conservar el antebrazo por encima
    // de la cintura. No impedir la resolución de contactos si ambas muñecas
    // conservan influencia fuera de la zona corregida.
    const sinSoporte=['LeftHand','RightHand'].every(n=>metrics.unused.includes(n))
    if(cintura.sinPalmas&&!sinSoporte)cintura.limitados=[]
    if(cintura.limitados.length){
      const m=model.gltf.meshes[0]
      const prendas={...m.extras?.prendas,brazosLimitados:cintura.limitados}
      if(cintura.sinPalmas)prendas.manosJuntas=true
      m.extras={...m.extras,prendas}
      metrics.prendas=prendas
    }
  }
  const mangaLibre=tejidos?protegerMangas(positions,height,model,fit,result):null
  if(mangaLibre)pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
  const caras=tejidos?Uint32Array.from({length:model.tri.count},(_,k)=>model.raw.readUIntLE(model.tri.start+k*model.tri.stride,model.tri.size??4)):null
  const cabeza=tejidos?separarCabeza(positions,height,caras,fit.joints,result):null
  if(cabeza){
    pesarDedos(positions,height,{joints:fit.joints,manos:[]},result)
    volumen=medirVolumen(positions,height,model,fit)
  }
  const fijas=tejidos?fijarPiezas(positions,height,caras,fit.joints,result):[]
  const revision=revisarAnatomia(fit,height,metrics,alternativa)
  if(mangaLibre)revision.mangaLibre=mangaLibre
  if(cabeza)revision.cabeza=cabeza
  if(fijas.length)revision.fijas=fijas
  if(cintura)revision.cintura=cintura
  if(superficies)revision.superficies=superficies
  if(verticales.length)revision.verticales=verticales
  if(mangas.length)revision.mangas=mangas
  if(fit.sagital)revision.metodo='contornos 3D y cortes sagitales'
  if(fit.bajoSuperpuesto)revision.bajoSuperpuesto=fit.bajoSuperpuesto
  if(centros){
    // Mantener el contrato de ajustes primarios de hombros y caderas.
    // La segunda pasada se informa aparte sin perder su posición inicial.
    const segunda=a=>a.metodo==='centro tras horquilla'
    revision.centros=centros.filter(a=>!segunda(a))
    const rodillas=centros.filter(segunda)
    if(rodillas.length)revision.rodillas=rodillas
  }
  if(tejidos&&fit.manos?.length){
    const gruposDedos={}
    for(const mano of fit.manos){
      const lado=revision.lados.find(a=>a.lado===mano.lado)
      if(mano.radial)lado.ramasRadiales=mano.radial
      const control=controlDedos(positions,height,model,fit,result,mano)
      if(!control)continue
      lado.controlDedos=control
      const solidarios=control.grupos.filter(g=>g.length>1)
      if(!solidarios.length)continue
      lado.dedosSolidarios=true
      gruposDedos[mano.lado]=solidarios
    }
    const m=model.gltf.meshes[0]
    m.extras={...m.extras,gruposDedos}
  }
  if(escaneo){
    for(const estado of escaneo.manos){
      const datos=revision.lados.find(r=>r.lado===estado.lado)
      estado.articulada=datos.articulados
      if(estado.articulada)estado.riesgo=datos.controlDedos?.completo?null:'falanges acopladas'
    }
    revision.escaneo=escaneo
  }
  if(reconstruccion)revision.reconstruccion=reconstruccion
  if(salvadas)revision.rescate=salvadas
  revision.volumen=volumen
  const fuera=volumen.fuera.filter(n=>!metrics.passive.includes(n))
  if(fuera.length)revision.alertas.push('Fuera del volumen · '+fuera.join(', '))
  if(volumen.indeterminados.length)revision.alertas.push('Volumen indeterminado en '+volumen.indeterminados.length+' huesos')
  revision.valido=!revision.alertas.length
  // Mantener el índice nulo en los canales vacíos de JOINTS_0.
  for(let i=0;i<weights.length;i++)if(weights[i]===0)indices[i]=0
  const bytes=pack(model,fit.joints,indices,weights)
  check(bytes.length<128*1024*1024,'La malla con pesos supera el máximo de 128 MiB')
  const report={joints:fit.joints,bones:fit.joints.length,height,vertices:model.pos.count,triangles:model.tri.count/3,
    transform,input:model.conversion,bytes:bytes.length,piezas,weights:metrics,method:revision.metodo+' y campos de influencia locales',
    pose:fit.pose||'A',hands:revision.lados.some(l=>l.dedos.length)?'articulated':'rigid',
    diagnosticoBrazos:fit.diagnostico,anatomia:revision,plantas}
  return {bytes,report}
}
