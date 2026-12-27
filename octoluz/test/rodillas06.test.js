// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {esqueletoNativo,resolverPoseNativa} from '../src/motion.js'
import {estabilizarRodillas,ventanasLibres} from '../src/rodillas06.js'

// Esqueleto sintético. Se comprueba la misma cinemática que usa el GLB sin
// depender de los personajes ni de los datos de las escenas de prueba.
function figura(){
 const nodes=[]
 const hueso=(name,padre,x,y,z=0)=>{
  const id=nodes.length
  nodes.push({name,translation:[x,y,z],children:[]})
  if(padre!=null)nodes[padre].children.push(id)
  return id
 }
 const pelvis=hueso('Hips',null,0,1.113)
 const torso=hueso('Spine',pelvis,0,.12)
 const pecho=hueso('Spine1',torso,0,.1)
 const hombros=hueso('Spine2',pecho,0,.14)
 const cuello=hueso('Neck',hombros,0,.13)
 hueso('Head',cuello,0,.13)
 const lados=['Left','Right']
 for(const [i,lado] of lados.entries()){
  const s=i?-1:1
  const muslo=hueso(lado+'UpLeg',pelvis,s*.105,-.06)
  const pierna=hueso(lado+'Leg',muslo,0,-.49)
  const pie=hueso(lado+'Foot',pierna,0,-.47)
  hueso(lado+'ToeBase',pie,0,-.085,.15)
  const clavicula=hueso(lado+'Shoulder',hombros,.08*s,.06)
  const brazo=hueso(lado+'Arm',clavicula,.15*s,0)
  const antebrazo=hueso(lado+'ForeArm',brazo,.29*s,0)
  const mano=hueso(lado+'Hand',antebrazo,.25*s,0)
  for(const [j,n] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
   let prev=mano
   for(let k=1;k<=3;k++)prev=hueso(lado+'Hand'+n+k,prev,.04*s,0,k===1?.017*(2-j):0)
  }
 }
 return esqueletoNativo({nodes,skins:[{joints:nodes.map((_,i)=>i)}],meshes:[{extras:{munecasFijas:lados}}]})
}

function trayectoria(n){
 return Array.from({length:n},(_,f)=>({
  root:[0,-.06,f*.1],hips:[0,0,0],torso:[0,0,0],look:[0,0,0],
  feet:[1,-1].map(()=>({p:[0,0,f*.1],pitch:0})),
  hands:[1,-1].map(s=>({forward:0,lift:0,target:[.5*s,-.6,.15],pole:[.3*s,-.2,-1]}))
 }))
}

const plan={fps:24,ruta:[]}
test('El fin de cada apoyo es exclusivo y las ventanas de cada pie son independientes',()=>{
 const apoyos=[{lado:'Left',inicio:-1,fin:3},{lado:'Right',inicio:1,fin:4},{lado:'Left',inicio:5,fin:10}]
 assert.deepEqual(ventanasLibres(6,apoyos,'Left'),[false,false,false,true,true,false])
 assert.deepEqual(ventanasLibres(6,apoyos,'Right'),[true,false,false,false,true,true])
})
test('Evita el tirón de la pierna en vuelo sin modificar los apoyos, la altura real ni el lado de flexión',()=>{
 const rig=figura(),m=trayectoria(19)
 for(const [f,v]of m.entries()){
  v.root[2]=0
  v.feet[0].p=[0,0,0]
  v.feet[1].p=f>=8&&f<12?[.04,.59,-.22]:[0,0,0]
 }
 m[6].root[1]=.055
 const prev=structuredClone(m)
 const alturas=m.map(v=>{resolverPoseNativa(rig,v);return rig.bones.Hips.p.y})
 const apoyos=[{lado:'Left',inicio:0,fin:m.length},{lado:'Right',inicio:0,fin:3},{lado:'Right',inicio:16,fin:m.length}]
 const r=estabilizarRodillas(rig,m,apoyos,[],plan)
 assert.ok(r.stats[1].antesGrados>60)
 assert.ok(r.stats[1].despuesGrados<48)
 assert.ok(r.desbloqueos.includes(6))
 for(const [f,v]of m.entries()){
  assert.deepEqual(v.feet[0],prev[f].feet[0])
  if(f<3||f>=16)assert.deepEqual(v.feet[1],prev[f].feet[1])
  resolverPoseNativa(rig,v)
  assert.ok(Math.abs(alturas[f]-rig.bones.Hips.p.y)<1e-6)
  const [a,b,c]=rig.limbs[1].leg
  const eje=c.p.clone().sub(a.p).normalize()
  const desvio=b.p.clone().sub(a.p).projectOnPlane(eje)
  assert.ok(desvio.dot(new Vector3(-.23,0,1))>0)
 }
})
test('Una pose sin singularidades ni brusquedad permanece intacta',()=>{
 const rig=figura(),m=trayectoria(12),antes=structuredClone(m)
 const r=estabilizarRodillas(rig,m,[],[],plan)
 assert.deepEqual(m,antes)
 assert.ok(r.stats.every(e=>e.variables===0))
})
