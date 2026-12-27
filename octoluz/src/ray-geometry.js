// SPDX-License-Identifier: MIT
// Geometría acelerada de OctoLuz. BVH en preorden con saltos explícitos.
// Los índices permanecen estables durante una toma. Las cajas se recalculan
// desde las hojas tras deformar la superficie de cada fotograma.
import * as T from 'three'
export const stride=2048
function floats(size){return new Float32Array(Math.max(1,Math.ceil(size/(4*stride)))*4*stride)}
function tex(a){
  const t=new T.DataTexture(a,stride,a.length/4/stride,T.RGBAFormat,T.FloatType)
  t.needsUpdate=true
  return t
}
export function hierarchy(pos,faces,count){
  const centers=new Float32Array(count*3)
  const order=new Uint32Array(count)
  for(let i=0;i<count;i++){
    order[i]=i
    const a=faces[4*i]*4,b=faces[4*i+1]*4,c=faces[4*i+2]*4
    for(let d=0;d<3;d++)centers[3*i+d]=(pos[a+d]+pos[b+d]+pos[c+d])/3
  }
  const limits=new Float32Array(count*16)
  let used=0
  function branch(start,end,depth){
    const i=used++,k=i*8
    if(end-start<=5){
      limits[k+3]=start+1
      limits[k+7]=end
      return
    }
    let X=Infinity,Y=X,Z=X,x=-X,y=x,z=x
    for(let j=start;j<end;j++){
      const n=order[j]*3
      X=Math.min(X,centers[n]);Y=Math.min(Y,centers[n+1]);Z=Math.min(Z,centers[n+2])
      x=Math.max(x,centers[n]);y=Math.max(y,centers[n+1]);z=Math.max(z,centers[n+2])
    }
    const axis=x-X>=y-Y&&x-X>=z-Z?0:y-Y>=z-Z?1:2
    const pivot=axis===0?(x+X)/2:axis===1?(y+Y)/2:(z+Z)/2
    let mid=start
    for(let j=start;j<end;j++){
      const t=order[j]
      if(centers[t*3+axis]<pivot){order[j]=order[mid];order[mid++]=t}
    }
    if(mid===start||mid===end||depth>32)mid=(start+end)>>>1
    branch(start,mid,depth+1)
    limits[k+3]=-used
    branch(mid,end,depth+1)
    limits[k+7]=used
  }
  if(!count)throw Error('Se necesita geometría para trazar el plano')
  branch(0,count,0)
  const tree=floats(used*8);tree.set(limits.subarray(0,used*8))
  const triangles=floats(4*count)
  for(let i=0;i<count;i++)for(let d=0;d<4;d++)triangles[i*4+d]=faces[order[i]*4+d]
  function refit(){
    for(let i=used-1;i>=0;i--){
      const k=i*8,link=tree[k+3]
      if(link<0){
        const a=k+8,b=-link*8
        for(let d=0;d<3;d++){
          tree[k+d]=Math.min(tree[a+d],tree[b+d])
          tree[k+4+d]=Math.max(tree[a+4+d],tree[b+4+d])
        }
      }else{
        let X=Infinity,Y=X,Z=X,x=-X,y=x,z=x
        const end=tree[k+7]*4
        for(let j=4*(link-1);j<end;j+=4){
          for(let d=0;d<3;d++){
            const p=triangles[j+d]*4
            X=Math.min(X,pos[p]);Y=Math.min(Y,pos[p+1]);Z=Math.min(Z,pos[p+2])
            x=Math.max(x,pos[p]);y=Math.max(y,pos[p+1]);z=Math.max(z,pos[p+2])
          }
        }
        tree[k]=X-.00002;tree[k+1]=Y-.00002;tree[k+2]=Z-.00002
        tree[k+4]=x+.00002;tree[k+5]=y+.00002;tree[k+6]=z+.00002
      }
    }
  }
  refit()
  if(!tree.subarray(0,8).every(Number.isFinite))throw Error('Vértices no finitos en el BVH')
  return {tree,triangles,used,refit}
}
function atlas(materials,key,limite=4096){
  const maps=[...new Set(materials.map(m=>m[key]).filter(Boolean))]
  const side=Math.ceil(Math.sqrt(maps.length))||1
  const pixels=maps.length?Math.min(Math.floor(limite/side),Math.max(...maps.map(t=>Math.max(t.image.width,t.image.height)))):1
  const c=document.createElement('canvas')
  c.width=c.height=side*pixels
  const ctx=c.getContext('2d')
  for(const [i,t] of maps.entries()){
    if(!t.image?.width)throw Error('Mapa sin imagen de textura')
    ctx.save()
    ctx.translate(i%side*pixels,Math.floor(i/side)*pixels)
    if(t.flipY){ctx.translate(0,pixels);ctx.scale(1,-1)}
    ctx.drawImage(t.image,0,0,pixels,pixels);ctx.restore()
  }
  const texture=new T.CanvasTexture(c)
  texture.flipY=false;texture.generateMipmaps=false
  texture.minFilter=T.LinearFilter
  return {texture,code:m=>{
    const i=maps.indexOf(m[key])
    return i<0?0:side*1024+i
  }}
}
export function pack(scene,limite=4096){
  const parts=[],materials=[],objects=[]
  let nv=0,nf=0
  scene.traverseVisible(o=>{
    if(!o.isMesh||o.material?.isShaderMaterial||o.name==='Contacto')return
    const g=o.geometry
    if(!g?.attributes.position)return
    const size=g.attributes.position.count,faces=(g.index?.count||size)/3
    if(!Number.isInteger(faces))throw Error('La malla de cine requiere triángulos')
    const m=Array.isArray(o.material)?o.material:[o.material]
    for(const item of m)if(!materials.includes(item))materials.push(item)
    const instances=o.isInstancedMesh?o.count:1
    for(let i=0;i<instances;i++){
      parts.push({o,g,m,size,faces,start:nv,first:nf,i})
      nv+=size;nf+=faces
    }
    objects.push(o)
  })
  if(!nv||nv>3000000||nf>2600000||materials.length>1024)throw Error('Escena vacía o fuera del límite de cine (3 M de vértices, 2,6 M de triángulos, 1024 materiales)')
  const pos=floats(nv*4),nor=floats(nv*4),indices=new Float32Array(nf*4)
  let zonales=0
  const colors=floats(nv*4);colors.fill(1)
  for(let k=3;k<colors.length;k+=4)colors[k]=0
  const color=atlas(materials,'map',limite),surface=atlas(materials,'roughnessMap'),detail=atlas(materials,'normalMap')
  const mat=floats(materials.length*16)
  for(const [i,m] of materials.entries()){
    const k=i*16,col=m.color||new T.Color(1,1,1),em=m.emissive||new T.Color(0,0,0)
    const power=m.emissiveIntensity||0
    mat.set([col.r,col.g,col.b,m.roughness??.6,em.r*power,em.g*power,em.b*power,m.metalness??0,
      color.code(m),surface.code(m),detail.code(m),m.isMeshBasicMaterial?1:0,
      m.normalScale?.x??1,m.normalScale?.y??1,0,0],k)
  }
  for(const {g,m,size,faces,start,first,o} of parts){
    // Identificador interpolado. -1 pelaje, +1 piel, +3 esmalte ocular.
    const superficie=o.userData?.octoluzPiel??o.parent?.userData?.octoluzPiel
    if(superficie&&m[0].map&&Array.isArray(superficie.ojos)){
      const p=g.attributes.position,h=superficie.h
      // Un pliegue que cubre la córnea sigue siendo piel aunque esté dentro del radio del iris.
      const pliegues=(o.userData.parpados33??o.userData.fauna33??o.parent?.userData?.parpados33??o.parent?.userData?.fauna33)?.pliegues
      for(let v=0;v<size;v++){
        const x=p.getX(v),y=p.getY(v),z=p.getZ(v)
        let tipo=superficie.animal?-1:0
        for(const [a,b,c,w,t] of superficie.ojos){
          const d=Math.hypot((x-a)/w,(y-b)/t,(z-c)/w)
          if(d<.48){tipo=3;break}
          if(!superficie.animal&&Math.hypot(x/h,(y-b)/h,(z-c)/h)<.076)tipo=z<c-h*.039?-1:1
          if(!superficie.animal&&y>b+h*.03)tipo=-1
        }
        if(Array.isArray(pliegues)&&pliegues.some(q=>v>=q.primero&&v<q.primero+q.vertices))tipo=superficie.animal?-1:1
        colors[(v+start)*4+3]=tipo
        if(tipo!==0)zonales++
      }
    }
    const attr=g.attributes.color
    if(attr&&m.some(x=>x.vertexColors))for(let v=0;v<size;v++){
      const k=(v+start)*4
      colors[k]=attr.getX(v);colors[k+1]=attr.getY(v);colors[k+2]=attr.getZ(v)
    }
    const uv=g.attributes.uv
    if(uv)for(let v=0;v<size;v++){
      pos[(v+start)*4+3]=uv.getX(v)
      nor[(v+start)*4+3]=uv.getY(v)
    }
    const material=materials.indexOf(m[0])
    for(let j=0;j<faces;j++){
      const k=(j+first)*4
      for(let d=0;d<3;d++)indices[k+d]=start+(g.index?g.index.getX(j*3+d):j*3+d)
      indices[k+3]=material
    }
    if(m.length>1)for(const group of g.groups){
      for(let i=group.start/3;i<(group.start+group.count)/3;i++)indices[(i+first)*4+3]=materials.indexOf(m[group.materialIndex])
    }
  }
  const p=new T.Vector3(),normal=new T.Matrix3(),world=new T.Matrix4(),local=new T.Matrix4()
  function update(){
    scene.updateMatrixWorld(true)
    for(const {o,g,size,faces,start,first,i} of parts){
      if(o.isInstancedMesh){o.getMatrixAt(i,local);world.multiplyMatrices(o.matrixWorld,local)}
      else world.copy(o.matrixWorld)
      const dynamic=o.isSkinnedMesh||o.morphTargetInfluences?.length||!g.attributes.normal
      if(!dynamic)normal.getNormalMatrix(world)
      for(let v=0;v<size;v++){
        const k=(v+start)*4
        if(dynamic)o.getVertexPosition(v,p)
        else p.fromBufferAttribute(g.attributes.position,v)
        p.applyMatrix4(world).toArray(pos,k)
        if(dynamic)nor[k]=nor[k+1]=nor[k+2]=0
        else p.fromBufferAttribute(g.attributes.normal,v).applyNormalMatrix(normal).toArray(nor,k)
      }
      if(dynamic){
        for(let j=first*4;j<(first+faces)*4;j+=4){
          const a=indices[j]*4,b=indices[j+1]*4,c=indices[j+2]*4
          const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2]
          const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2]
          const dx=y*w-z*v,dy=z*u-x*w,dz=x*v-y*u
          for(let d=0;d<3;d++){
            const k=indices[j+d]*4
            nor[k]+=dx;nor[k+1]+=dy;nor[k+2]+=dz
          }
        }
        for(let v=start*4;v<(start+size)*4;v+=4){
          const l=1/Math.max(1e-14,Math.sqrt(nor[v]**2+nor[v+1]**2+nor[v+2]**2))
          nor[v]*=l;nor[v+1]*=l;nor[v+2]*=l
        }
      }
    }
  }
  update()
  const bvh=hierarchy(pos,indices,nf)
  const maps={vertexMap:tex(pos),normalMap:tex(nor),triangleMap:tex(bvh.triangles),boxMap:tex(bvh.tree),dataMap:tex(mat),vertexColor:tex(colors),
    albedoMap:color.texture,pbrMap:surface.texture,bumpMap:detail.texture}
  return {maps,stats:{zonales,vertices:nv,triangles:nf,nodes:bvh.used,materials:materials.length,meshes:objects.length},
    update(){update();bvh.refit();for(const k of ['vertexMap','normalMap','boxMap'])maps[k].needsUpdate=true},
    dispose(){for(const t of Object.values(maps))t.dispose()}}
}
