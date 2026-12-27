// SPDX-License-Identifier: MIT
// Unifica las piezas de un solo personaje antes de calcular sus ejes y pesos.
import {BufferAttribute,BufferGeometry,Matrix3,Matrix4,Quaternion,Vector3} from 'three'
import {unirMateriales} from './atlas.js'

const check=(condition,message)=>{if(!condition)throw Error(message)}
const integer=n=>Number.isSafeInteger(n)&&n>=0
const sizes={5121:1,5123:2,5125:4,5126:4}
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const align=n=>Math.ceil(n/4)*4
function transform(node){
  const valid=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
  const {matrix,translation=[0,0,0],rotation=[0,0,0,1],scale=[1,1,1]}=node
  check(matrix!==undefined?valid(matrix,16)&&matrix[3]===0&&matrix[7]===0&&matrix[11]===0&&matrix[15]===1:
    valid(translation,3)&&valid(rotation,4)&&valid(scale,3)&&Math.hypot(...rotation)>0,'Transformación de nodo no válida')
  return matrix?new Matrix4().fromArray(matrix):new Matrix4().compose(
    new Vector3().fromArray(translation),new Quaternion().fromArray(rotation).normalize(),new Vector3().fromArray(scale))
}
function textureUsage(material){
  let used=false
  function walk(value){
    for(const [k,v] of Object.entries(value)){
      if(k==='extras'||!v||typeof v!=='object')continue
      if(/Texture$/.test(k)){
        used=true
        check((v.extensions?.KHR_texture_transform?.texCoord??v.texCoord??0)===0,
          'El material necesita otro canal UV. Unifica las texturas en TEXCOORD_0')
      }
      walk(v)
    }
  }
  if(material)walk(material)
  return used
}

