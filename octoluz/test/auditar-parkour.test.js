// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {auditarParkour} from '../src/auditar-parkour.js'

// GLB mínimo de tres articulaciones. La mano apoya en el techo de la
// caja y el pie queda en tierra detrás del obstáculo.
function escena({mano=0,subir=0,rotar=false,cruzar=false,forma=false,movil=0}={}){
 const vistas=[],accesos=[],bloques=[]
 let offset=0
 function attr(tipo,datos){
  const n={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[tipo]
  const t=datos instanceof Uint16Array?5123:5126
  const buffer=Buffer.from((t===5126?new Float32Array(datos):datos).buffer)
  bloques.push(buffer)
  const bufferView=vistas.push({buffer:0,byteOffset:offset,byteLength:buffer.length})-1
  offset+=buffer.length
  if(offset%4){bloques.push(Buffer.alloc(4-offset%4));offset+=4-offset%4}
  return accesos.push({bufferView,type:tipo,count:datos.length/n,componentType:t})-1
 }
 const claves=Array.from({length:7},(_,i)=>i),camino=k=>[k*mano,0,0]
 const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
 const inv=attr('MAT4',[...I,...I,...I]),tiempo=attr('SCALAR',claves.map(i=>i/24))
 const x=rotar?.12:.25
 const extra=cruzar?[-.4,.8,-.4,.4,.8,-.4,0,.8,.4]:[x,.8,0,x+.001,.8,0,x,.805,0]
 const p=attr('VEC3',[0,1,0,.02,1,0,0,1,.02,0,0,.3,.1,0,.3,0,0,.4,...extra])
 const j=attr('VEC4',new Uint16Array(Array.from({length:9},(_,i)=>[Math.floor(i/3),0,0,0]).flat()))
 const w=attr('VEC4',Array(9).fill([1,0,0,0]).flat())
 const tri=attr('SCALAR',new Uint16Array([0,1,2,3,4,5,6,7,8]))
 const h=attr('VEC3',claves.flatMap(camino)),pie=attr('VEC3',claves.flatMap(i=>[0,i===5?subir:0,0]))
 const r=attr('VEC4',claves.flatMap(i=>i>=2&&rotar?[0,Math.SQRT1_2,0,Math.SQRT1_2]:[0,0,0,1]))
 const delta=attr('VEC3',[...Array(3).fill([0,.021,0]).flat(),...Array(18).fill(0)])
 const pesos=attr('SCALAR',claves.map(i=>forma&&i===2?1:0))
 const datos={asset:{version:'2.0'},buffers:[{byteLength:offset}],bufferViews:vistas,accessors:accesos,
  nodes:[{mesh:0,skin:0},{name:'RightHand'},{name:'LeftFoot'},{name:'Chest'}],
  skins:[{joints:[1,2,3],inverseBindMatrices:inv}],
  meshes:[{weights:[0],primitives:[{attributes:{POSITION:p,JOINTS_0:j,WEIGHTS_0:w},indices:tri,targets:[{POSITION:delta}]}]}],
  animations:[{name:'parkour',samplers:[h,pie,r,pesos].map(output=>({input:tiempo,output})),channels:[
   {target:{node:1,path:'translation'},sampler:0},{target:{node:2,path:'translation'},sampler:1},
   {target:{node:3,path:'rotation'},sampler:2},{target:{node:0,path:'weights'},sampler:3}]}]}
 const hjson=Buffer.from(JSON.stringify(datos)),l=(hjson.length+3)&~3
 const bytes=Buffer.alloc(28+l+offset,32)
 bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);bytes.writeUInt32LE(l,12);bytes.write('JSON',16)
 hjson.copy(bytes,20);bytes.writeUInt32LE(offset,20+l);bytes.writeUInt32LE(0x004e4942,24+l);Buffer.concat(bloques).copy(bytes,28+l)
 const plan={frames:6,muro:{min:[-.1,0,-.1],max:[.1,1,.1],desplazamientos:claves.map(i=>[movil*i,0,0])}}
 const informe={contacto:{inicio:1,fin:4,lado:'Right',vertice:0,objetivo:[0,1,0]},apoyos:[{lado:'Left',inicio:4,fin:7}]}
 return {bytes,plan,informe}
}
function controlar(op){
 const {bytes,plan,informe}=escena(op)
 return auditarParkour(bytes,plan,informe)
}
test('Ancla en una caja móvil frente a mano congelada en el mundo',()=>{
 const buena=controlar({mano:.01,movil:.01}),mala=controlar({movil:.01})
 assert.equal(buena.mano.muestras,5)
 assert.equal(buena.muestras,13)
 assert.ok(buena.mano.errorObjetivoMm<.001&&buena.mano.derivaMm<.001)
 assert.equal(buena.muro.penetracionMm,0)
 assert.ok(mala.mano.derivaMm>19.99&&mala.mano.errorObjetivoMm>29.99)
 assert.ok(mala.avisos.some(x=>x.startsWith('Deriva tangencial de mano')))
})
test('El clip exportado determina el contacto aunque el informe indique reposo',()=>{
 const r=controlar({forma:true,subir:.011})
 assert.ok(r.mano.separacionMm>20.99&&r.mano.separacionMm<21.01)
 assert.equal(r.mano.separacionMmFrame,2)
 assert.equal(r.pies[0].separacionMmFrame,5)
 assert.ok(r.pies[0].separacionMm>10.9)
 assert.ok(controlar({subir:-.015}).suelo.penetracionMm>14.9)
})
test('Triángulo que cruza por dentro sin ninguno de sus vértices en el muro',()=>{
 const r=controlar({cruzar:true})
 assert.ok(r.muro.penetracionMm>99.9)
 assert.equal(r.muro.cara,2)
 assert.equal(r.muro.vertice,null)
})
test('La orientación interpolada descubre un cruce ausente en las claves',()=>{
 const r=controlar({rotar:true})
 assert.equal(r.muro.penetracionMmFrame,1.5)
 assert.equal(r.muro.muestrasConCruce,1)
 assert.ok(r.muro.penetracionMm>15)
})
test('Un apoyo fijo y correcto no demuestra que se haya saltado',()=>{
 const r=controlar({})
 assert.ok(r.mano.separacionMm<.001)
 assert.equal(r.muro.penetracionMm,0)
 assert.equal(r.paso[0].muestrasSobreCaja,0)
 assert.ok(r.avisos.some(x=>x.startsWith('Paso del pie izquierdo')))
})
test('Rechazo de cajas inválidas, reloj incoherente y apoyo fuera de clip',()=>{
 const {bytes,plan,informe}=escena()
 assert.throws(()=>auditarParkour(bytes,{...plan,frames:7},informe))
 assert.throws(()=>auditarParkour(bytes,{...plan,muro:{min:[1,2,3],max:[1,2,3]}},informe),/Caja/)
 assert.throws(()=>auditarParkour(bytes,plan,{...informe,apoyos:[{inicio:6,fin:8}]}),/Faltan ventanas/)
})

