// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {variable,canalesAnatomicos} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'

// Piel en rejilla y globo independiente, sin activos de terceros. La rejilla
// se conecta desde varias raíces para exigir el representante final de isla.
function escena(yaw=0,globo=true){
  const doc={asset:{version:'2.0'},nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(doc),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],norm=[],color=[],tri=[],uv=[]
  const c=Math.cos(yaw*Math.PI/180),s=Math.sin(yaw*Math.PI/180)
  const rotar=(x,y,z)=>[x*c+z*s,y,z*c-x*s]
  for(let j=0;j<=96;j++)for(let i=0;i<=72;i++){
    const x=(i-36)/36,y=(j-60)/36
    xyz.push(...rotar(x,y,0))
    norm.push(...rotar(0,0,1));uv.push(i/72,j/96)
    color.push(...(!globo&&Math.hypot(x/.405,y/.316)<1?[.02,.04,.05]:[.5,.19,.16]))
  }
  for(let fase=0;fase<4;fase++)for(let j=1;j<=96;j++)for(let i=1;i<=72;i++){
    if((i%2)+2*(j%2)!==fase)continue
    const k=j*73+i
    tri.push(k-74,k-73,k-1,k-1,k-73,k)
  }
  const primero=xyz.length/3
  if(globo){
    for(let j=0;j<=32;j++)for(let i=0;i<=48;i++){
      const a=i/48*Math.PI*2,b=(j/32-.5)*Math.PI
      const x=Math.cos(a)*Math.cos(b),y=Math.sin(b),z=Math.sin(a)*Math.cos(b)
      xyz.push(...rotar(.41*x,.41*y,.41*z-.21));norm.push(...rotar(x,y,z))
      uv.push(i/48,j/32);color.push(.01,.012,.02)
      const k=primero+j*49+i
      if(i&&j)tri.push(k-50,k-1,k-49,k-1,k,k-49)
    }
  }
  for(const [k,v,t] of [['POSITION',xyz,'VEC3'],['NORMAL',norm,'VEC3'],['COLOR_0',color,'VEC3'],
    ['TEXCOORD_0',uv,'VEC2']])p.attributes[k]=io.atributo(new Float32Array(v),t,{rango:k==='POSITION'})
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  const ojo={center:rotar(0,0,globo?.2:0),width:.81,height:.632,
    evidence:{lateral:yaw!==0,yaw,semantic:globo?'sclera':'drawn'}}
  const boca={center:[0,-1,0],width:1,height:.1,kind:'radial'}
  return {entrada:io.cerrar(),ojo,boca,primero,xyz:Float32Array.from(xyz)}
}
const opciones={fps:24,cues:{mouthCues:[{start:0,end:1.75,value:'D'}]}}

for(const yaw of [-52,52])test('globo lateral preservado, cinco vistas locales y cierre a '+yaw+' grados',()=>{
  const {entrada,ojo,boca,primero,xyz}=escena(yaw)
  const anatomia={eyes:[ojo],mouths:[boca]}
  const {bytes,report}=variable(entrada,anatomia,opciones)
  const [orbita]=report.orbits
  assert.equal(orbita.mode,'rigid-parts',orbita.reason)
  assert.equal(orbita.posterior,null)
  assert.equal(orbita.preserved.vertices,xyz.length/3-primero)
  assert.ok(orbita.collarHeightRatio>0)
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0]
  const posiciones=leer(p.attributes.POSITION,'VEC3')
  assert.deepEqual(posiciones.slice(3*primero,xyz.length),xyz.slice(3*primero))
  const control=auditarOjos(bytes,anatomia).eyes[0]
  assert.equal(control.axisYaw,yaw)
  assert.equal(control.views.length,5)
  const pico=control.poses.findIndex(v=>v.blink===1)
  assert.ok(pico>=0)
  assert.ok(control.views.every(v=>v.samples>=45&&v.residual[pico]<.03))
  assert.deepEqual(control.issues,[])
})

test('ojo cerrado sin control vacío, el ojo dibujado conserva su índice',()=>{
  const {entrada,ojo,boca}=escena(0,false)
  const cerrado={center:[-.88,.65,0],width:.15,height:.07,covered:true,evidence:{semantic:'closed'}}
  const anatomia={eyes:[cerrado,ojo],mouths:[boca]}
  const {bytes,report}=variable(entrada,anatomia,opciones)
  assert.match(report.orbits[0].reason,/cerrado/)
  assert.equal(report.orbits[1].mode,'drawn-cornea')
  assert.deepEqual(report.omittedControls,['Parpadeo1'])
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0]
  assert.ok(m.extras.targetNames.includes('Parpadeo2'))
  assert.ok(!m.extras.targetNames.includes('Parpadeo1'))
  assert.ok(report.affected.every(n=>n>0))
  const w=leer(doc.animations[0].samplers[0].output,'SCALAR')
  assert.equal(w.length,m.weights.length*report.frames)
  const control=auditarOjos(bytes,anatomia)
  assert.ok(control.eyes[0].issues.length>0)
  assert.deepEqual(control.eyes[1].issues,[])
})

test('la actuación oral sin ojos necesita autorización explícita y declara su alcance',()=>{
  const {entrada,boca}=escena(0,false)
  const anatomia={eyes:[],mouths:[boca]}
  assert.throws(()=>canalesAnatomicos(anatomia))
  assert.throws(()=>variable(entrada,{...anatomia,oralOnly:'sí'},opciones))
  const {bytes,report}=variable(entrada,{...anatomia,oralOnly:true},opciones)
  assert.deepEqual(report.controls,['Apertura1','Redondeo1'])
  assert.ok(report.affected.every(n=>n>0))
  assert.deepEqual(auditarOjos(bytes,anatomia).issues,['Sin ojos para evaluar'])
})
