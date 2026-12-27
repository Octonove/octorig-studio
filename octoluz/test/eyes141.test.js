// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {variable} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'
import {apoyoOrbital} from '../src/eye-support.js'

// El cuerpo consta de dos caras grandes, sin ningún ciclo recortable en
// torno al iris. La córnea es una esfera independiente de color distinto.
function superficie(){
  const doc={asset:{version:'2.0'},nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(doc),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],norm=[],color=[],tri=[0,1,2,2,1,3]
  for(const y of [-1,1])for(const x of [-1,1]){
    xyz.push(x,y,-.29);norm.push(0,0,1);color.push(.4,.1,.25)
  }
  for(let j=0;j<=32;j++)for(let i=0;i<=48;i++){
    const a=i/48*Math.PI*2,b=(j/32-.5)*Math.PI
    const x=Math.cos(a)*Math.cos(b),y=Math.sin(b),z=Math.sin(a)*Math.cos(b)
    xyz.push(.45*x,.45*y,.45*z-.45);norm.push(x,y,z);color.push(.01,.012,.02)
    const k=4+j*49+i
    if(i&&j)tri.push(k-50,k-1,k-49,k-1,k,k-49)
  }
  for(const [k,v] of [['POSITION',xyz],['NORMAL',norm],['COLOR_0',color]])
    p.attributes[k]=io.atributo(new Float32Array(v),'VEC3',{rango:k==='POSITION'})
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  return {bytes:io.cerrar(),xyz:Float32Array.from(xyz),tri:Uint32Array.from(tri)}
}
const modelo=superficie()
const ojo={center:[0,0,0],width:.9,height:.9,evidence:{semantic:'sclera'}}
const boca={center:[-1,-1,-.29],width:.36,height:.12,kind:'lips'}
const opciones={fps:24,cues:{mouthCues:[{start:0,end:1.75,value:'D'}]}}

test('el apoyo por rayos respeta el cuerpo y el globo sin una frontera cuadrangulada',()=>{
  const anatomia={eyes:[ojo],mouths:[boca]}
  const {bytes,report}=variable(modelo.bytes,anatomia,opciones)
  const [orbita]=report.orbits
  assert.equal(orbita.mode,'projected-tissue',orbita.reason)
  assert.equal(orbita.support.materialHits,orbita.support.rays)
  assert.ok(orbita.support.maxGap<.01)
  assert.equal(orbita.posterior,null)
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0]
  assert.deepEqual(leer(p.attributes.POSITION,'VEC3').slice(0,modelo.xyz.length),modelo.xyz)
  const color=leer(p.attributes.COLOR_0,'VEC3')
  for(let i=orbita.first;i<orbita.first+orbita.anchors;i++)
    assert.ok(Math.abs(color[3*i]-.4)<.00001)
  const control=auditarOjos(bytes,anatomia).eyes[0]
  assert.deepEqual(control.issues,[])
  const pico=control.poses.findIndex(p=>p.blink===1)
  assert.ok(pico>=0&&control.views.length===5&&control.views.every(v=>v.residual[pico]<.03))
})
test('un globo en el vacío o sin profundidad central coherente no genera tejido',()=>{
  const datos={POSITION:{a:modelo.xyz,d:3}}
  const o={x:0,y:0,z:0,w:.9,h:.9,semantic:'sclera'}
  assert.equal(apoyoOrbital(datos,modelo.tri.subarray(6),modelo.xyz.length/3,o),null)
  assert.equal(apoyoOrbital(datos,modelo.tri,modelo.xyz.length/3,{...o,z:3}),null)
})
test('dos detecciones del mismo ojo nunca permiten duplicar su tejido',()=>{
  const {report}=variable(modelo.bytes,{eyes:[ojo,ojo],mouths:[boca]},opciones)
  assert.ok(report.orbits.every(o=>o.mode==='unresolved'&&/superpuestas/.test(o.reason)))
  assert.ok(report.controls.every(k=>!k.startsWith('Parpadeo')))
})
