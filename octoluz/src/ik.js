import {Vector3,Quaternion,PropertyBinding,MathUtils} from 'three'

const vec=()=>new Vector3()
const world=b=>b.getWorldPosition(vec())
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
const native=['I','D'].flatMap(side=>[['Brazo','Codo','Mano'],['Muslo','Rodilla','Pie']].map(names=>names.map(name=>name+side)))
function check(test,message){if(!test)throw Error('IK · '+message)}
function fields(x,names){
  check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>names.includes(k)),'Campo no admitido')
}
function vector(v){
  check(Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000),'Se necesitan tres coordenadas finitas en metros')
}

export function validateIK(s){
  if(s.ik===undefined)return s
  check(Array.isArray(s.ik)&&s.ik.length<=128,'Máximo 128 cadenas')
  const taken=new Set()
  let count=0
  for(const c of s.ik){
    fields(c,['id','chain','keys'])
    const n=s.objects.find(o=>o.id===c.id)
    check(n&&(n.type==='glb'||n.type==='actor'||n.rig),'Objeto sin esqueleto')
    check(Array.isArray(c.chain)&&c.chain.length===3&&c.chain.every(v=>typeof v==='string'&&v.trim()&&v.length<=160),'Se necesitan tres nombres de huesos')
    for(const name of c.chain){
      const code=JSON.stringify([c.id,name])
      check(!taken.has(code),'Dos articulaciones no pueden compartir el hueso '+name)
      taken.add(code)
    }
    if(n.type==='actor')check(native.some(chain=>same(chain,c.chain)),'Cadena de Faro incorrecta')
    if(n.rig){
      const start=Number(c.chain[0].slice(1))
      check(Number.isInteger(start)&&start>=0&&start+2<n.rig.count&&c.chain.every((v,i)=>v==='J'+(start+i)),'Cadena de malla incorrecta')
    }
    check(Array.isArray(c.keys)&&c.keys.length>0&&(count+=c.keys.length)<=12000,'Se necesita al menos una clave por cadena y como máximo 12000 en total')
    let prev=-1
    for(const k of c.keys){
      fields(k,['frame','target','pole','weight','ease'])
      check(Number.isInteger(k.frame)&&k.frame>prev&&k.frame<=s.frames,'Los fotogramas deben ir en orden creciente y dentro de la escena')
      prev=k.frame
      vector(k.target);vector(k.pole)
      check(Number.isFinite(k.weight)&&k.weight>=0&&k.weight<=1,'La fuerza debe estar entre 0 y 1')
      check(k.ease===undefined||['linear','smooth','step'].includes(k.ease),'Interpolación desconocida')
    }
  }
  return s
}

// Al abrir o guardar GLB, comprobar la misma relación padre-hijo que exige el visor.
export function validateGLBIK(s,n,bytes){
  const constraints=s.ik?.filter(c=>c.id===n.id)
  if(!constraints?.length||n.rig)return
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const counts=new Map(),index=new Map()
  doc.nodes.forEach((v,i)=>{
    const base=PropertyBinding.sanitizeNodeName(v.name||'')
    const count=counts.get(base)||0
    counts.set(base,count+1)
    if(base)index.set(count?base+'_'+count:base,i)
  })
  const skins=(doc.skins||[]).map(skin=>new Set(skin.joints))
  for(const c of constraints){
    const [a,b,d]=c.chain.map(name=>index.get(name))
    check(skins.some(j=>j.has(a)&&j.has(b)&&j.has(d))&&doc.nodes[a]?.children?.includes(b)&&doc.nodes[b]?.children?.includes(d),'Cadena ausente o desconectada en '+n.file)
  }
}

const children=b=>b.children.filter(o=>o.isBone)
// Las dos ramas laterales de cada horquilla nacen en lados opuestos.
// La rama axial conduce al torso o a la cabeza. No se usan números de hueso.
function pair(parent){
  const branches=children(parent)
  if(branches.length<3||branches.length>12)return
  const lateral=branches.filter(b=>children(b).length===1&&children(children(b)[0]).length===1)
  let best,score=0
  for(const left of lateral)for(const right of lateral){
    const a=left.position,b=right.position
    if(a.x<=0||b.x>=0)continue
    const symmetry=Math.min(a.x,-b.x)/(1e-8+Math.max(a.x,-b.x)+Math.abs(a.y-b.y)+Math.abs(a.z-b.z))
    if(symmetry>.42&&symmetry>score){best=[left,right];score=symmetry}
  }
  return best
}
function makeChain(start,arm){
  const line=[start]
  while(line.length<5&&children(line.at(-1)).length===1)line.push(children(line.at(-1))[0])
  // En un brazo con clavícula el cuarto enlace suele ser la mano.
  const offset=arm&&line.length>=4&&children(line[2]).length===1&&!/hand|wrist|mano/i.test(line[2].name)?1:0
  return line.slice(offset,offset+3).map(b=>b.name)
}
export function detectIK(members){
  if(!members?.size)return []
  for(const hips of members.values()){
    const legs=pair(hips)
    if(!legs)continue
    for(const spine of children(hips).filter(b=>!legs.includes(b))){
      let chest=spine
      for(let i=0;i<12&&chest;i++){
        const arms=pair(chest)
        if(arms){
          const found=[]
          for(const [limbs,arm] of [[arms,true],[legs,false]])limbs.forEach((start,side)=>{
            const chain=makeChain(start,arm)
            const label=arm?['Brazo izquierdo','Brazo derecho'][side]:['Pierna izquierda','Pierna derecha'][side]
            if(chain.every(name=>members.has(name)))found.push({chain,label,arm})
          })
          if(found.length===4)return found
        }
        const next=children(chest)
        chest=next.length===1?next[0]:null
      }
    }
  }
  return []
}
function resolve(members,chain){
  const [a,b,c]=chain.map(name=>members?.get(name))
  check(a&&b&&c&&b.parent===a&&c.parent===b,'Cadena desconectada '+chain.join(' → '))
  return [a,b,c]
}
function perpendicular(axis,pole,backup){
  const project=v=>v.addScaledVector(axis,-v.dot(axis))
  let p=project(pole.clone())
  if(p.lengthSq()<1e-14)p=project(backup.clone())
  if(p.lengthSq()<1e-14)p=project(Math.abs(axis.z)<.8?vec().set(0,0,1):vec().set(1,0,0))
  return p.normalize()
}
export function describeIK(members,chain,arm=false){
  const [a,b,c]=resolve(members,chain)
  const root=world(a),mid=world(b),end=world(c)
  const axis=end.clone().sub(root).normalize()
  const reach=mid.distanceTo(root)+end.distanceTo(mid)
  const minimum=Math.abs(mid.distanceTo(root)-end.distanceTo(mid))
  const fallback=vec().set(0,0,arm?-1:1)
  let obj=a
  while(obj.parent?.isBone)obj=obj.parent
  if(obj.parent)fallback.transformDirection(obj.parent.matrixWorld)
  const offset=mid.clone().sub(root)
  if(offset.clone().cross(axis).length()<reach*.005)offset.copy(fallback)
  const pole=mid.clone().addScaledVector(perpendicular(axis,offset,fallback),reach*.75)
  return {root:root.toArray(),mid:mid.toArray(),target:end.toArray(),pole:pole.toArray(),reach,minimum}
}

