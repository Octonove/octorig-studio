import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createPhysics,validatePhysics,physicsDemo,emberPreset} from '../src/physics.js'
import {installPhysics} from '../src/physics-mcp.js'
import {change,fresh} from '../src/scene.js'
import {build} from '../src/stage.js'

const base={fps:24,frames:144,objects:[]}
const reposo={gravity:0,wind:[0,0,0],drag:0}
const tela={type:'cloth',id:'tela',width:1,columns:4,rows:4,length:1,position:[0,2,0]}
const fuego={...emberPreset,...reposo,count:1,position:[0,1.3,0],spread:0,jitter:0,velocity:[0,0,0],radius:.02}
function sistema(physics,extra={}){
  const scene=new T.Scene()
  const sim=createPhysics({scene,document:{...base,objects:extra.objects??[],physics},...extra})
  return {...sim,scene,efecto:id=>scene.getObjectByName(id)}
}
const puntos=mesh=>mesh.geometry.attributes.position.array
function posicion(mesh,i){
  return new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i)
}
function particula(mesh,i=0){
  const m=new T.Matrix4()
  mesh.getMatrixAt(i,m)
  return new T.Vector3().setFromMatrixPosition(m)
}
const cerca=(v,w,margen=1e-5)=>assert(Math.abs(v-w)<margen,v+' ≠ '+w)

test('La tela mantiene el borde, responde al viento y limita el estiramiento',()=>{
  const sim=sistema([{...tela,wind:[0,0,6]}])
  const m=sim.efecto(tela.id)
  sim.pose(0)
  const centro=posicion(m,2),punta=posicion(m,22)
  sim.pose(48)
  assert.deepEqual(posicion(m,2),centro)
  assert(posicion(m,22).z>punta.z+.08)
  for(let i=5;i<25;i++){
    const largo=posicion(m,i).distanceTo(posicion(m,i-5))
    assert(largo>.21&&largo<.29)
  }
  sim.dispose()
  assert.equal(sim.scene.children.length,0)
})

test('La gravedad atrae la tela libre hacia el plano de suelo',()=>{
  const sim=sistema([{...tela,pin:'none',floor:.25,radius:.02,wind:[0,0,0],rotation:[-90,0,0]}])
  sim.pose(48)
  for(let i=0;i<25;i++)cerca(posicion(sim.efecto('tela'),i).y,.27,.005)
})

test('Las colisiones proyectan sobre esfera escalada, caja girada y suelo',()=>{
  const esfera=new T.Object3D(),caja=new T.Object3D()
  esfera.scale.setScalar(1.5)
  caja.rotation.z=Math.PI/2
  esfera.updateMatrixWorld()
  caja.updateMatrixWorld()
  const nodes=new Map([['bola',esfera],['caja',caja]])
  const objects=[{id:'bola',type:'sphere',params:{radius:.6}},{id:'caja',type:'box',params:{width:1,height:3,depth:4}}]
  const sim=sistema([
    {...fuego,id:'uno',position:[.4,0,0],floor:-5,colliders:[{object:'bola'}]},
    {...fuego,id:'dos',position:[0,.3,0],colliders:[{object:'caja'}]},
    {...fuego,id:'tres',position:[0,-1,0]}
  ],{objects,nodes})
  sim.pose(0)
  cerca(particula(sim.efecto('uno')).x,.92)
  cerca(particula(sim.efecto('dos')).y,.52)
  cerca(particula(sim.efecto('tres')).y,.02)
})

test('El pelo acompaña al hueso animado y la punta conserva inercia',()=>{
  const b=new T.Bone()
  let fotograma
  const evaluar=f=>{
    b.position.set(f/24,2,0)
    b.updateMatrixWorld()
    fotograma=f
  }
  const sim=sistema([{type:'hair',id:'mecha',object:'actor',bone:'Craneo',count:1,segments:6,length:1,spread:0,...reposo}],
    {objects:[{id:'actor',type:'glb'}],bones:new Map([['actor',new Map([['Craneo',b]])]]),evaluateBase:evaluar})
  sim.pose(6)
  const m=sim.efecto('mecha')
  const centro=i=>posicion(m,i*4).lerp(posicion(m,i*4+2),.5)
  cerca(centro(0).x,.25)
  cerca(centro(0).y,2)
  assert(centro(6).x<centro(0).x-.01)
  sim.pose(8.42)
  cerca(fotograma,8.42)
  assert(Array.from(puntos(m)).every(Number.isFinite))
})

