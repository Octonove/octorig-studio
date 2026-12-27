// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {variable,curvaDeContacto} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'

// Superficie única con casquete de color, UV y dos pesos por nodo.
function superficie(){
  const doc={asset:{version:'2.0'},nodes:[{name:'Cuerpo',mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(doc),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],norm=[],color=[],tri=[],uv=[],pesos=[],juntas=[]
  for(let j=0;j<=96;j++)for(let i=0;i<=72;i++){
    const x=(i-36)/36,y=(j-60)/36
    const r=Math.hypot(x/.405,y/.316)
    xyz.push(x,y,.155*Math.max(0,1-r*r))
    norm.push(0,0,1);uv.push(i/72,j/96)
    color.push(...(r<.6?[.02,.04,.05]:r<1?[.93,.89,.84]:[.5,.19,.16]))
    pesos.push(i/72,1-i/72,0,0);juntas.push(1,2,0,0)
    const k=j*73+i
    if(i&&j)tri.push(k-74,k-73,k-1,k-1,k-73,k)
  }
  for(const [k,v,t] of [['POSITION',xyz,'VEC3'],['NORMAL',norm,'VEC3'],['COLOR_0',color,'VEC3'],
    ['TEXCOORD_0',uv,'VEC2'],['WEIGHTS_0',pesos,'VEC4']])p.attributes[k]=io.atributo(new Float32Array(v),t,{rango:k==='POSITION'})
  p.attributes.JOINTS_0=io.atributo(new Uint16Array(juntas),'VEC4')
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  return io.cerrar()
}

const ojo={center:[0,0,.155],width:.81,height:.632}
const boca={center:[0,-1,0],width:1,height:.1,kind:'radial'}
const anatomy={method:'variable',eyes:[ojo],mouths:[boca]}
const cues={mouthCues:[{start:0,end:1.75,value:'D'}]}
const rig=variable(superficie(),anatomy,{cues,fps:24})

test('el arco compensa la interpolación lineal del glTF sin invadir reposo ni cierre',()=>{
  const t=[0,.03,.58,1,.76,.14,0],{pesos,escala}=curvaDeContacto(t)
  assert.ok(pesos.every(x=>x>=0&&x<=1))
  assert.ok([0,3,6].every(i=>pesos[i]<1e-10))
  for(let j=1;j<t.length;j++)for(let k=0;k<=100;k++){
    const u=k/100,s=t[j-1]*(1-u)+t[j]*u
    assert.ok(escala*(pesos[j-1]*(1-u)+pesos[j]*u)>=4*s*(1-s)-.0750001)
  }
  assert.equal(curvaDeContacto([0,1]).sinMargen,1)
})

test('la incisión une el tejido al cuerpo, preserva el iris y completa el volumen posterior',()=>{
  const {doc,leer}=abrirGLB(rig.bytes),m=doc.meshes[0],p=m.primitives[0]
  const [o]=rig.report.orbits
  assert.equal(o.mode,'native-cornea',o.reason)
  assert.ok(o.posterior.count>40&&o.posterior.pole[2]<0)
  assert.equal(m.primitives.length,1)
  const tri=leer(p.indices,'SCALAR',[5125]),uv=leer(p.attributes.TEXCOORD_0,'VEC2')
  const weights=leer(p.attributes.WEIGHTS_0,'VEC4')
  const indices=new Set(tri)
  assert.ok(indices.has(o.first)&&indices.has(o.posterior.first))
  let costuras=0
  for(let i=0;i<tri.length;i+=3){
    const t=tri.subarray(i,i+3)
    if(t.some(x=>x>=o.first)&&t.some(x=>x<o.posterior.first))costuras++
  }
  assert.ok(costuras>=o.anchors)
  for(let i=o.first;i<o.first+o.count;i++){
    assert.ok(Math.abs(weights[4*i]+weights[4*i+1]-1)<1e-6)
    assert.ok(uv[2*i]>.1&&uv[2*i]<.9&&uv[2*i+1]>.1&&uv[2*i+1]<.9)
  }
  const morph=doc.accessors[p.targets[m.extras.targetNames.indexOf('Parpadeo1')].POSITION]
  const inicio=rig.bytes.readUInt32LE(12)+28+doc.bufferViews[morph.sparse.indices.bufferView].byteOffset
  for(let i=0;i<morph.sparse.count;i++)assert.ok(rig.bytes.readUInt32LE(inicio+4*i)>=o.first)
})

test('el diagnóstico mide el cierre del GLB desde ambos lados y en claves intermedias',()=>{
  const r=auditarOjos(rig.bytes,anatomy),o=r.eyes[0]
  assert.doesNotThrow(()=>JSON.stringify(r))
  assert.equal(o.views.length,5)
  assert.ok(o.poses.some(p=>!Number.isInteger(p.frame)))
  const pico=o.poses.findIndex(p=>p.blink===1)
  assert.ok(pico>=0)
  assert.ok(o.views.every(v=>v.samples>50&&v.residual[pico]<.03))
  assert.ok(o.poses.every(p=>!p.truncated&&p.newCrossings===0))
})

test('un GLB con parpadeo anulado no supera el control aunque su informe afirme cierre',()=>{
  const b=Buffer.from(rig.bytes),{doc,leer}=abrirGLB(b),m=doc.meshes[0]
  const w=leer(doc.animations[0].samplers[0].output,'SCALAR')
  for(let i=0;i<w.length;i++)if(i%m.weights.length>=2)w[i]=0
  const r=auditarOjos(b,anatomy)
  assert.ok(r.issues.some(s=>s.includes('cierre completo')))
})

test('el control identifica una penetración introducida en la geometría final del GLB',()=>{
  const b=Buffer.from(rig.bytes),{doc}=abrirGLB(b),m=doc.meshes[0]
  const [p]=m.primitives
  const morph=doc.accessors[p.targets[m.extras.targetNames.indexOf('Parpadeo1')].POSITION]
  const base=b.readUInt32LE(12)+28+doc.bufferViews[morph.sparse.values.bufferView].byteOffset
  for(let i=0;i<morph.sparse.count;i++){
    const offset=base+12*i+8
    b.writeFloatLE(b.readFloatLE(offset)-.12,offset)
  }
  const r=auditarOjos(b,anatomy)
  assert.ok(r.eyes[0].poses.some(p=>p.newCrossings>0))
  assert.ok(r.issues.some(s=>s.includes('intersecciones')))
})

test('una órbita que corta una boca queda sin incisión y con una advertencia explícita',()=>{
  const conflicto={...anatomy,mouths:[{...boca,center:[0,0,.155]}]}
  const {bytes,report}=variable(superficie(),conflicto,{cues,fps:24})
  assert.equal(report.orbits[0].mode,'unresolved')
  const r=auditarOjos(bytes,conflicto)
  assert.ok(r.issues.some(s=>s.includes('costura oral')))
  assert.ok(r.issues.some(s=>s.includes('Sin movimiento')))
})
