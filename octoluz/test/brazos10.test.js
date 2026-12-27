// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Quaternion} from 'three'
import {segmentos,masaArticulada,presionArticulada} from '../src/body-segments.js'
import {estabilizarBrazos,enlazarBrazo} from '../src/brazos10.js'
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion(),r=Math.PI/180
const rotar=a=>Q().setFromAxisAngle(V(1,0,0),a*r)
test('El codo anticipa el bloqueo sin alterar las claves en apoyo ni confundir q con −q',()=>{
 const origen=[84,84,84,83,82,42,55,58,52].map(rotar)
 const otra=origen.map((q,i)=>i%2?Q().set(-q.x,-q.y,-q.z,-q.w):q.clone())
 const a=enlazarBrazo(origen,[2,3,4]),b=enlazarBrazo(otra,[2,3,4])
 assert.ok(a[4].angleTo(a[5])<19*r)
 for(let f=0;f<a.length;f++){
  assert.ok(a[f].angleTo(b[f])<1e-6)
  assert.ok(Math.abs(a[f].length()-1)<1e-10)
  if(f<2||f>4)assert.ok(a[f].angleTo(origen[f])<1e-6)
 }
 assert.throws(()=>enlazarBrazo(origen,[1]))
 assert.throws(()=>enlazarBrazo(origen,[5],0))
})
// Esqueleto mínimo para las 16 masas. Las cargas se recalculan por cinemática
// directa, con una implementación independiente de la compensación de raíz.
function ensayo(){
 const bones={},giros=[],N=18,raiz={values:Array.from({length:N},(_,f)=>[0,1.1,f*.06]).flat()}
 function crear(nombre,padre,offset){
  const node=giros.length
  bones[nombre]={node,parent:bones[padre],offset}
  const values=Array.from({length:N},(_,f)=>rotar(nombre==='LeftForeArm'?[75,74,73,71,70,68,31,43,44,28,40,41,43,44,46,46,46,46][f]:0).toArray()).flat()
  giros.push({nombre,node,values})
 }
 crear('Hips',null,V())
 for(const [a,b,z]of [['Spine','Hips',.15],['Spine1','Spine',.17],['Neck','Spine1',.21],['Head','Neck',.15]])crear(a,b,V(0,z,0))
 for(const [i,lado] of ['Left','Right'].entries()){
  const s=i?-1:1
  crear(lado+'Arm','Spine1',V(.2*s,.12,0))
  crear(lado+'ForeArm',lado+'Arm',V(0,-.3,0))
  crear(lado+'Hand',lado+'ForeArm',V(0,-.26,0))
  crear(lado+'HandMiddle3',lado+'Hand',V(0,-.12,0))
  crear(lado+'UpLeg','Hips',V(.16*s,0,0))
  crear(lado+'Leg',lado+'UpLeg',V(0,-.49,0))
  crear(lado+'Foot',lado+'Leg',V(0,-.47,0))
  crear(lado+'ToeBase',lado+'Foot',V(0,-.04,.18))
 }
 const rig={joints:new Map(Object.entries(bones)),bones,limbs:[{},{}]}
 const datos={fps:24,apoyos:[{lado:'Right',inicio:0,fin:3},{lado:'Left',inicio:15,fin:18}],contactos:[{lado:'Left',inicio:6,fin:10}]}
 function posiciones(){
  const puntos=Array.from({length:N},(_,f)=>{
   for(const h of Object.values(bones)){
    const {parent:a,offset}=h
    h.w=Q().fromArray(giros[h.node].values,4*f)
    if(a)h.w.premultiply(a.w)
    h.p=a?offset.clone().applyQuaternion(a.w).add(a.p):V().fromArray(raiz.values,3*f)
   }
   return masaArticulada(bones)
  })
  const cm=puntos.map(f=>f.reduce((c,p,i)=>c.addScaledVector(p,segmentos[i>>1].masa/2),V()))
  const presion=f=>presionArticulada(puntos[f-1],puntos[f],puntos[f+1],24)
  return {puntos,cm,presion}
 }
 return {rig,raiz,giros,datos,posiciones}
}
test('La corrección conserva el CM, las claves de carga y el momento de reacción XZ en cada borde',()=>{
 const {rig,raiz,giros,datos,posiciones}=ensayo()
 const antes=posiciones(),informe=estabilizarBrazos(null,rig,raiz,giros,datos),despues=posiciones()
 assert.equal(informe.ventanas.length,2)
 assert.ok(informe.correccionMaxGrados>5)
 assert.ok(informe.compensacionMaxGrados>0&&informe.compensacionMaxGrados<5)
 for(let f=0;f<18;f++)assert.ok(antes.cm[f].distanceTo(despues.cm[f])<1e-10)
 for(const f of [0,1,2,6,7,8,9,15,16,17]){
  antes.puntos[f].forEach((p,k)=>assert.ok(p.distanceTo(despues.puntos[f][k])<1e-10))
  if(f===0||f===17)continue
  const a=antes.presion(f),b=despues.presion(f)
  for(const eje of [0,2])assert.ok(Math.abs(a.inercia[eje]-b.inercia[eje])<1e-6)
 }
})
test('Si la manga bloquea el brazo o no hay vuelo libre, conserva los datos originales',()=>{
 for(const bloqueo of [true,false]){
  const {rig,raiz,giros,datos}=ensayo()
  const original=structuredClone({raiz,giros})
  if(bloqueo)rig.limbs[0].mangaFija=true
  else datos.apoyos=[{lado:'Right',inicio:0,fin:18}]
  const informe=estabilizarBrazos(null,rig,raiz,giros,datos)
  assert.deepEqual(informe.ventanas,[])
  assert.deepEqual({raiz,giros},original)
 }
})
