// SPDX-License-Identifier: MIT
// Triángulos indexados en el espacio local de la pieza. Las caras se numeran
// desde cero y las aristas se identifican por sus dos vértices.
import {Vector3, Matrix4, Euler, Quaternion, Box3} from 'three'
import {geometry, validateModel, shapes} from './model.js'

const check=(condition,message)=>{if(!condition)throw Error(message)}
const vec=(p)=>{
  check(Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000),'Se necesita una terna XYZ finita')
  return new Vector3(...p)
}
const number=(n,min,max)=>{
  check(Number.isFinite(n)&&n>=min&&n<=max,'Valor fuera de límites: '+min+' a '+max)
  return n
}
const id=(i,len)=>{
  check(Number.isInteger(i)&&i>=0&&i<len,'Índice fuera de la malla')
  return i
}
const pair=(a,b)=>a<b?a+':'+b:b+':'+a
const minus=(p,q)=>new Vector3().subVectors(p,q)
const normal=([a,b,c])=>minus(b,a).cross(minus(c,a))
const average=points=>points.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(points.length)
const pts=(m,f)=>f.map(i=>m.v[i])
const loop=(p,fn)=>p.forEach((v,i)=>fn(v,p[(i+1)%p.length],i))
const MAX_V=16384, MAX_F=32768
function checked(m) {
  check(m.f.length&&m.v.length>=3,'Resultado vacío')
  check(m.v.length<=MAX_V&&m.f.length<=MAX_F,'Excede 16384 vértices o 32768 caras')
  check(m.v.every(p=>p.toArray().every(x=>Number.isFinite(x)&&Math.abs(x)<=10000)),'Coordenada fuera de ±10000')
  check(m.f.every(f=>normal(pts(m,f)).lengthSq()>1e-28),'La operación colapsa una cara')
  return m
}
function compact(m) {
  const used=new Set(m.f.flat()), replace=new Map()
  const v=m.v.filter((p,i)=>{
    if(!used.has(i))return false
    replace.set(i,replace.size)
    return true
  })
  return {v,f:m.f.map(f=>f.map(i=>replace.get(i)))}
}
function indexer(eps) {
  // Se consultan también las celdas vecinas para soldar correctamente en
  // las fronteras de cuantización, incluidas las costuras de las primitivas.
  const v=[],cells=new Map()
  function index(p) {
    const [x,y,z]=p.toArray().map(n=>Math.floor(n/eps))
    const key=x+','+y+','+z
    if(cells.has(key))return cells.get(key)
    for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++) {
      const n=cells.get(i+','+j+','+k)
      if(n!==undefined&&p.distanceToSquared(v[n])<=eps*eps)return n
    }
    check(v.length<MAX_V,'Excede 16384 vértices. Reduce los segmentos.')
    cells.set(key,v.length)
    return v.push(p)-1
  }
  return {v,index}
}
export function meshData(node) {
  check(node&&shapes.includes(node.type)&&!node.rig,'Selecciona una geometría nativa sin cadena de huesos')
  if(node.type==='mesh'&&node.params?.local&&!node.modifiers?.length){
    validateModel(node)
    const {vertices,indices}=node.params
    return checked({v:vertices.map(vec),f:Array.from({length:indices.length/3},(_,i)=>indices.slice(3*i,3*i+3))})
  }
  const g=geometry(node)
  try {
    const {index,v}=indexer(Math.max(1e-10,g.boundingSphere.radius*1e-7))
    const pos=g.attributes.position
    const ids=Array.from({length:pos.count},(_,i)=>index(new Vector3().fromBufferAttribute(pos,i)))
    const order=g.index?Array.from(g.index.array,i=>ids[i]):ids
    const f=[]
    for(let i=0;i<order.length;i+=3) {
      const tri=order.slice(i,i+3)
      if(new Set(tri).size===3&&normal(tri.map(j=>v[j])).lengthSq()>1e-28)f.push(tri)
    }
    return checked(compact({v,f}))
  } finally {g.dispose()}
}
export function meshEdges(m) {
  const edges=new Map()
  m.f.forEach((f,i)=>loop(f,(a,b)=>{
    const key=pair(a,b)
    if(!edges.has(key))edges.set(key,{a,b,faces:[],balance:0})
    const e=edges.get(key)
    e.faces.push(i)
    e.balance+=a<b?1:-1
  }))
  return edges
}
export function meshStats(m) {
  const edges=meshEdges(m)
  const open=[...edges.values()].filter(e=>e.faces.length!==2||e.balance!==0).length
  const origin=m.v[0]
  // Suma compensada de productos triples. Dividir una sola vez evita
  // acumular redondeos por cada tetraedro de la malla.
  let sum=0,carry=0
  for(const f of m.f){
    const term=minus(m.v[f[0]],origin).dot(normal(pts(m,f)))-carry
    const next=sum+term
    carry=(next-sum)-term
    sum=next
  }
  const volume=sum/6
  return {vertices:m.v.length,faces:m.f.length,edges:edges.size,closed:open===0,
    irregularEdges:open,volume:open?null:Math.abs(volume),signedVolume:open?null:volume}
}
function solid(m) {
  const s=meshStats(m)
  check(s.closed&&s.volume>1e-15,'Se requiere un sólido cerrado, orientado y sin aristas abiertas o múltiples')
  return s.signedVolume<0?{v:m.v,f:m.f.map(f=>f.slice().reverse())}:m
}
function faces(m,list) {
  check(Array.isArray(list)&&list.length&&list.length<=m.f.length,'Selecciona una o más caras')
  return new Set(list.map(i=>id(i,m.f.length)))
}
function edges(m,list) {
  const all=meshEdges(m)
  check(Array.isArray(list)&&list.length&&list.length<=all.size,'Selecciona una o más aristas')
  const result=new Set()
  for(const item of list) {
    check(Array.isArray(item)&&item.length===2,'Arista esperada [a,b]')
    const e=all.get(pair(...item.map(i=>id(i,m.v.length))))
    check(e,'Arista inexistente')
    result.add(e)
  }
  return result
}
function move(m,s) {
  const d=vec(s.delta)
  check([s.vertices,s.edges,s.faces].filter(x=>x!==undefined).length===1,'Indica una selección de vértices, aristas o caras')
  let ids
  if(s.faces)ids=[...faces(m,s.faces)].flatMap(i=>m.f[i])
  else if(s.edges)ids=[...edges(m,s.edges)].flatMap(e=>[e.a,e.b])
  else {
    check(Array.isArray(s.vertices)&&s.vertices.length&&s.vertices.length<=m.v.length,'Selecciona uno o más vértices')
    ids=s.vertices.map(i=>id(i,m.v.length))
  }
  const selected=new Set(ids)
  return {v:m.v.map((p,i)=>selected.has(i)?p.clone().add(d):p),f:m.f}
}
function sculpt(m,s) {
  const center=vec(s.center),radius=number(s.radius,1e-6,10000),strength=number(s.strength,-10000,10000)
  const axis=vec(s.direction??[0,1,0])
  check(axis.length()>1e-10,'Dirección nula')
  axis.normalize()
  let touched=0
  const v=m.v.map(p=>{
    const t=1-p.distanceTo(center)/radius
    if(t<=0)return p
    touched++
    return p.clone().addScaledVector(axis,strength*t*t*(3-2*t))
  })
  check(touched,'La brocha no alcanza vértices. Amplía el radio o subdivide.')
  return {v,f:m.f}
}
function subdivide(m,s) {
  const v=m.v.slice(),f=[],mid=new Map()
  const selected=s.faces===undefined?m.f.keys():faces(m,s.faces)
  for(const i of selected)loop(m.f[i],(a,b)=>{
    const key=pair(a,b)
    if(!mid.has(key))mid.set(key,v.push(m.v[a].clone().lerp(m.v[b],.5))-1)
  })
  // Los vecinos comparten puntos medios, incluso en los bordes de la región.
  for(const tri of m.f) {
    const mids=tri.map((a,i)=>mid.get(pair(a,tri[(i+1)%3])))
    const n=mids.filter(x=>x!==undefined).length
    if(!n){f.push(tri);continue}
    const k=n===3?0:mids.findIndex((x,i)=>x!==undefined&&mids[(i+2)%3]===undefined)
    const [a,b,c]=[tri[k],tri[(k+1)%3],tri[(k+2)%3]]
    const [x,y,z]=[mids[k],mids[(k+1)%3],mids[(k+2)%3]]
    if(n===1)f.push([a,x,c],[x,b,c])
    if(n===2)f.push([a,x,c],[x,y,c],[x,b,y])
    if(n===3)f.push([a,x,z],[x,b,y],[z,y,c],[x,y,z])
  }
  return {v,f}
}
function extrude(m,s) {
  const selected=faces(m,s.faces)
  const distance=number(s.distance,-10000,10000)
  check(Math.abs(distance)>1e-8,'Distancia de extrusión nula')
  const mode=s.mode??'region'
  check(['region','individual'].includes(mode),'Modo de extrusión inválido')
  const inset=number(s.inset??(mode==='individual'?.08:0),0,.95)
  const all=meshEdges(m),v=m.v.slice(),f=m.f.slice(),pending=new Set(selected)
  while(pending.size) {
    const seed=pending.values().next().value
    pending.delete(seed)
    const group=[seed],border=[],ids=new Set(),offset=new Vector3()
    for(const i of group) {
      const tri=m.f[i]
      offset.add(normal(pts(m,tri)))
      loop(tri,(a,b)=>{
        ids.add(a)
        const e=all.get(pair(a,b))
        check(e.faces.length<=2,'Arista compartida por más de dos caras')
        const other=e.faces.find(j=>j!==i)
        if(mode==='individual'||!selected.has(other))border.push([a,b])
        else if(pending.delete(other))group.push(other)
      })
    }
    check(border.length&&offset.lengthSq()>1e-25,'Selecciona una región con borde y dirección definida')
    offset.setLength(distance)
    const center=average(pts(m,[...ids])),top=new Map()
    for(const a of ids)top.set(a,v.push(m.v[a].clone().lerp(center,inset).add(offset))-1)
    for(const i of group)f[i]=m.f[i].map(a=>top.get(a))
    for(const [a,b] of border)f.push([a,b,top.get(b)],[a,top.get(b),top.get(a)])
  }
  return compact({v,f})
}

