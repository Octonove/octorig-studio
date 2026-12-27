// SPDX-License-Identifier: MIT
// Capa de actuación contenida para animales con ojo de superficie.
// El reposo conserva la textura original. Al parpadear se despliegan dos
// bandas de piel siguiendo el relieve local por encima de la córnea.
import {abrirGLB,verificar} from './face-glb.js'
import {project,texture} from './face-view.js'

const acotar=x=>Math.min(1,Math.max(0,x))
const paso=x=>acotar(x)**2*(3-2*acotar(x))
const filas=11,columnas=59
function bandas(io,p,datos,orb,eye,guia,tri,caras,n,imagen,humano){
 const {pos,uv,col,nor}=datos
 const centro=guia&&Math.hypot(...guia.map((u,k)=>u-eye.center[k]))<eye.width*.38?guia:eye.center
 const [cx,cy,cz]=centro,w=eye.width
 const talla=384,span=w*2
 const pro=project({pos,tri,uv,map:imagen,color:col,stride:3},{cx,top:cy+span/2,span,rows:talla,cols:talla})
 const pixel=(x,y)=>(Math.round(talla/2-y*talla/2)*talla+Math.round(talla/2+x*talla/2))
 function profundidad(x,y){
  const k=pixel(x,y)
  let d=-Infinity
  for(const off of [-talla,0,talla])for(const i of [-1,0,1])d=Math.max(d,pro.z[k+off+i])
  verificar(Number.isFinite(d)&&Math.abs(d-cz)<w,'No hay superficie del ojo para retraer el pliegue')
  return d
 }
 const ancho=humano?.583:.626,altura=humano?.257:.368
 const curvatura=n?1:-1
 const o=orb.first
 const limite=2*filas*columnas
 verificar(orb.count>=limite&&o+limite<=pos.length/3,'Presupuesto insuficiente para el borde palpebral')
 const donante=orb.material?.anchor
 verificar(donante&&imagen,'Faltan datos de color')
 const u=Math.floor((donante[0]%1+1)%1*imagen.w),v=Math.floor((donante[1]%1+1)%1*imagen.h)
 const pigmento=imagen.pixels.subarray((u+v*imagen.w)*3,(u+v*imagen.w)*3+3)
 const cierre=new Map(),arco=new Map()
 for(const superior of [true,false]){
  const signo=superior?1:-1
  const base=o+(superior?0:filas*columnas)
  for(let j=0;j<filas;j++)for(let k=0;k<columnas;k++){
   const h=j/(filas-1),t=2*k/(columnas-1)-1
   const x=t*ancho,lado=Math.pow(Math.max(.003,1-t*t),.68)
   const linea=humano?.054*t*curvatura-.063*lado:.052*t*curvatura-.048*lado
   const margen=signo*altura*(superior?1.18:.85)*lado
   const y0=linea+margen*(1.015-.035*h)
   const y1=linea+margen*(1-h)-signo*.003*h
   const a=profundidad(x,y0)-.041*w
   const d=profundidad(x,y1)+w*(.016+.013*lado-.04*(1-paso(h*4)))
   const mitad=profundidad(x,(y0+y1)/2)+w*(.017+.023*lado-.042*(1-paso(h*4)))
   const i=base+j*columnas+k
   pos.set([cx+w*x,cy+w*y0,a],3*i)
   const pasoNormal=humano?.082:.02
   const tx=(profundidad(x+pasoNormal,y1)-profundidad(x-pasoNormal,y1))/(2*pasoNormal*w)
   const ty=(profundidad(x,y1+pasoNormal)-profundidad(x,y1-pasoNormal))/(2*pasoNormal*w)
   const l=Math.hypot(tx,ty,1)
   nor.set([-tx/l,-ty/l,1/l],3*i)
   uv.set(donante,2*i)
   // Donante de piel exterior. La línea de contacto tiene una raíz más oscura.
   const src=pixel(x,linea+margen+signo*(.036+.12*(1-h)))
   for(let c=0;c<3;c++){
     const piel=(pro.rgb[3*src+c]+pro.rgb[3*(src-1)+c]+pro.rgb[3*(src+1)+c])*.14+.58*orb.material.rgb[c]
     const color=piel*(j===filas-1 ? (humano?.21:.41) :j===filas-2 ? (humano?.56:.74) :.83+.09*lado)
     col[3*i+c]=Math.min(1,(color/Math.max(1,pigmento[c]))**2.2)
   }
   cierre.set(i,[0,w*(y1-y0),d-a])
   arco.set(i,[0,0,(mitad-(a+d)/2)/(orb.arcScale||1)])
   if(j&&k){
    const a=i-columnas-1,b=i-columnas,c=i-1,d=i
    if(superior)caras.push(a,c,b,b,c,d)
    else caras.push(a,b,c,b,d,c)
   }
  }
 }
 for(const [prefijo,forma]of [['Parpadeo',cierre],['ArcoOcular',arco]]){
  const idx=io.doc.meshes[0].extras.targetNames.indexOf(prefijo+(n+1))
  verificar(idx>=0,'Falta control de parpadeo')
  const id=p.targets[idx].POSITION
  io.forma(pos.length/3,forma)
  io.doc.accessors[id]=io.doc.accessors.pop()
 }
 return {centro,primero:o,vertices:limite}
}

