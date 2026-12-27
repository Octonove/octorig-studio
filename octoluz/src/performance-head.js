// SPDX-License-Identifier: MIT
// La ventana solo alimenta la localización. El rig se construye en la malla completa.
import {abrirGLB,verificar} from './face-glb.js'
import {detectFace} from './face-detect.js'
import {evaluarAnatomia} from './face-adaptive.js'
import {secciones} from './cabeza-grande.js'

const limitado=(x,a,b)=>Math.max(a,Math.min(x,b))
// Buscar el cuello entre el pecho y la coronilla mediante secciones de la malla.
export function cuello(pos,tri,h){
  const niveles=secciones(pos,tri,h,62,88).sort((a,b)=>a.valor-b.valor)
  return (niveles[0]?.n??78)/100
}

export function recortar(bytes,yMin,maxX,zMin=-Infinity){
  const io=abrirGLB(bytes),{doc,leer,atributo}=io,p=doc.meshes[0].primitives[0],attr=p.attributes
  const pos=leer(attr.POSITION,'VEC3'),tri=leer(p.indices,'SCALAR',[5121,5123,5125])
  const indices=[],ids=[],mapa=new Int32Array(pos.length/3).fill(-1)
  for(let i=0;i<tri.length;i+=3){
    const t=[tri[i],tri[i+1],tri[i+2]]
    if(t.some(j=>pos[3*j+1]<yMin||Math.abs(pos[3*j])>maxX||pos[3*j+2]<zMin))continue
    for(const j of t){
      if(mapa[j]<0)mapa[j]=ids.push(j)-1
      indices.push(mapa[j])
    }
  }
  verificar(ids.length>=18,'Ventana de cabeza sin superficie')
  for(const [k,id] of Object.entries(attr)){
    const tipo=doc.accessors[id].type,d=Number(tipo.at(-1)),a=leer(id,tipo,[5126,5123,5121])
    const datos=new a.constructor(ids.length*d)
    for(let i=0;i<ids.length;i++)for(let j=0;j<d;j++)datos[i*d+j]=a[ids[i]*d+j]
    attr[k]=atributo(datos,tipo,{sustituir:id,rango:k==='POSITION',target:34962})
  }
  p.indices=atributo(new Uint32Array(indices),'SCALAR',{sustituir:p.indices,target:34963})
  delete doc.animations
  return {bytes:io.cerrar(),vertices:ids.length}
}
export function localizarCabeza(bytes,h,caja){
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0]
  const raiz=cuello(leer(p.attributes.POSITION,'VEC3'),leer(p.indices,'SCALAR',[5121,5123,5125]),h)
  const ensayos=[],candidatas=[]
  // Escalas fijadas para todos los personajes. Solo se usa evidencia en reposo.
  const planos=caja?[caja.min[1]/h,Math.max(.09,caja.min[1]/h-.098),.56,.7]:[raiz-.008,.75,.83,.66].map(v=>limitado(v,.6,.87))
  for(const [i,t] of planos.entries()){
    if(planos.slice(0,i).some(u=>Math.abs(u-t)<.023))continue
    const fila={base:t*h,semiancho:h*limitado((1-t)*.96,.141,.32)}
    ensayos.push(fila)
    try{
      if(caja)fila.semiancho=Math.max(.12*h,caja.max[0]*1.18)
      const cabeza=recortar(bytes,fila.base,fila.semiancho,caja?caja.min[2]-.048*h:-Infinity)
      const {ok,anatomy:a}=evaluarAnatomia(cabeza.bytes)
      const grupo=[...a.eyes,...a.mouths]
      const forma=a.audit?.contexto?.personaje??0
      const cerca=grupo.filter(o=>o.center[1]-fila.base<o.height*.58).length
      const fuera=grupo.some(o=>o.center[1]<h*(caja ? .15:.62)||o.width>(caja ? .52:.38)*h)
      const confianza=grupo.reduce((s,o)=>s+(o.confidence??0),0)/Math.max(1,grupo.length)
      const valor=.32*forma+.24*confianza+.26*Math.min(2,a.eyes.length)/2+
        .12*Math.min(1,a.mouths.length)+.035*Math.min(4,grupo.length-3)-.14*cerca-.29*Math.abs(t-raiz)
      Object.assign(fila,{ok:ok&&!fuera,ojos:a.eyes.length,bocas:a.mouths.length,via:a.audit?.seleccion,forma,valor,vertices:cabeza.vertices})
      if(fila.ok)candidatas.push({a,fila})
    }catch(error){fila.error=error.message.slice(0,240)}
  }
  candidatas.sort((a,b)=>b.fila.valor-a.fila.valor)
  const mejor=candidatas[0],reporte={raiz:raiz*h,ensayos,elegida:mejor?ensayos.indexOf(mejor.fila):null}
  if(!mejor){
    if(caja)return {reporte}
    // Para cabezas grandes que exceden la ventana, utilizar las cuencas
    // detectadas en torno al hueso Head del cuerpo entero.
    try{
      const {result:r}=detectFace(bytes),p=r.profile
      if(r.ok&&!r.review&&p?.regions&&p.mode!=='mask'&&p.mouth[1]>.51*h&&p.regions.eyes.every(o=>
        o.center[1]>.58*h&&o.center[1]>p.mouth[1]&&Math.abs(o.center[0])<.24*h&&!o.covered)){
        const grupo={eyes:p.regions.eyes.map(o=>({center:o.center,width:o.width,height:o.height,confidence:r.confidence,
          evidence:{semantic:'cuenca'}})),mouths:[{center:p.mouth,width:p.mouthWidth,height:p.mouthHeight||.2*p.mouthWidth,
          curve:p.curve||0,gap:0,kind:'lips',confidence:r.confidence,evidence:{semantic:'labios'}}],
          method:'bilateral',confidence:r.confidence,issues:['Confirmación por el detector bilateral del cuerpo entero'],
          audit:{seleccion:'cuerpo'}}
        reporte.completo=true
        return {reporte,anatomy:grupo}
      }
    }catch(error){reporte.error=error.message.slice(0,240)}
    return {reporte}
  }
  // La incisión comparte el espacio del esqueleto original, no los índices temporales.
  const anatomy=structuredClone(mejor.a)
  for(const o of anatomy.eyes)o.evidence??={semantic:'cuenca'}
  for(const o of anatomy.mouths){
    o.kind??='lips';o.curve??=0;o.gap??=0;o.evidence??={semantic:'labios'}
  }
  return {reporte,anatomy}
}