// Recorte de polígonos convexos contra un plano. Un polígono coplanario
// conserva su normal para decidir a qué sólido pertenece la superficie.
function plane(p) {
  const n=normal(p).normalize()
  return {n,d:n.dot(p[0])}
}
function split(poly,h,eps) {
  const distances=poly.map(p=>h.n.dot(p)-h.d)
  const sides=distances.map(x=>Math.abs(x)<=eps?0:Math.sign(x))
  const plus=sides.includes(1),minus=sides.includes(-1)
  if(!plus&&!minus)return {coplanar:true}
  if(!minus)return {plus:poly}
  if(!plus)return {minus:poly}
  const a=[],b=[]
  loop(poly,(p,q,i)=>{
    const j=(i+1)%poly.length
    if(sides[i]>=0)a.push(p)
    if(sides[i]<=0)b.push(p)
    if(sides[i]*sides[j]===-1){
      const cross=p.clone().lerp(q,distances[i]/(distances[i]-distances[j]))
      a.push(cross);b.push(cross)
    }
  })
  return {plus:a,minus:b}
}
function polygons(m){return m.f.map(f=>pts(m,f))}
function triangulate(polys,eps,join=false) {
  const {v,index}=indexer(eps)
  const loops=polys.map(poly=>[...new Set(poly.map(index))]).filter(ids=>ids.length>=3)
  // Los cortes BSP pueden añadir una junta en T a un solo lado. Ordenar
  // candidatos por eje para no comparar cada segmento con toda la malla.
  const sorted=join?[0,1,2].map(k=>v.map((p,i)=>[p.getComponent(k),i]).sort((a,b)=>a[0]-b[0])):null
  const f=[]
  let budget=12000000
  for(const ids of loops) {
    const ring=[]
    loop(ids,(a,b)=>{
      ring.push(a)
      if(!join)return
      const d=minus(v[b],v[a]),len2=d.lengthSq(),components=d.toArray().map(Math.abs)
      const k=components.indexOf(Math.max(...components)),axis=sorted[k]
      const x=v[a].getComponent(k),y=v[b].getComponent(k)
      let lo=0,hi=axis.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(axis[mid][0]<Math.min(x,y)-eps)lo=mid+1
        else hi=mid
      }
      const interior=[]
      for(let j=lo;j<axis.length&&axis[j][0]<=Math.max(x,y)+eps;j++) {
        check(--budget>0,'Demasiados cortes. Simplifica los sólidos.')
        const i=axis[j][1]
        if(i===a||i===b)continue
        const w=minus(v[i],v[a]),t=w.dot(d)/len2
        if(t>0&&t<1&&w.addScaledVector(d,-t).lengthSq()<=eps*eps)interior.push([t,i])
      }
      for(const [,i] of interior.sort((a,b)=>a[0]-b[0]))ring.push(i)
    })
    if(ring.length===3)f.push(ring)
    else {
      const center=index(average(ring.map(i=>v[i])))
      loop(ring,(a,b)=>f.push([a,b,center]))
    }
    check(f.length<=MAX_F,'Excede 32768 caras. Simplifica los sólidos.')
  }
  return checked(compact({v,f}))
}
function mirror(m,s) {
  check(['x','y','z'].includes(s.axis),'Eje de simetría inválido')
  const cut=number(s.offset??0,-10000,10000),side=s.side??'flip'
  check(['flip','positive','negative'].includes(side),'Origen de simetría inválido')
  const reflect=p=>{const q=p.clone();q[s.axis]=2*cut-p[s.axis];return q}
  if(side==='flip')return {v:m.v.map(reflect),f:m.f.map(f=>f.slice().reverse())}
  const n=new Vector3()
  n[s.axis]=1
  const eps=1e-8, half=[]
  for(const poly of polygons(m)) {
    const part=split(poly,{n,d:cut},eps)[side==='positive'?'plus':'minus']
    if(part)half.push(part,part.map(reflect).reverse())
  }
  return triangulate(half,eps)
}
function bevel(m,s) {
  m=solid(m)
  check(m.f.length<=2048,'Bisel convexo hasta 2048 caras')
  const width=number(s.width,1e-6,10000)
  let polys=polygons(m)
  const planes=polys.map(plane)
  const selected=s.edges===undefined?meshEdges(m).values():edges(m,s.edges)
  const cuts=[]
  for(const e of selected) {
    const [a,b]=e.faces.map(i=>planes[i].n)
    if(a.dot(b)>1-1e-8)continue // La diagonal interior de una cara plana no es una cresta.
    const n=a.clone().add(b).normalize(),d=n.dot(m.v[e.a])
    check(!m.v.some(p=>n.dot(p)>d+1e-7),'Se requiere una arista convexa exterior')
    cuts.push({n,d:d-width})
  }
  check(cuts.length&&cuts.length<=256,'Selecciona entre 1 y 256 aristas convexas con relieve')
  for(const h of cuts) {
    const next=[],rim=new Set()
    for(const poly of polys) {
      const part=split(poly,h,1e-8)
      if(!part.minus)continue
      next.push(part.minus)
      for(const p of part.minus)if(Math.abs(h.n.dot(p)-h.d)<1e-8)rim.add(p)
    }
    const cap=[...rim]
    check(cap.length>=3,'Reduce el ancho del bisel')
    const center=average(cap),u=minus(cap[0],center).normalize(),w=h.n.clone().cross(u)
    const angle=p=>Math.atan2(minus(p,center).dot(w),minus(p,center).dot(u))
    cap.sort((p,q)=>angle(p)-angle(q))
    next.push(cap)
    polys=next
  }
  return solid(triangulate(polys,1e-8,true))
}
function world(scene,node) {
  const local=new Matrix4().compose(vec(node.position),
    new Quaternion().setFromEuler(new Euler(...node.rotation.map(x=>x*Math.PI/180),'XYZ')),vec(node.scale))
  return node.parent?world(scene,scene.objects.find(o=>o.id===node.parent)).multiply(local):local
}
function boolean(left,s,{scene,node}) {
  check(['union','difference','intersection'].includes(s.mode),'Modo booleano inválido')
  const other=scene.objects.find(n=>n.id===s.other)
  check(other&&other.id!==node.id,'Elige otro sólido')
  const transform=world(scene,node).invert().multiply(world(scene,other))
  const right=meshData(other)
  right.v.forEach(p=>p.applyMatrix4(transform))
  check(left.f.length+right.f.length<=6000,'Máximo 6000 triángulos entre los dos operandos')
  const a=polygons(solid(left)),b=polygons(solid(right))
  const extent=new Box3().setFromPoints([...left.v,...right.v]).getSize(new Vector3()).length()
  const eps=Math.max(1e-10,extent*1e-7)
  let budget=5000000
  // Árbol BSP iterativo. Cada plano es una cara orientada al exterior.
  // Una hoja positiva se encuentra fuera; una hoja negativa, dentro.
  function tree(list) {
    const root={},stack=[[root,list]]
    while(stack.length) {
      const [branch,group]=stack.pop()
      branch.h=plane(group[group.length>>1])
      const front=[],back=[]
      for(const p of group) {
        check(--budget>0,'Sólidos demasiado complejos. Reduce los segmentos.')
        const pieces=split(p,branch.h,eps)
        if(pieces.plus)front.push(pieces.plus)
        if(pieces.minus)back.push(pieces.minus)
      }
      if(front.length)stack.push([branch.front={},front])
      if(back.length)stack.push([branch.back={},back])
    }
    return root
  }
  const boundary=[]
  function clip(list,root,keepOutside,sameOutside,oppositeOutside,reverse=false) {
    for(const poly of list) {
      const n=plane(poly).n,stack=[[poly,root]]
      while(stack.length) {
        check(--budget>0,'Sólidos demasiado complejos. Reduce los segmentos.')
        const [p,branch]=stack.pop(),parts=split(p,branch.h,eps)
        if(parts.coplanar){
          const outside=n.dot(branch.h.n)>0?sameOutside:oppositeOutside
          parts[outside?'plus':'minus']=p
        }
        for(const side of ['plus','minus']) {
          if(!parts[side])continue
          const next=side==='plus'?branch.front:branch.back
          if(next)stack.push([parts[side],next])
          else if((side==='plus')===keepOutside)boundary.push(reverse?parts[side].slice().reverse():parts[side])
        }
      }
    }
  }
  if(s.mode==='union') {
    clip(a,tree(b),true,true,false)
    clip(b,tree(a),true,false,false)
  } else if(s.mode==='intersection') {
    clip(a,tree(b),false,false,true)
    clip(b,tree(a),false,true,true)
  } else {
    clip(a,tree(b),true,false,true)
    clip(b,tree(a),false,true,true,true)
  }
  return solid(triangulate(boundary,eps,true))
}

export function meshApply(m,s,context={}) {
  check(s&&Object.hasOwn(operations,s.op),'Operación de malla desconocida')
  return checked(operations[s.op](m,s,context))
}
const operations={move,sculpt,extrude,subdivide,bevel,mirror,boolean,convert:m=>m}
export function meshParams(m) {
  return {local:true,vertices:m.v.map(p=>p.toArray()),indices:m.f.flat()}
}
export function meshOps(scene,node,m,hide=[]) {
  // Se conserva el orden, la identidad y todas las pistas, incluso al pasar
  // de una primitiva a una malla. El historial puede recuperar la primitiva.
  const params=meshParams(checked(m))
  const patches=[...new Set(hide)].map(id=>({op:'set',id,patch:{visible:false}}))
  if(node.type==='mesh')return [{op:'set',id:node.id,patch:{params,modifiers:[]}},...patches]
  const objects=scene.objects.map(n=>n.id===node.id?{...n,type:'mesh',params,modifiers:[]}:n)
  return [{op:'load',scene:{...scene,objects}},...patches]
}
