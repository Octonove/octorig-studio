// SPDX-License-Identifier: MIT
// Une los materiales de un personaje en uno. Cada material ocupa una celda y sus UV se llevan a ella.
import {spawnSync} from 'node:child_process'
import {decodificar} from './face-view.js'

const LADO=4096,MARGEN=.002
const check=(condition,message)=>{if(!condition)throw Error(message)}
const lineal=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4
const srgb=x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055
const color=f=>x=>srgb(lineal(x)*f)
const igual=x=>x,uno=()=>1
const pbr=m=>m.pbrMetallicRoughness??{}
// Textura, corrección de cada canal, texel de los materiales que no la traen y cuándo hace falta el mapa.
const mapas={
  base:{textura:m=>pbr(m).baseColorTexture,vacio:[255,255,255,255],
    canales:m=>{
      const [r,g,b,a]=pbr(m).baseColorFactor??[1,1,1,1]
      const alfa=m.alphaMode==='MASK'?x=>+(x*a>=(m.alphaCutoff??.5)):m.alphaMode==='BLEND'?x=>x*a:uno
      return [color(r),color(g),color(b),alfa]
    },falta:()=>true},
  superficie:{textura:m=>pbr(m).metallicRoughnessTexture,vacio:[255,255,255,255],
    canales:m=>[igual,x=>x*(pbr(m).roughnessFactor??1),x=>x*(pbr(m).metallicFactor??1),uno],
    falta:ms=>new Set(ms.map(m=>[pbr(m).roughnessFactor??1,pbr(m).metallicFactor??1].join())).size>1},
  normal:{textura:m=>m.normalTexture,vacio:[128,128,255,255],
    canales:m=>{const xy=x=>.5+(x-.5)*(m.normalTexture?.scale??1);return [xy,xy,igual,uno]},falta:()=>false},
  emision:{textura:m=>m.emissiveTexture,vacio:[255,255,255,255],
    canales:m=>[...(m.emissiveFactor??[0,0,0]).map(color),uno],falta:ms=>ms.some(m=>m.emissiveFactor?.some(x=>x>0))}
}
function medidas(datos,mime){
  const ppm=decodificar(datos,mime,'scale=iw:ih',['-pix_fmt','rgb24','-f','image2pipe','-c:v','ppm'])
  const d=/^P6\s+(\d+) (\d+)\s/.exec(ppm?.toString('ascii',0,48)??'')
  check(d,'No se pudo leer una textura del personaje. Usa PNG, JPEG o WebP')
  return Math.max(Number(d[1]),Number(d[2]))
}
// materiales: [{material, uv:{min:[u,v],max:[u,v]}|null}] en el orden de las celdas.
export function unirMateriales(gltf,raw,materiales){
  const lista=materiales.map(m=>m.material),rejilla=Math.ceil(Math.sqrt(lista.length))
  function origen(ref){
    if(!ref)return null
    check((ref.texCoord??0)===0&&!ref.extensions?.KHR_texture_transform,
      'Una textura usa otro canal UV o está desplazada. Aplica ese cambio al modelo antes de exportarlo')
    const t=gltf.textures?.[ref.index],img=gltf.images?.[t?.source??t?.extensions?.EXT_texture_webp?.source]
    const v=gltf.bufferViews?.[img?.bufferView]
    check(v,'Falta una textura del personaje')
    const datos=raw.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength)
    return {datos,mime:img.mimeType}
  }
  // Una tela que se repite ocupa la celda con sus repeticiones.
  const celdas=materiales.map(({uv},i)=>{
    const desde=[0,1].map(d=>Math.floor((uv?.min[d]??0)+1e-4))
    const veces=[0,1].map(d=>Math.max(1,Math.ceil((uv?.max[d]??1)-1e-4)-desde[d]))
    check(Math.max(...veces)<=16,'Una textura se repite más de 16 veces sobre el personaje. Reduce esa repetición antes de exportarlo')
    return {desde,veces,x:i%rejilla,y:Math.floor(i/rejilla)}
  })
  const usaAlfa=lista.some(m=>['MASK','BLEND'].includes(m.alphaMode)),imagenes=[],nuevo={}
  let transparente=false
  for(const [nombre,mapa] of Object.entries(mapas)){
    const fuentes=lista.map(m=>origen(mapa.textura(m)))
    if(!fuentes.some(Boolean)&&!mapa.falta(lista))continue
    const celda=Math.min(Math.floor(LADO/rejilla),Math.max(8,...fuentes.filter(Boolean).map(f=>medidas(f.datos,f.mime))))
    const lado=celda*rejilla,pixeles=Buffer.alloc(lado*lado*4,255)
    for(const [i,m] of lista.entries()){
      const {x:cx,y:cy,veces}=celdas[i],f=fuentes[i],w=Math.max(1,Math.round(celda/veces[0])),h=Math.max(1,Math.round(celda/veces[1]))
      const src=f&&decodificar(f.datos,f.mime,`scale=${w}:${h}:flags=area`,['-pix_fmt','rgba','-f','rawvideo'])
      check(!f||src?.length===w*h*4,'No se pudo leer una textura del personaje')
      const tablas=mapa.canales(m).map(c=>Uint8Array.from({length:256},(_,k)=>Math.round(255*Math.min(1,Math.max(0,c(k/255))))))
      const plano=mapa.vacio.map((k,c)=>tablas[c][k])
      const col=Array.from({length:celda},(_,x)=>Math.floor(x*veces[0]*w/celda)%w),fila=Array.from({length:celda},(_,y)=>Math.floor(y*veces[1]*h/celda)%h)
      for(let y=0;y<celda;y++)for(let x=0;x<celda;x++){
        const a=((cy*celda+y)*lado+cx*celda+x)*4,b=(fila[y]*w+col[x])*4
        for(let c=0;c<4;c++)pixeles[a+c]=f?tablas[c][src[b+c]]:plano[c]
        if(pixeles[a+3]<128)transparente=true
      }
    }
    const alfa=nombre==='base'&&usaAlfa&&transparente
    const r=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-f','rawvideo','-pix_fmt','rgba','-s',lado+'x'+lado,'-i','pipe:0',
      ...(alfa?['-c:v','png']:['-pix_fmt','yuvj444p','-c:v','mjpeg','-q:v','2']),'-f','image2pipe','pipe:1'],
      {input:pixeles,windowsHide:true,timeout:120000,maxBuffer:96*1024*1024})
    check(r.status===0&&r.stdout.length,'No se pudo crear la textura única. Comprueba que FFmpeg está instalado')
    nuevo[nombre]={index:imagenes.push({datos:r.stdout,mime:alfa?'image/png':'image/jpeg'})-1}
  }
  const material={name:'personaje',doubleSided:lista.some(m=>m.doubleSided),pbrMetallicRoughness:{baseColorTexture:nuevo.base,
    roughnessFactor:nuevo.superficie?1:pbr(lista[0]).roughnessFactor??1,metallicFactor:nuevo.superficie?1:pbr(lista[0]).metallicFactor??1}}
  if(nuevo.superficie)material.pbrMetallicRoughness.metallicRoughnessTexture=nuevo.superficie
  if(nuevo.normal)material.normalTexture=nuevo.normal
  if(nuevo.emision)Object.assign(material,{emissiveTexture:nuevo.emision,emissiveFactor:[1,1,1]})
  if(transparente)Object.assign(material,{alphaMode:'MASK',alphaCutoff:.5})
  // Lleva las UV de una pieza a la celda de su material.
  function situar(i,uv,desde,hasta){
    const {desde:o,veces,x,y}=celdas[i],plano=!materiales[i].uv
    for(let k=desde;k<hasta;k++)for(const [d,celda] of [x,y].entries()){
      const t=plano?.5:(uv[k*2+d]-o[d])/veces[d]
      uv[k*2+d]=(celda+MARGEN+(1-2*MARGEN)*Math.min(1,Math.max(0,t)))/rejilla
    }
  }
  return {material,imagenes,situar}
}
