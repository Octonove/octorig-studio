// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {esqueletoNativo,resolverPoseNativa} from '../src/motion.js'
import {arcoDinamico,centroDinamico,proyectarDinamica,giroBalistico,auditarDinamica} from '../src/dinamica05.js'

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
const cerca=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' frente a '+b)
const centro=(rig,m)=>{resolverPoseNativa(rig,m);return centroDinamico(rig)}
const izquierda={inicio:0,fin:1,lado:'Left'},derecha={inicio:16,fin:17,lado:'Right'}

test('Vuelo con desnivel y cambio de dirección, gravedad terrestre y extremos fijos',()=>{
 const A=new Vector3(3,.8,-1),B=new Vector3(-2,1.5,4)
 const p=Array.from({length:25},(_,i)=>arcoDinamico(A,B,i/24,1))
 assert.deepEqual(p[0],A)
 assert.deepEqual(p[24],B)
 for(let i=1;i<24;i++){
  const a=p[i-1].clone().add(p[i+1]).addScaledVector(p[i],-2).multiplyScalar(24**2)
  cerca(a.x,0);cerca(a.y,-9.81);cerca(a.z,0)
 }
 assert.throws(()=>arcoDinamico(A,B,.5,0),/Tiempo de vuelo/)
})

test('El centro articulado sigue el arco y respeta el apoyo intermedio de la mano',()=>{
 const rig=figura(),m=trayectoria(17),antes=structuredClone(m)
 const contacto={inicio:8,fin:9,lado:'Right'}
 const d=proyectarDinamica(rig,m,{apoyos:[izquierda,derecha],contactos:[contacto],limiteM:1,equilibrio:1})
 assert.deepEqual(d.vuelos.map(t=>[t.despegue,t.recepcion]),[[0,8],[8,16]])
 for(const f of [0,8,16])assert.deepEqual(m[f],antes[f])
 const p=m.map(x=>centro(rig,x))
 for(const a of [0,8])for(let i=1;i<=7;i++){
  const ideal=arcoDinamico(p[a],p[a+8],i/8,8/24)
  cerca(ideal.distanceTo(p[a+i]),0)
 }
})

test('El límite sobre la corrección deja visible el residuo y el modo inactivo conserva las claves',()=>{
 const rig=figura(),m=trayectoria(17),antes=structuredClone(m)
 const opts={apoyos:[izquierda,derecha],limiteM:.02}
 proyectarDinamica(rig,m,{...opts,intensidad:0})
 assert.deepEqual(m,antes)
 const {vuelos:[v]}=proyectarDinamica(rig,m,opts)
 cerca(v.correccionM,.02)
 assert.ok(v.residuoObjetivoM>.5)
 cerca(m[8].root[1]-antes[8].root[1],.02)
})

test('La vuelta a inercia fija completa 360 grados y es independiente de la traslación',()=>{
 const rig=figura(),m=trayectoria(25)
 const a=giroBalistico(rig,m,0,24)
 cerca(a.minimoGrados,15);cerca(a.maximoGrados,15)
 cerca(a.angulos[0],0);cerca(a.angulos[24],2*Math.PI)
 assert.ok(a.momentoXPorKg>0)
 for(const x of m){
  x.root[2]=0
  for(const pie of x.feet)pie.p[2]=0
 }
 const b=giroBalistico(rig,m,0,24)
 cerca(a.momentoXPorKg,b.momentoXPorKg)
 assert.throws(()=>giroBalistico(rig,m,0,3),/Intervalo de giro/)
})

test('Se rechazan señales contradictorias antes de resolver la pose o de abrir un GLB',()=>{
 const m=trayectoria(17)
 assert.throws(()=>proyectarDinamica(null,m,{masaKg:0}),/Masa/)
 assert.throws(()=>proyectarDinamica(null,m,{friccion:-1}),/fricción/)
 assert.throws(()=>proyectarDinamica(null,m,{fps:25}),/Reloj/)
 assert.throws(()=>proyectarDinamica(null,m,{equilibrio:2}),/Intensidad/)
 assert.throws(()=>proyectarDinamica(null,m,{apoyos:[izquierda,izquierda]}),/duplicado/)
 assert.throws(()=>auditarDinamica(null,{frames:16,clip:'otro'}),/clip parkour/)
})