export function prepareInput(gltf,raw){
  const escena=gltf.scenes?.[gltf.scene??0]
  check(escena?.nodes?.length&&gltf.nodes?.length<=4096&&gltf.meshes?.length,'Se requiere una escena con un personaje')
  const capacity=gltf.buffers[0].byteLength
  check(integer(capacity)&&capacity<=raw.length&&raw.length-capacity<=3,'Longitud de datos GLB no válida')
  function viewAt(i){
    const v=gltf.bufferViews?.[i]
    check(integer(i)&&v?.buffer===0&&integer(v.byteOffset??0)&&integer(v.byteLength)&&v.byteLength>0&&
      (v.byteOffset??0)+v.byteLength<=capacity&&!v.extensions,'Datos comprimidos o vista fuera de límites')
    return v
  }
  function read(index,types,formats,normalized=false){
    const a=gltf.accessors?.[index]
    check(integer(index)&&a&&types.includes(a.type)&&formats.includes(a.componentType)&&!a.sparse&&
      integer(a.count)&&a.count>0&&a.count<=6000000&&(a.normalized??false)===(normalized&&a.componentType!==5126),
      'Accesor inválido de tipo '+types.join('/'))
    const v=viewAt(a.bufferView),size=sizes[a.componentType],width=widths[a.type]
    const cell=size*width,stride=v.byteStride??cell,offset=a.byteOffset??0,start=(v.byteOffset??0)+offset
    check(integer(offset)&&integer(stride)&&stride>=cell&&stride%size===0&&start%size===0&&
      offset+stride*(a.count-1)+cell<=v.byteLength,'Accesor fuera de límites')
    return {start,stride,count:a.count,a,size,width,cell}
  }
  const parts=[],meshes=new Set(),mats=new Set(),omitted=new Set()
  const nodes=new Map(),stack=escena.nodes.map(id=>({id,parent:new Matrix4()})).reverse()
  while(stack.length){
    const {id,parent}=stack.pop(),node=gltf.nodes[id]
    check(integer(id)&&node&&!nodes.has(id),'Jerarquía no válida o repetida')
    const matrix=parent.clone().multiply(transform(node))
    nodes.set(id,matrix)
    const children=node.children??[]
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],parent:matrix})
  }
  // El esqueleto del archivo solo fija la pose que muestra cualquier visor. El cuerpo recibe después su propio rig.
  const pieles=(gltf.skins??[]).map(piel=>{
    const a=piel.inverseBindMatrices===undefined?null:read(piel.inverseBindMatrices,['MAT4'],[5126])
    check(piel.joints?.length&&piel.joints.every(id=>nodes.has(id))&&(!a||a.count>=piel.joints.length),'Esqueleto incompleto')
    return piel.joints.map((id,i)=>a?nodes.get(id).clone().multiply(
      new Matrix4().fromArray(Array.from({length:16},(_,k)=>raw.readFloatLE(a.start+i*a.stride+k*4)))):nodes.get(id))
  })
  let vertices=0,indices=0,hasColor=false
  for(const [id,matrix] of nodes){
    const node=gltf.nodes[id]
    if(node.mesh===undefined)continue
    const mesh=gltf.meshes[node.mesh],huesos=pieles[node.skin]
    check(integer(node.mesh)&&mesh?.primitives?.length&&(node.skin===undefined||huesos),'Malla o esqueleto no válidos')
    check(huesos||matrix.determinant()>0,'Transformación singular o reflejada')
    meshes.add(node.mesh)
    for(const primitive of mesh.primitives){
      const attrs=primitive.attributes
      check((primitive.mode??4)===4&&!primitive.extensions&&attrs,
        'El modelo está comprimido (Draco o similar) o no usa triángulos. Expórtalo como GLB sin compresión')
      if(primitive.targets)omitted.add('targets')
      const pos=read(attrs.POSITION,['VEC3'],[5126])
      const nor=attrs.NORMAL===undefined?null:read(attrs.NORMAL,['VEC3'],[5126])
      const uv=attrs.TEXCOORD_0===undefined?null:read(attrs.TEXCOORD_0,['VEC2'],[5126,5123,5121],true)
      const color=attrs.COLOR_0===undefined?null:read(attrs.COLOR_0,['VEC3','VEC4'],[5126,5123,5121],true)
      const tri=primitive.indices===undefined?null:read(primitive.indices,['SCALAR'],[5121,5123,5125])
      const n=tri?.count??pos.count
      vertices+=pos.count
      indices+=n
      check(n%3===0&&vertices<=1000000&&indices<=6000000&&[nor,uv,color].every(a=>!a||a.count===pos.count),
        'Cantidad de atributos o índices incompatible con el cuerpo')
      mats.add(primitive.material)
      hasColor||=!!color
      // Lo que el cuerpo no usa (tangentes, segundas UV o capas de color) se deja fuera al reempaquetar.
      for(const k of Object.keys(attrs))if(!['POSITION','NORMAL','TEXCOORD_0','COLOR_0'].includes(k))omitted.add(k)
      const influencias=[]
      for(let k=0;huesos&&attrs['JOINTS_'+k]!==undefined;k++){
        const j=read(attrs['JOINTS_'+k],['VEC4'],[5121,5123]),w=read(attrs['WEIGHTS_'+k],['VEC4'],[5126,5123,5121],true)
        check(j.count===pos.count&&w.count===pos.count,'Pesos del esqueleto incompletos')
        influencias.push({j,w})
      }
      parts.push({pos,nor,uv,color,tri,matrix,huesos:influencias.length?huesos:null,influencias,material:primitive.material})
    }
  }
  check(vertices>=1000,'El personaje necesita al menos 1000 vértices')
  for(const id of mats){
    check(id===undefined||integer(id)&&gltf.materials?.[id],'Referencia de material no válida')
    check(!textureUsage(gltf.materials?.[id])||parts.every(p=>p.uv||p.material!==id),
      'El material utiliza texturas y falta TEXCOORD_0 en alguna pieza')
  }
  let [material]=mats
  const images=(gltf.images??[]).map(i=>viewAt(i.bufferView))
  const conversion={meshes:meshes.size,primitives:parts.length,nodes:nodes.size,materials:mats.size,skins:pieles.length,generatedNormals:parts.filter(p=>!p.nor).length,
    generatedUV:parts.filter(p=>!p.uv).length,generatedIndices:parts.filter(p=>!p.tri).length,omitTangent:omitted.has('TANGENT'),omitted:[...omitted],repacked:false}
  const [{pos,nor,uv,color,tri}]=parts
  function isolated(accessor,others){
    const from=accessor.start,to=from+accessor.count*accessor.cell
    const disjoint=(start,size)=>start+size<=from||start>=to
    return others.every(a=>!a||disjoint(a.start,a.count*a.cell))&&
      images.every(image=>disjoint(image.byteOffset??0,image.byteLength))
  }
  // Caso ya compatible. Deja índices, vistas, UV e imágenes en sus offsets de origen.
  if(gltf.nodes.length===1&&gltf.meshes.length===1&&gltf.scenes.length===1&&!pieles.length&&!gltf.animations?.length&&
    parts.length===1&&nor&&uv&&tri&&!omitted.size&&
    [pos,nor,uv,color].every(a=>!a||a.size===4&&a.cell===a.stride)&&tri.stride===tri.cell&&
    isolated(pos,[nor,tri,uv,color])&&isolated(nor,[tri,uv,color])){
    for(let i=0;i<tri.count;i++)check(raw.readUIntLE(tri.start+i*tri.stride,tri.size)<pos.count,'Índice fuera de la malla')
    for(const a of color?[uv,color]:[uv]){
      for(let k=a.start;k<a.start+a.count*a.cell;k+=4)check(Number.isFinite(raw.readFloatLE(k)),'Atributo UV o de color no finito')
    }
    const attrs=gltf.meshes[0].primitives[0].attributes
    return {gltf,raw,pos,nor,tri,attrs,conversion,matrix:parts[0].matrix,planar:[]}
  }
  conversion.repacked=true
  const p=new Float32Array(vertices*3),normal=new Float32Array(vertices*3),tex=new Float32Array(vertices*2)
  const rgba=hasColor?new Float32Array(vertices*4).fill(1):null,faces=new Uint32Array(indices)
  const planar=[],v=new Vector3()
  function vector(a,i){
    const offset=a.start+i*a.stride
    return v.set(raw.readFloatLE(offset),raw.readFloatLE(offset+4),raw.readFloatLE(offset+8))
  }
  const valor=(a,i,j)=>{
    const offset=a.start+i*a.stride+j*a.size
    return a.size===4?raw.readFloatLE(offset):raw.readUIntLE(offset,a.size)/(a.size===1?255:65535)
  }
  function copy(a,i,dest,at){
    for(let j=0;j<a.width;j++){
      const x=valor(a,i,j)
      check(Number.isFinite(x),'Atributo UV o de color no finito')
      dest[at+j]=x
    }
  }
  const mezcla=new Matrix4()
  function posar({huesos,influencias},i){
    let total=0
    mezcla.elements.fill(0)
    for(const {j,w} of influencias)for(let k=0;k<4;k++){
      const peso=valor(w,i,k),hueso=raw.readUIntLE(j.start+i*j.stride+k*j.size,j.size)
      if(!(peso>0))continue
      check(huesos[hueso],'Hueso fuera del esqueleto')
      total+=peso
      for(let e=0;e<16;e++)mezcla.elements[e]+=huesos[hueso].elements[e]*peso
    }
    return total?mezcla.multiplyScalar(1/total):mezcla.copy(huesos[0])
  }
  let base=0,first=0
  for(const part of parts){
    const {pos,nor,uv,color,tri}=part,n=tri?.count??pos.count,normalMatrix=new Matrix3().getNormalMatrix(part.matrix)
    let {matrix}=part
    if(!uv&&mats.size===1)planar.push([base,base+pos.count])
    for(let i=0;i<pos.count;i++){
      if(part.huesos)normalMatrix.getNormalMatrix(matrix=posar(part,i))
      vector(pos,i).applyMatrix4(matrix).toArray(p,(base+i)*3)
      if(nor)vector(nor,i).applyNormalMatrix(normalMatrix).toArray(normal,(base+i)*3)
      if(uv)copy(uv,i,tex,(base+i)*2)
      if(color)copy(color,i,rgba,(base+i)*4)
    }
    for(let i=0;i<n;i++){
      const index=tri?raw.readUIntLE(tri.start+i*tri.stride,tri.size):i
      check(index<pos.count,'Índice fuera de la malla')
      faces[first+i]=base+index
    }
    base+=pos.count
    first+=n
  }
  let atlas
  if(mats.size>1){
    const lista=[...mats].map(id=>({id,material:gltf.materials?.[id]??{},uv:null}))
    let i=0
    for(const p of parts){
      const m=lista.find(m=>m.id===p.material)
      p.desde=i;p.hasta=i+=p.pos.count
      if(!p.uv||!textureUsage(m.material))continue
      m.uv??={min:[Infinity,Infinity],max:[-Infinity,-Infinity]}
      for(let k=p.desde*2;k<p.hasta*2;k++){m.uv.min[k%2]=Math.min(m.uv.min[k%2],tex[k]);m.uv.max[k%2]=Math.max(m.uv.max[k%2],tex[k])}
    }
    atlas=unirMateriales(gltf,raw,lista)
    for(const p of parts)atlas.situar(lista.findIndex(m=>m.id===p.material),tex,p.desde,p.hasta)
    material=0
  }
  if(conversion.generatedNormals){
    const geo=new BufferGeometry()
    geo.setAttribute('position',new BufferAttribute(p,3))
    geo.setIndex(new BufferAttribute(faces,1))
    geo.computeVertexNormals()
    const generated=geo.getAttribute('normal').array
    let at=0
    for(const part of parts){
      const end=at+3*part.pos.count
      if(!part.nor){
        normal.set(generated.subarray(at,end),at)
        // Un vértice aislado de una costura puede carecer de triángulos incidentes.
        for(let i=at;i<end;i+=3)if(normal[i]===0&&normal[i+1]===0&&normal[i+2]===0)normal[i+1]=1
      }
      at=end
    }
    geo.dispose()
  }
  const blocks=[],views=[],accessors=[]
  let length=0
  function append(data,target){
    const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
    const view={buffer:0,byteOffset:length,byteLength:bytes.length}
    if(target)view.target=target
    blocks.push(bytes)
    length+=bytes.length
    if(length%4){blocks.push(Buffer.alloc(align(length)-length));length=align(length)}
    check(length<128*1024*1024,'La geometría y las texturas exceden 128 MiB')
    return views.push(view)-1
  }
  function attr(data,type){
    const face=type==='SCALAR'
    const bufferView=append(data,face?34963:34962)
    return accessors.push({bufferView,type,count:data.length/widths[type],componentType:face?5125:5126})-1
  }
  const attrs={POSITION:attr(p,'VEC3'),NORMAL:attr(normal,'VEC3'),TEXCOORD_0:attr(tex,'VEC2')}
  if(hasColor)attrs.COLOR_0=attr(rgba,'VEC4')
  const primitive={attributes:attrs,indices:attr(faces,'SCALAR'),material}
  if(atlas){
    gltf.images=atlas.imagenes.map(i=>({mimeType:i.mime,bufferView:append(i.datos)}))
    gltf.textures=atlas.imagenes.map((_,source)=>({source}))
    gltf.materials=[atlas.material]
    delete gltf.samplers
  }else for(const [i,image] of images.entries()){
    const k=image.byteOffset??0
    gltf.images[i].bufferView=append(raw.subarray(k,k+image.byteLength))
  }
  gltf.buffers[0].byteLength=length
  gltf.nodes=[{name:gltf.nodes.find(n=>n.mesh!==undefined).name,mesh:0}]
  gltf.scene=0
  gltf.scenes=[{nodes:[0]}]
  gltf.meshes=[{name:gltf.meshes[0].name,primitives:[primitive]}]
  for(const k of ['skins','animations','cameras'])delete gltf[k]
  // Quedan declaradas solo las extensiones que sigue usando el material.
  const usadas=JSON.stringify(gltf.materials??[])+JSON.stringify(gltf.textures??[])
  for(const k of ['extensionsUsed','extensionsRequired']){
    gltf[k]=(gltf[k]??[]).filter(e=>usadas.includes('"'+e+'"'))
    if(!gltf[k].length)delete gltf[k]
  }
  delete gltf.extensions
  gltf.bufferViews=views
  gltf.accessors=accessors
  const packed=i=>({a:accessors[i],count:accessors[i].count,stride:widths[accessors[i].type]*4,
    start:views[accessors[i].bufferView].byteOffset})
  return {gltf,raw:Buffer.concat(blocks),pos:packed(attrs.POSITION),nor:packed(attrs.NORMAL),uv:packed(attrs.TEXCOORD_0),
    tri:packed(primitive.indices),attrs,conversion,matrix:new Matrix4(),planar}
}