function actualizarRango(ref,datos,ceros=false){
 ref.min=Array(3).fill(ceros?0:Infinity)
 ref.max=Array(3).fill(ceros?0:-Infinity)
 for(const [j,d] of datos.entries()){
  ref.min[j%3]=Math.min(ref.min[j%3],d)
  ref.max[j%3]=Math.max(ref.max[j%3],d)
 }
}
export function fauna33(bytes,report,denticion=false){return pliegue(bytes,report,false,denticion)}
export function parpados33(bytes,report){return pliegue(bytes,report,true)}
function pliegue(bytes,report,humano,denticion=false){
 const entrada=Buffer.from(new Uint8Array(bytes))
 const io=abrirGLB(entrada),{doc,leer,atributo}=io
 const m=doc.meshes?.[0],p=m?.primitives?.[0],nombres=m?.extras?.targetNames
 const c=report?.cara
 verificar(report?.perfil===(humano?'bipedo':'cuadrupedo')&&p&&c?.anatomy?.eyes?.length===2&&c.orbits?.length===2&&c.orbits.every(o=>o.mode==='surface-lids')&&!m.extras.fauna33&&!m.extras.parpados33,humano?'Se requiere una toma de bípedo con dos párpados superficiales':'Se requiere una toma de cuadrúpedo con dos párpados superficiales')
 verificar(nombres?.length&&nombres.length===p.targets?.length&&nombres.every((s,i)=>s===c.canales?.[i])&&c.anatomy.mouths?.length===1&&Array.isArray(c.oral),'Canales no coincidentes')
 const a=p.attributes
 const datos={pos:leer(a.POSITION,'VEC3'),nor:leer(a.NORMAL,'VEC3'),uv:leer(a.TEXCOORD_0,'VEC2'),col:leer(a.COLOR_0,'VEC3')}
 function desplazamiento(ref,longitud){
  const vista=doc.bufferViews[ref.bufferView],base=vista?.byteOffset??0,inicio=ref.byteOffset??0
  const bin=28+entrada.readUInt32LE(12)
  verificar(vista?.buffer===0&&[base,inicio,longitud].every(i=>Number.isSafeInteger(i)&&i>=0&&i%4===0)&&
    inicio+longitud<=vista.byteLength&&bin+base+vista.byteLength<=entrada.length,'Control disperso inválido')
  return entrada.byteOffset+bin+base+inicio
 }
 const imagen=texture(entrada,doc,p)
 const limite=Math.min(...c.orbits.map(o=>o.first)),antes=leer(p.indices,'SCALAR',[5123,5125]),caras=[]
 verificar(limite>0&&c.orbits.every((o,k)=>o.first===m.extras.octoluzOrbits?.[k]?.first&&o.count===m.extras.octoluzOrbits?.[k]?.count&&o.first+o.count<=datos.pos.length/3),'Órbitas incompatibles')
 for(let j=0;j<antes.length;j+=3)if(Math.max(antes[j],antes[j+1],antes[j+2])<limite)caras.push(antes[j],antes[j+1],antes[j+2])
 const tri=Uint32Array.from(caras)
 const pliegues=c.orbits.map((o,k)=>bandas(io,p,datos,o,c.anatomy.eyes[k],report.consulta?.[k]?.destino,tri,caras,k,imagen,humano))
 atributo(Uint32Array.from(caras),'SCALAR',{target:34963,sustituir:p.indices})
 if(humano){
  actualizarRango(doc.accessors[a.POSITION],datos.pos)
  m.extras.parpados33={pliegues}
  return io.cerrar()
 }
 const sintetica=c.oral.some(x=>x.metodo==='arcadas/1')
 // La boca abierta por su surco ya está medida para este hocico: solo se contienen los ojos.
 const factores=c.oral.some(x=>x.metodo==='hocico/1')?{AtencionI:.51,AtencionD:.51,AtencionAlta:.42,AtencionBaja:.42}:{Apertura1:sintetica ? .39 :.57,Redondeo1:.15,Estirar:.13,Sonrisa:.08,Labiodental:.20,Sellado:.40,ArcoMandibula1:sintetica ? .20 :.36,Lengua1:.35,AtencionI:.51,AtencionD:.51,AtencionAlta:.42,AtencionBaja:.42}
 if(sintetica&&denticion){
  // Con la fila inferior presente, conservar recorrido y giro mandibular.
  Object.assign(factores,{Apertura1:.94,ArcoMandibula1:.88,Lengua1:.66})
 }
 let ocultos=0
 for(const parte of m.primitives){
  const tramos=(parte.extras?.octoluzOral??[]).filter(x=>x.metodo==='arcadas/1').flatMap(x=>x.arcadas)
  if(tramos.length){
   const interior=leer(parte.attributes.POSITION,'VEC3')
   const pigmento=leer(parte.attributes.COLOR_0,'VEC3')
   const labio=c.anatomy.mouths[0]
   for(let j=0;j<interior.length;j+=3){
    const t=paso((Math.abs(interior[j]-labio.center[0])/labio.width-.12)/.22)
    interior[j+2]-=labio.width*(.003+.09*t)
    pigmento[j]*=.47; pigmento[j+1]*=.55; pigmento[j+2]*=.48
   }
   actualizarRango(doc.accessors[parte.attributes.POSITION],interior)
   const indices=leer(parte.indices,'SCALAR',[5123,5125]),salida=[]
   for(let j=0;j<indices.length;j+=3){
    const t=indices.subarray(j,j+3)
    if(!denticion&&t.some(i=>tramos.some(([a,n])=>i>=a&&i<a+n))){ocultos++;continue}
    salida.push(...t)
   }
   atributo(Uint32Array.from(salida),'SCALAR',{target:34963,sustituir:parte.indices})
  }
  for(const [k,t]of parte.targets.entries()){
   const factor=factores[nombres[k]],ref=doc.accessors[t.POSITION],sp=ref.sparse
   if(factor===undefined||!sp)continue
   const off=desplazamiento(sp.values,sp.count*12)
   verificar(ref.componentType===5126&&ref.type==='VEC3'&&sp.count<=ref.count,'Control inválido')
   const delta=new Float32Array(entrada.buffer,off,sp.count*3)
   for(let j=0;j<delta.length;j++)delta[j]*=factor
   // La boca de origen tiene dos superficies. Propagar la flexión del
   // mentón hasta los vértices externos que casi no recibían influencia.
   if(nombres[k]==='Apertura1'&&!sintetica&&parte===p&&c.oral.some(x=>x.metodo==='arcadas originales')){
    const boca=c.anatomy.mouths[0],w=boca.width,[cx,cy,cz]=report.consulta?.[2]?.destino??boca.center
    const offi=desplazamiento(sp.indices,sp.count*4)
    verificar(sp.indices.componentType===5125&&offi+sp.count*4<=entrada.byteOffset+entrada.byteLength,'Índices no previstos')
    const ids=new Uint32Array(entrada.buffer,offi,sp.count)
    for(const [j,id] of ids.entries()){
      const x=Math.abs(datos.pos[id*3]-cx)/w,y=(datos.pos[id*3+1]-cy)/w,z=(datos.pos[id*3+2]-cz)/w
      const t=paso((.86-x)/.5)*paso((z+.46)/.37)*paso((.24-z)/.16)*paso((y+.73)/.4)
      const abajo=paso((.01-y)/.11)
      const apertura=.158*w*abajo*(.68+.32*paso((z+.36)/.3))
      delta[j*3+1]=(1-t)*delta[j*3+1]-t*apertura
      delta[j*3+2]=(1-t)*delta[j*3+2]-t*apertura*.19
    }
   }
   actualizarRango(ref,delta,sp.count<ref.count)
  }
 }
 actualizarRango(doc.accessors[a.POSITION],datos.pos)
 m.extras.fauna33={pliegues,factores,carasDentalesSinteticasRetiradas:ocultos}
 return io.cerrar()
}