test('Los choques siguen un hueso y las partículas nacen en su posición actual',()=>{
  const b=new T.Bone()
  const sim=sistema([
    {...fuego,id:'choca',position:[0,2,0],colliders:[{object:'persona',bone:'Mano',shape:'sphere',radius:.25}]},
    {...fuego,id:'emite',object:'persona',bone:'Mano',position:[0,0,0],life:.1}
  ],{objects:[{id:'persona',type:'glb'}],bones:new Map([['persona',new Map([['Mano',b]])]]),
    evaluateBase:f=>{b.position.set(-1+f/24,2,0);b.updateMatrixWorld()}})
  sim.pose(24)
  assert(particula(sim.efecto('choca')).x>.26)
  const centro=particula(sim.efecto('emite'))
  assert(centro.x<=0&&centro.x>-.11)
  cerca(centro.y,2)
})

test('Mismo resultado al saltar, rebobinar o reproducir de forma continua',()=>{
  function crear(){
    const bola=new T.Object3D()
    const sim=sistema([
      {...tela,colliders:[{object:'bola'}]},
      {id:'pelo',type:'hair',count:5,segments:6},
      {...emberPreset,count:12,life:.45}
    ],{objects:[{id:'bola',type:'sphere'}],nodes:new Map([['bola',bola]]),
      evaluateBase:f=>{bola.position.set(0,1.5,Math.sin(f/12));bola.updateMatrixWorld()}})
    return {pose:sim.pose,datos:()=>[
      ...puntos(sim.efecto('tela')),...puntos(sim.efecto('pelo')),...sim.efecto('ascuas').instanceMatrix.array
    ]}
  }
  const continuo=crear(),saltos=crear()
  for(let i=0;i<=55;i++)continuo.pose(i)
  for(const f of [112,8,55])saltos.pose(f)
  assert.deepEqual(saltos.datos(),continuo.datos())
  const muestra=saltos.datos()
  saltos.pose(0)
  assert.notDeepEqual(saltos.datos(),muestra)
  saltos.pose(55)
  assert.deepEqual(saltos.datos(),muestra)
})

test('El contrato rechaza referencias rotas, valores extremos y efectos ambiguos',()=>{
  const validar=physics=>validatePhysics({...base,physics})
  for(const p of [[tela,tela],[{...tela,bone:'Perdido'}],[{...tela,wind:[Infinity,1,1]}],[{...tela,stiffness:-1}],
    [{...tela,colliders:[{object:'inexistente'}]}],[{...tela,colliders:[{shape:'box',size:[0,1,1]}]}],
    [{...fuego,count:9000}],[{...fuego,vida:3}],[{id:'pelo',type:'hair',count:2048,segments:28}]]){
    assert.throws(()=>validar(p),/Física/)
  }
  assert.throws(()=>sistema([{...tela,object:'modelo',bone:'X'}],{objects:[{id:'modelo',type:'glb'}]}),/anclaje/)
  assert.doesNotThrow(()=>validar(undefined))
})
test('El contrato MCP y la receta completa incluyen los tres simuladores',()=>{
  let h
  installPhysics((nombre,descripcion,campos,fn,lectura)=>{
    assert.equal(nombre,'physics_help')
    assert(lectura)
    h=fn()
  })
  assert.deepEqual(h.prueba,physicsDemo)
  const objects=physicsDemo.filter(o=>o.op==='add').map(o=>o.node)
  const nodes=new Map(objects.map(o=>{
    const ref=new T.Group()
    ref.position.fromArray(o.position)
    ref.updateMatrixWorld()
    return [o.id,ref]
  }))
  const sim=sistema(physicsDemo.at(-1).effects,{objects,nodes})
  sim.pose(8)
  for(const id of ['seda','borla','ascuas'])assert(sim.efecto(id))
})

test('La escena real conserva la pose de la esfera animada y separa los efectos del contenido GLB',async()=>{
  const s=change(fresh('empty'),physicsDemo)
  const stage=await build(s,{renderer:{extensions:{has:()=>false}},env:{texture:null}})
  try{
    stage.pose(72)
    cerca(stage.nodes.get('bola').position.z,.56)
    const m=stage.scene.getObjectByName('seda')
    assert(m?.isMesh)
    assert.equal(stage.content.getObjectByName('seda'),undefined)
    const vertices=puntos(m).slice()
    stage.pose(7.5)
    stage.pose(72)
    assert.deepEqual(puntos(m),vertices)
  }finally{stage.dispose()}
})
