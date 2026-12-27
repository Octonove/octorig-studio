import * as T from 'three'

// Enlace en las coordenadas del objeto. Cada vértice interpola entre los
// dos segmentos vecinos. Es apropiado para colas, tubos y extremidades.
export function bindChain(root,{axis,count}) {
  root.updateMatrixWorld(true)
  const meshes=[]
  root.traverse(o=>{
    if(o.isSkinnedMesh || o.isBone || o.isInstancedMesh || o.morphTargetInfluences)
      throw Error('Se requiere una malla estática sin esqueleto, instancias ni morphs')
    if(o.isMesh) meshes.push(o)
  })
  const bounds=new T.Box3().setFromObject(root,true)
  const size=bounds.getSize(new T.Vector3())[axis]
  if(!meshes.length || size<.00001) throw Error('La malla no tiene longitud en ese eje')
  const bones=[]
  const start=bounds.getCenter(new T.Vector3())
  start[axis]=bounds.min[axis]
  const step=size/count
  for(let i=0;i<count;i++) {
    const b=new T.Bone()
    b.name='J'+i
    if(i===0) b.position.copy(start)
    else b.position[axis]=step
    ;(bones.at(-1)??root).add(b)
    bones.push(b)
  }
  root.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(bones)
  const tmp=new T.Vector3()
  for (const mesh of meshes) {
    const geo=mesh.geometry.clone()
    const pos=geo.getAttribute('position')
    const indices=new Uint16Array(pos.count*4), weights=new Float32Array(pos.count*4)
    for(let i=0;i<pos.count;i++) {
      const t=tmp.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)[axis]
      const f=T.MathUtils.clamp((t-start[axis])/step-.5,0,count-1)
      const j=Math.floor(f)
      indices[4*i]=j;indices[4*i+1]=Math.min(j+1,count-1)
      weights[4*i]=1-(f-j);weights[4*i+1]=f-j
    }
    geo.setAttribute('skinIndex',new T.BufferAttribute(indices,4))
    geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
    const skin=new T.SkinnedMesh(geo,mesh.material)
    skin.name=mesh.name
    skin.matrix.copy(mesh.matrix)
    skin.matrix.decompose(skin.position,skin.quaternion,skin.scale)
    skin.bind(skeleton,mesh.matrixWorld.clone())
    skin.frustumCulled=false
    const parent=mesh.parent
    parent.remove(mesh)
    parent.add(skin)
    for (const child of mesh.children.slice()) skin.add(child)
    mesh.geometry.dispose()
  }
  return bones
}

