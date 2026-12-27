// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Vector3} from 'three'
import {taller} from '../src/taberna.js'
import {abrirGLB} from '../src/face-glb.js'
import {contraste11,compararPasos11,perfilPaso11,huesos11} from '../src/contraste11.js'
import patron from '../data/contraste11.json' with {type:'json'}

function pose(f){
 const p={Hips:new Vector3(0,1,.1*f),Neck:new Vector3(0,1.5,.1*f+.1)}
 for(const l of ['Left','Right']){
  const signo=l==='Left'?1:-1,z=signo*Math.cos(f*Math.PI/3)*.1
  const colocar=(n,x,y,a)=>p[l+n]=new Vector3(signo*x,y,.1*f+a)
  colocar('UpLeg',.1,1,0)
  colocar('Leg',.1,.55,.08+z)
  colocar('Foot',.1,.1,.02+z)
  colocar('Arm',.2,1.4,0)
  colocar('ForeArm',.2,1.1,-.05-z)
  colocar('Hand',.2,1,.2-z)
 }
 return p
}

function escena(giro=0){
 const {acabado,caja,glb}=taller('Contraste','Prueba')
 caja(acabado('Gris',.5),'#999999',0,1,0,.4,.5,.5)
 const {doc,atributo,cerrar}=abrirGLB(glb())
 const raiz=pose(0),joints=[],inv=[]
 const padres={Neck:'Hips'}
 for(const l of ['Left','Right']){
  for(const [h,p] of [['Hand','ForeArm'],['ForeArm','Arm'],['Foot','Leg'],['Leg','UpLeg']])padres[l+h]=l+p
 }
 for(const n of huesos11){
  const pos=raiz[n],t=n==='Hips'?pos:pos.clone().sub(raiz[padres[n]??'Hips'])
  joints.push(doc.nodes.push({name:n,translation:t.toArray()})-1)
  inv.push(...new Matrix4().makeTranslation(pos).invert().toArray())
 }
 doc.scenes[0].nodes.push(joints[0])
 for(let i=1;i<joints.length;i++){
  const n=padres[huesos11[i]]??'Hips'
  const nodo=doc.nodes[joints[huesos11.indexOf(n)]]
  nodo.children??=[]
  nodo.children.push(joints[i])
 }
 doc.nodes[0].skin=0
 doc.skins=[{joints,inverseBindMatrices:atributo(Float32Array.from(inv),'MAT4')}]
 const a=doc.meshes[0].primitives[0].attributes,n=doc.accessors[a.POSITION].count
 a.JOINTS_0=atributo(new Uint16Array(n*4),'VEC4')
 a.WEIGHTS_0=atributo(Float32Array.from(Array(n).fill([1,0,0,0]).flat()),'VEC4')
 const frames=84,fps=24,claves=Array.from({length:frames+1},(_,i)=>i)
 const input=atributo(Float32Array.from(claves.map(i=>i/fps)),'SCALAR')
 const camino=atributo(Float32Array.from(claves.flatMap(i=>pose(i).Hips.toArray())),'VEC3')
 const giros=atributo(Float32Array.from(claves.flatMap(()=>[Math.sin(giro/2),0,0,Math.cos(giro/2)])),'VEC4')
 const codo=joints[huesos11.indexOf('LeftForeArm')]
 doc.animations=[{name:'parkour',samplers:[camino,giros].map(output=>({input,output})),channels:[
  {sampler:0,target:{node:joints[0],path:'translation'}},
  {sampler:1,target:{node:codo,path:'rotation'}}
 ]}]
 const apoyos=Array.from({length:28},(_,i)=>({inicio:i*3,fin:i*3+2,lado:i%2?'Right':'Left'}))
 return [cerrar(),{frames,fps,apoyos}]
}

test('El mismo perfil tiene coste cero y un error de rodilla se mide en grados',()=>{
 assert.equal(patron.fuente,'CMU 16_55')
 assert.equal(patron.pasos.length,3)
 assert.equal(compararPasos11([patron.perfil]).coste,0)
 const p=structuredClone(patron.perfil)
 p.rodilla=p.rodilla.map(x=>x+25)
 const z=compararPasos11([p])
 assert.ok(Math.abs(z.errorRMS.rodilla-25)<1e-8)
 assert.ok(Math.abs(z.coste-1/Math.sqrt(7))<1e-8)
 p.codo[2]=NaN
 assert.throws(()=>compararPasos11([p]),/perfil incompatible/)
})

test('El perfil permanece al desplazar, escalar y girar el mundo alrededor de Y',()=>{
 const cambiar=f=>{
  const p=pose(f)
  for(const v of Object.values(p))v.multiplyScalar(1.7).applyAxisAngle(new Vector3(0,1,0),1.2).addScalar(3)
  return p
 }
 const a=perfilPaso11(pose,0,3,'Left'),b=perfilPaso11(cambiar,0,3,'Left')
 for(const k in a)assert.ok(a[k].every((x,i)=>Math.abs(x-b[k][i])<1e-7),k)
 const derecha=perfilPaso11(pose,0,3,'Right')
 assert.equal(a.muslo[0],derecha.muslo[1])
 assert.throws(()=>perfilPaso11(()=>pose(0),0,3,'Left'),/avance nulo/)
})

test('El giro de un codo en los bytes del GLB cambia su error sin cambiar el de rodilla',()=>{
 const [bytes,r]=escena()
 const original=structuredClone(r),a=contraste11(bytes,r)
 assert.deepEqual(r,original)
 assert.equal(a.pasos.length,10)
 assert.ok(a.coste>0&&Number.isFinite(a.coste))
 const b=contraste11(...escena(1.35))
 assert.ok(Math.abs(a.errorRMS.codo-b.errorRMS.codo)>5)
 assert.equal(a.errorRMS.rodilla,b.errorRMS.rodilla)
 assert.deepEqual(a,contraste11(bytes,{...r,apoyos:r.apoyos.slice().reverse()}))
 r.apoyos[1].lado='Left'
 assert.throws(()=>contraste11(bytes,r),/apoyo incompatible/)
 assert.throws(()=>contraste11(bytes,{...r,apoyos:[]}),/28 apoyos/)
 assert.throws(()=>contraste11(bytes,{...r,fps:0}),/reloj/)
})
