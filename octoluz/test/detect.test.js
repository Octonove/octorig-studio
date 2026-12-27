// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {detectFace} from '../src/face-detect.js'
import {rigFace} from '../src/face.js'
import {audit} from '../src/octo.js'

// Superficie sintética con relieve y color de vértice, sin imagen ni UV.
// El resto del cuerpo solo sirve para establecer la escala de la figura.
function modelo(scale,dx=0,flat=false){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'Piel',skin:0,mesh:0},{name:'Head',translation:[dx,1.55*scale,0]}],
    skins:[{joints:[1]}],meshes:[{primitives:[{attributes:{}}]}],buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const text=JSON.stringify(doc),json=Buffer.from(text.padEnd(Math.ceil(text.length/4)*4))
  const n=(...v)=>Buffer.from(new Uint32Array(v).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),n(2,28+json.length,json.length),Buffer.from('JSON'),json,n(0,0x004e4942)]))
  io.doc.skins[0].inverseBindMatrices=io.atributo(new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,-dx,-1.55*scale,0,1]),'MAT4')
  const p=io.doc.meshes[0].primitives[0],xyz=[],rgb=[],normal=[],joints=[],weights=[],tri=[]
  const gauss=(x,y)=>Math.exp(-x*x-y*y)
  const steps=90
  for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
    const x=(i-45)*.003,y=(j-45)*.003
    const nose=gauss(x/.019,y/.021),eye=gauss((Math.abs(x)-.038)/.014,(y-.042)/.009)
    const lip=gauss(x/.032,(y+.033)/.0035)
    const z=flat?0:.1-3*x*x-y*y+.027*nose-.008*eye-.005*lip
    xyz.push(dx+scale*x,j===0?0:scale*(1.63+y),scale*z)
    const k=flat?1:Math.max(.015,1-1.6*eye-2*lip)
    rgb.push(.71*k,.44*k,.32*k);normal.push(0,0,1);joints.push(0,0,0,0);weights.push(1,0,0,0)
    const v=j*(steps+1)+i
    if(i&&j)tri.push(v-steps-2,v-steps-1,v,v-steps-2,v,v-1)
  }
  for(const [name,v,type] of [['POSITION',xyz,'VEC3'],['NORMAL',normal,'VEC3'],['COLOR_0',rgb,'VEC3'],['WEIGHTS_0',weights,'VEC4']])
    p.attributes[name]=io.atributo(new Float32Array(v),type,{rango:name==='POSITION'})
  p.attributes.JOINTS_0=io.atributo(new Uint16Array(joints),'VEC4')
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  return io.cerrar()
}
test('autodetección sobre colores de vértice sin UV a dos escalas y con traslación',async()=>{
  for(const [scale,x] of [[1,0],[.35,-.18]]){
    const b=modelo(scale,x),original=Buffer.from(b)
    const {result,image}=detectFace(b,{image:true})
    assert.equal(result.ok,true,JSON.stringify(result))
    assert.equal(result.texture,false)
    assert.equal(result.vertexColors,true)
    assert.equal(image.toString('ascii',1,4),'PNG')
    const {eye,mouth}=result.profile
    assert(Math.abs(eye[0]-x-.038*scale)<.012*scale&&Math.abs(eye[1]-1.672*scale)<.009*scale,eye)
    assert(Math.abs(mouth[0]-x)<.008*scale&&Math.abs(mouth[1]-1.597*scale)<.006*scale,mouth)
    const {bytes,report}=await rigFace(b,{profile:'auto',cues:{mouthCues:[{start:0,end:1,value:'D'}]}})
    assert.deepEqual(report.profile,result.profile)
    assert.equal(report.controls.length,11)
    assert.equal(audit(bytes).valid,true)
    assert.deepEqual(b,original)
  }
})
test('la segunda búsqueda reconoce la cara pintada sin nariz prominente a distinta escala',async()=>{
  for(const [scale,x] of [[1,0],[.45,.07]]){
    const modeloPlano=modelo(scale,x)
    const io=abrirGLB(modeloPlano)
    const pos=io.leer(io.doc.meshes[0].primitives[0].attributes.POSITION,'VEC3')
    for(let i=2;i<pos.length;i+=3)pos[i]=.1*scale
    const {result}=detectFace(modeloPlano)
    assert.equal(result.ok,true,JSON.stringify(result))
    assert.equal(result.strategy,'bilateral')
    assert(Math.abs(result.profile.mouth[1]-1.597*scale)<.006*scale)
    assert(Math.abs(result.profile.eye[1]-1.672*scale)<.009*scale)
    assert.equal(result.profile.eyes,'preserve')
    const {report,bytes}=await rigFace(modeloPlano,{profile:'auto',cues:{mouthCues:[{start:0,end:.25,value:'X'},{start:.25,end:.5,value:'D'}]}})
    assert(report.verticesMandibula>0&&report.aperturaNueva)
    assert(audit(bytes).valid)
  }
})
test('la guía en píxeles exige la misma proyección y comprueba la profundidad',async()=>{
  const b=modelo(1),{result}=detectFace(b)
  const guide={viewId:result.view.id,eye:[500,144,90,44],mouth:[400,333,155,2]}
  const {result:r,image}=detectFace(b,{image:true,guide})
  assert.equal(r.method,'guided')
  assert.equal(r.confidence,null)
  assert.equal(image.readUInt32BE(16),r.view.width)
  assert(Math.abs(r.profile.mouth[1]-1.597)<.01)
  assert.throws(()=>detectFace(modelo(.4),{guide}),/no pertenece/)
  assert.throws(()=>detectFace(b,{guide:{...guide,mouth:[12,400,175,0]}}),/superficie/)
  const {report}=await rigFace(b,{profile:'auto',guide,cues:{mouthCues:[{start:0,end:1,value:'D'}]}})
  assert.equal(report.detection.method,'guided')
  assert.equal(report.controls.length,11)
})

test('un plano sin rasgos no genera un rostro',async()=>{
  const b=modelo(1,0,true),{result}=detectFace(b)
  assert.equal(result.ok,false)
  assert(!result.profile)
  await assert.rejects(rigFace(b,{profile:'auto'}),/cara frontal/)
})
