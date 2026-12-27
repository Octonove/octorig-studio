// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {depurarCosturas,centrarCuencas} from '../src/face-adaptive.js'
import {variable} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'

const ojo=()=>({center:[0,0,.25],width:.59,height:.52,evidence:{semantic:'sclera'}})
const surco=()=>({center:[.01,-.39,.25],width:1,height:.14,evidence:{semantic:'groove',contrast:.45}})
test('el filtro orbital conserva cavidades independientes y bocas radiales',()=>{
  const radial={...surco(),kind:'radial'}
  const profunda={...surco(),center:[0,-.39,1.22]}
  const clara={...surco(),evidence:{semantic:'groove',contrast:.98,bothBanks:true}}
  const a={eyes:[ojo()],mouths:[surco(),radial,profunda,clara,{...surco(),center:[0,.01,.25]}]}
  assert.equal(depurarCosturas(a).length,2)
  assert.deepEqual(a.mouths,[radial,profunda,clara])
  assert.equal(depurarCosturas(a).length,0)
})
test('un testigo con comisuras solo puede corregir una órbita y debe mostrar esclerótica',()=>{
  const p={...ojo(),confidence:.92,evidence:{semantic:'canthi',sideWhite:.18}}
  const a={method:'bilateral',eyes:[1,-1].map(s=>({...ojo(),center:[s*.08,.14,.25]})),
    audit:{contraste:{eyes:[p]}}}
  assert.deepEqual(centrarCuencas(a),[])
  p.evidence.sideWhite=.89
  assert.equal(centrarCuencas(a).length,1)
  assert.deepEqual(a.eyes[0].center,p.center)
  assert.equal(a.eyes[1].center[1],.14)
})

// El volumen independiente mide 1 × 0,66. La observación del iris mide solo 0,59 × 0,52.
function datos(iris=true){
  const pos=[],tri=[],color=[],normal=[]
  const punto=(x,y,z,n,c)=>{
    pos.push(x,y,z);normal.push(...n);color.push(...c)
  }
  for(const y of [-2,1.3])for(const x of [-2,2])punto(x,y,.12,[0,0,1],[.12,.52,.33])
  tri.push(0,1,2,2,1,3)
  for(let j=0;j<=32;j++)for(let i=0;i<48;i++){
    const u=i*Math.PI/24,v=j*Math.PI/32
    const n=[Math.cos(u)*Math.sin(v),Math.sin(u)*Math.sin(v),Math.cos(v)]
    punto(n[0]*.50,n[1]*.33,n[2]*.25,n,iris&&n[2]>.77?[.02,.01,.08]:[.86,.89,.92])
    const k=4+48*j+i,l=i===47?k-47:k+1
    if(j)tri.push(k-48,k,l-48,k,l,l-48)
  }
  return {pos,tri,color,normal,stride:3}
}

function empaquetar({pos,normal,color,tri}){
  const doc={asset:{version:'2.0'},nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(doc),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0]
  for(const [k,v] of [['POSITION',pos],['NORMAL',normal],['COLOR_0',color]])
    p.attributes[k]=io.atributo(new Float32Array(v),'VEC3',{rango:k==='POSITION'})
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  return io.cerrar()
}

test('cierre de un ojo elipsoidal más ancho que el iris y validación de toda la isla',()=>{
  const a={method:'variable',eyes:[ojo()],mouths:[{center:[0,-1.34,.12],width:.65,height:.3,kind:'radial'}]}
  const {bytes,report}=variable(empaquetar(datos()),a,{fps:24,cues:{mouthCues:[{start:0,end:1.75,value:'D'}]}})
  const [o]=report.orbits
  assert.equal(o.mode,'detached-lids')
  const base=auditarOjos(bytes,a)
  assert.deepEqual(base.issues,[])
  assert.equal(base.eyes[0].sclera.views.length,5)
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0],pos=leer(p.attributes.POSITION,'VEC3')
  for(const t of p.targets){
    const {sparse:r}=doc.accessors[t.POSITION]
    if(!r)continue
    const base=bytes.byteOffset+28+bytes.readUInt32LE(12)
    const inicio=q=>base+(doc.bufferViews[q.bufferView].byteOffset??0)+(q.byteOffset??0)
    assert.equal(r.indices.componentType,5125)
    const ids=new Uint32Array(bytes.buffer,inicio(r.indices),r.count)
    const cambio=new Float32Array(bytes.buffer,inicio(r.values),3*r.count)
    for(const [j,i] of ids.entries())if(i>=o.first&&i<o.first+o.count&&Math.abs(pos[3*i])>.31)
      cambio.fill(0,3*j,3*j+3)
  }
  const fallo=auditarOjos(bytes,a)
  assert.deepEqual(fallo.rejectedEyes,[1])
  assert.ok(fallo.eyes[0].sclera.views.some(v=>v.residual>.025))
})