export function sampleIK(keys,frame){
  if(frame<=keys[0].frame)return keys[0]
  const i=keys.findIndex(k=>k.frame>frame)
  if(i<0)return keys.at(-1)
  const a=keys[i-1],b=keys[i]
  let t=(frame-a.frame)/(b.frame-a.frame)
  if(a.ease==='step')t=0
  else if(a.ease!=='linear')t=t*t*(3-2*t)
  const mix=(v,w)=>v.map((n,j)=>n+(w[j]-n)*t)
  return {frame,target:mix(a.target,b.target),pole:mix(a.pole,b.pole),weight:a.weight+(b.weight-a.weight)*t,ease:a.ease}
}

export function updateIK(constraints=[],id,chain,key,remove=false){
  const old=constraints.find(c=>c.id===id&&same(c.chain,chain))
  const next=constraints.filter(c=>c!==old)
  const keys=(old?.keys||[]).filter(k=>k.frame!==key.frame)
  if(!remove)keys.push(key)
  if(keys.length)next.push({id,chain,keys:keys.sort((a,b)=>a.frame-b.frame)})
  return next
}

// Resolver en el espacio del padre del primer hueso. Así la transformación
// del personaje (incluso escala no uniforme) queda fuera del triángulo.
function solve([a,b,c],{target,pole,weight}){
  if(!weight)return
  const inverse=a.parent.matrixWorld.clone()
  if(!inverse.determinant())return
  inverse.invert()
  const local=v=>vec().fromArray(v).applyMatrix4(inverse).sub(a.position)
  const goal=local(target),guide=local(pole)
  const upper=b.position.clone().multiply(a.scale).applyQuaternion(a.quaternion)
  const lower=c.position.clone().multiply(b.scale).applyQuaternion(b.quaternion).multiply(a.scale).applyQuaternion(a.quaternion)
  const x=upper.length(),y=lower.length()
  if(!(x>1e-8&&y>1e-8))return
  const axis=goal.lengthSq()>1e-16?goal.clone().normalize():upper.clone().normalize()
  const normal=perpendicular(axis,guide,upper)
  const d=MathUtils.clamp(goal.length(),Math.max(Math.abs(x-y),(x+y)*1e-7),x+y)
  const u=MathUtils.clamp((x*x-y*y+d*d)/(2*d),-x,x)
  const bend=axis.clone().multiplyScalar(u).addScaledVector(normal,Math.sqrt(Math.max(0,x*x-u*u)))
  const aim=axis.multiplyScalar(d).sub(bend)
  const qa=new Quaternion().setFromUnitVectors(upper.normalize(),bend.normalize()).multiply(a.quaternion).normalize()
  aim.applyQuaternion(qa.clone().invert())
  // No se estiran los huesos. Solo se alteran dos rotaciones locales.
  if(Math.min(a.scale.x,a.scale.y,a.scale.z)<=1e-8)return
  aim.divide(a.scale).normalize()
  const previous=c.position.clone().multiply(b.scale).applyQuaternion(b.quaternion).normalize()
  const qb=new Quaternion().setFromUnitVectors(previous,aim).multiply(b.quaternion).normalize()
  if(!Number.isFinite(qa.lengthSq()+qb.lengthSq()))return
  a.quaternion.slerp(qa,weight)
  b.quaternion.slerp(qb,weight)
  a.updateWorldMatrix(false,true)
}

export function createIK({nodes,bones,document:s}){
  validateIK(s)
  const active=(s.ik||[]).map(c=>{
    check(nodes.has(c.id),'Falta el objeto '+c.id)
    return {joints:resolve(bones.get(c.id),c.chain),keys:c.keys}
  })
  const saved=new Map()
  return {
    reset(){
      for(const [bone,q] of saved)bone.quaternion.copy(q)
      saved.clear()
    },
    pose(frame){
      for(const {joints,keys} of active){
        for(const joint of joints.slice(0,2))saved.set(joint,joint.quaternion.clone())
        solve(joints,sampleIK(keys,frame))
      }
    }
  }
}
