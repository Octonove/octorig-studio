// Lectura de atributos empaquetados y escritura de geometría adicional sin cambiar el BIN original.
const tipos={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
const anchuras={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
export function verificar(valor,mensaje){
  if(!valor)throw Error('Rostro · '+mensaje)
}
const entero=n=>Number.isSafeInteger(n)&&n>=0
const max=192*1024*1024
export function abrirGLB(bytes){
  verificar(Buffer.isBuffer(bytes)&&bytes.length>=28&&bytes.length<=max&&bytes.toString('ascii',0,4)==='glTF'&&
    bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length,'Se requiere GLB 2.0 de hasta 192 MiB')
  const fin=20+bytes.readUInt32LE(12)
  verificar(fin<=bytes.length-8&&fin%4===0&&bytes.toString('ascii',16,20)==='JSON'&&
    bytes.readUInt32LE(fin)===bytes.length-fin-8&&bytes.readUInt32LE(fin+4)===0x004e4942,'Bloques GLB inválidos')
  const doc=JSON.parse(bytes.toString('utf8',20,fin))
  const original=bytes.subarray(fin+8)
  verificar(doc.buffers?.length===1&&doc.buffers[0].byteLength<=original.length&&
    ![...doc.buffers,...doc.images||[]].some(i=>i.uri!==undefined),'Se requieren texturas y datos internos')
  const segmentos=[original]
  let largo=original.length
  function leer(id,tipo,formatos=[5126]){
    const a=doc.accessors[id],v=doc.bufferViews[a?.bufferView],d=anchuras[tipo]
    verificar(a&&v&&v.buffer===0&&a.type===tipo&&formatos.includes(a.componentType)&&!a.sparse&&!v.extensions&&
      !a.normalized&&entero(a.count)&&a.count>0,'Se requieren atributos contiguos sin compresión')
    const Clase=tipos[a.componentType],salto=d*Clase.BYTES_PER_ELEMENT
    const base=v.byteOffset??0,pos=a.byteOffset??0
    verificar([base,pos,v.byteLength].every(entero)&&pos+salto*a.count<=v.byteLength&&base+v.byteLength<=original.length&&
      (!v.byteStride||v.byteStride===salto),'Accesor fuera de rango o entrelazado')
    return new Clase(original.buffer,original.byteOffset+base+pos,a.count*d)
  }
  function bloque(datos,target){
    const b=Buffer.from(datos.buffer,datos.byteOffset,datos.byteLength)
    const v={buffer:0,byteOffset:largo,byteLength:b.length}
    if(target)v.target=target
    segmentos.push(b)
    largo+=b.length
    if(largo%4){
      const relleno=4-largo%4
      segmentos.push(Buffer.alloc(relleno))
      largo+=relleno
    }
    verificar(largo<=max,'El resultado supera los 192 MiB')
    return doc.bufferViews.push(v)-1
  }
  function atributo(datos,type,{rango=false,target,sustituir}={}){
    // Cuando ningún clip ni piel comparte el atributo, se puede reemplazar
    // en su índice original sin renumerar las pistas preexistentes.
    const dim=anchuras[type]
    const componentType=Number(Object.keys(tipos).find(k=>datos instanceof tipos[k]))
    const a={type,count:datos.length/dim,componentType,bufferView:bloque(datos,target)}
    verificar(entero(a.count)&&a.count&&componentType&&datos.every(Number.isFinite),'Atributo generado inválido')
    if(rango){
      a.min=Array(dim).fill(Infinity)
      a.max=Array(dim).fill(-Infinity)
      for(let i=0;i<datos.length;i++){
        const d=i%dim
        a.min[d]=Math.min(a.min[d],datos[i])
        a.max[d]=Math.max(a.max[d],datos[i])
      }
    }
    if(sustituir!==undefined&&!doc.animations?.some(c=>c.samplers.some(s=>s.input===sustituir||s.output===sustituir))&&
      !doc.skins?.some(s=>s.inverseBindMatrices===sustituir)){
      doc.accessors[sustituir]=a
      return sustituir
    }
    return doc.accessors.push(a)-1
  }
  function forma(total,cambios){
    const indices=[],vectores=[],min=Array(3).fill(Infinity),max=Array(3).fill(-Infinity)
    for(const [indice,v] of cambios){
      if(!v||!v.some(n=>n!==0))continue
      verificar(indice<total&&indice>(indices.at(-1)??-1)&&v.every(Number.isFinite),'Forma fuera de rango')
      indices.push(indice)
      for(let d=0;d<3;d++){
        const n=Math.fround(v[d])
        min[d]=Math.min(min[d],n)
        max[d]=Math.max(max[d],n)
        vectores.push(n)
      }
    }
    // Solo hay ceros implícitos si quedan vértices sin índice.
    if(indices.length<total)for(let d=0;d<3;d++){
      min[d]=Math.min(0,min[d])
      max[d]=Math.max(0,max[d])
    }
    const a={type:'VEC3',componentType:5126,count:total,min,max}
    // Sin bufferView el valor base de todos los desplazamientos es cero.
    if(indices.length)a.sparse={count:indices.length,
      indices:{componentType:5125,bufferView:bloque(new Uint32Array(indices))},
      values:{bufferView:bloque(new Float32Array(vectores))}}
    return doc.accessors.push(a)-1
  }
  function cerrar({conservarVistas=false}={}){
    // Reempaqueta las vistas activas sin conservar la geometría duplicada.
    // Una extensión desconocida podría guardar referencias propias a vistas.
    if(!conservarVistas&&(doc.extensionsUsed||[]).every(k=>k.startsWith('KHR_materials_'))){
      const contenido=Buffer.concat(segmentos),vistas=doc.bufferViews
      const indice=new Map(),nuevo=[]
      segmentos.length=largo=0
      function copiar(item){
        if(item?.bufferView===undefined)return
        const id=item.bufferView,v=vistas[id]
        if(!indice.has(id)){
          const origen=v.byteOffset??0
          verificar(entero(origen)&&entero(v.byteLength)&&origen+v.byteLength<=contenido.length,'Vista no válida')
          indice.set(id,nuevo.length)
          nuevo.push({...v,byteOffset:largo})
          segmentos.push(contenido.subarray(origen,origen+v.byteLength))
          const pad=(4-v.byteLength%4)%4
          if(pad)segmentos.push(Buffer.alloc(pad))
          largo+=v.byteLength+pad
        }
        item.bufferView=indice.get(id)
      }
      for(const a of doc.accessors){copiar(a);copiar(a.sparse?.indices);copiar(a.sparse?.values)}
      for(const img of doc.images||[])copiar(img)
      doc.bufferViews=nuevo
    }
    doc.buffers[0].byteLength=largo
    const json=Buffer.from(JSON.stringify(doc))
    const n=(json.length+3)&~3
    const head=Buffer.alloc(20),bin=Buffer.alloc(8)
    head.write('glTF')
    head.writeUInt32LE(2,4)
    head.writeUInt32LE(28+n+largo,8)
    head.writeUInt32LE(n,12)
    head.write('JSON',16)
    bin.writeUInt32LE(largo)
    bin.write('BIN',4)
    verificar(28+n+largo<=max,'GLB mayor de 192 MiB')
    return Buffer.concat([head,json,Buffer.alloc(n-json.length,32),bin,...segmentos])
  }
  return {doc,leer,atributo,forma,cerrar}
}

// Se mantiene la fase del cuerpo aunque la frase dure varios ciclos.
export function copiarCuerpo(io,clip,reloj,tiempos){
  if(!clip)return {channels:[],samplers:[]}
  const {leer,atributo,doc}=io
  verificar(clip.samplers.length<=1024&&clip.channels.every(c=>['scale','translation','rotation'].includes(c.target.path)),
    'El clip corporal debe contener solo posición, giro y escala')
  const duracion=Math.max(...clip.samplers.map(c=>leer(c.input,'SCALAR').at(-1)))
  verificar(duracion>0,'Se necesita un clip con duración')
  const samplers=clip.samplers.map(s=>{
    const origen=leer(s.input,'SCALAR'),tipo=doc.accessors[s.output].type
    verificar(['VEC3','VEC4'].includes(tipo)&&['LINEAR','STEP'].includes(s.interpolation??'LINEAR'),'Interpolación incompatible en el clip corporal')
    const d=tipo==='VEC4'?4:3,datos=leer(s.output,tipo)
    verificar(datos.length===origen.length*d,'Tiempos y valores incompatibles')
    const muestras=new Float32Array(tiempos.length*d)
    for(let i=0;i<tiempos.length;i++){
      const tiempo=tiempos[i]%duracion
      let a=0,fin=origen.length
      while(fin-a>1){
        const mitad=(fin+a)>>>1
        if(origen[mitad]<=tiempo)a=mitad
        else fin=mitad
      }
      const b=Math.min(origen.length-1,a+1)
      const u=a===b||s.interpolation==='STEP'?0:Math.max(0,(tiempo-origen[a])/(origen[b]-origen[a]))
      let producto=0,norma=0
      for(let k=0;k<d;k++)producto+=datos[a*d+k]*datos[b*d+k]
      const signo=d===4&&producto<0?-1:1
      for(let k=0;k<d;k++){
        const n=(1-u)*datos[a*d+k]+signo*u*datos[b*d+k]
        norma+=n*n
        muestras[i*d+k]=n
      }
      if(d===4)for(let k=0;k<4;k++)muestras[i*d+k]/=Math.sqrt(norma)
    }
    return {input:reloj,output:atributo(muestras,tipo),interpolation:s.interpolation??'LINEAR'}
  })
  return {samplers,channels:structuredClone(clip.channels)}
}
