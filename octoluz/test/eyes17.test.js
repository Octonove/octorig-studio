// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {completarOjos,islas} from '../src/eye-refine.js'
import {protegerRaiz} from '../src/eye-clearance.js'
import {variable} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'

function datos(iris=true){
  const pos=[],tri=[],color=[],normal=[]
  const punto=(x,y,z,n,c)=>{
    pos.push(x,y,z);normal.push(...n);color.push(...c)
  }
  for(const y of [-2,1.3])for(const x of [-2,2])punto(x,y,-.33,[0,0,1],[.12,.52,.33])
  tri.push(0,1,2,2,1,3)
  for(let j=0;j<=32;j++)for(let i=0;i<48;i++){
    const u=i*Math.PI/24,v=j*Math.PI/32
    const n=[Math.cos(u)*Math.sin(v),Math.sin(u)*Math.sin(v),Math.cos(v)]
    punto(...n.map(x=>.5*x),n,iris&&n[2]>.77?[.02,.01,.08]:[.86,.89,.92])
    const k=4+48*j+i,l=i===47?k-47:k+1
    if(j)tri.push(k-48,k,l-48,k,l,l-48)
  }
  return {pos,tri,color,normal,stride:3}
}

function informe(){
  const boca={center:[0,-1.34,-.33],width:.65,height:.3,kind:'radial'}
  const previo={center:[-1.42,.3,.3],width:.64,height:.53,evidence:{semantic:'sclera'}}
  const pico={center:[.025,.012,.498],width:.85,height:.9,confidence:.85,votes:4,semanticScore:.91}
  return {method:'variable',eyes:[previo],mouths:[boca],audit:{
    contexto:{personaje:.88},objeto:{veto:false},primario:{eyes:[previo]},
    testigo:{eyes:[pico]},contraste:{pares:[]}}}
}

test('la recuperación exige un globo contrastado y un máximo propio, sin simetría',()=>{
  const g=datos(),a=informe()
  const r=completarOjos(g,a)
  assert.equal(r.accepted.length,1)
  assert.ok(r.accepted[0].contrast>100)
  assert.deepEqual(a.eyes[1].center,[0,0,.5])
  assert.equal(a.eyes[1].evidence.semantic,'globe')
  assert.equal(completarOjos(g,a).accepted.length,0)
  assert.equal(a.eyes.length,2)
  // Una costura de material geométricamente coincidente conserva la isla.
  const previas=islas(g)
  const k=g.tri[6]
  g.tri[6]=g.pos.length/3
  g.pos.push(...g.pos.slice(3*k,3*k+3))
  assert.deepEqual(islas(g),previas)
})
test('un objeto, una mancha sin relieve, un globo sin iris y un máximo oculto no añaden órganos',()=>{
  const plano=datos()
  for(let i=14;i<plano.pos.length;i+=3)plano.pos[i]=.5
  for(const caso of ['objeto','plano','blanco','oculto','sin-boca']){
    const a=informe()
    if(caso==='objeto')a.audit.objeto.veto=true
    if(caso==='oculto')a.audit.testigo.eyes[0].center[2]=-1
    if(caso==='sin-boca')a.mouths=[]
    assert.equal(completarOjos(caso==='plano'?plano:datos(caso!=='blanco'),a).accepted.length,0,caso)
    assert.equal(a.eyes.length,1)
  }
})
test('el cálculo exacto de la raíz encuentra una cresta estrecha entre dos muestras',()=>{
  const rayos=[[0,0],[1,0],[0,1]].map(([u,v])=>({u,v,hit:{d:0},margen:.002}))
  const caras=[{x0:.109,x1:.116,y0:-.01,y1:.01,ax:.109,ay:-.01,u:.007,v:0,s:0,t:.02,
    det:.00014,a:0,b:1,c:2}]
  const pos=[.109,-.01,.012,.116,-.01,.012,.109,.01,.012]
  const r=protegerRaiz(rayos,1,caras,pos,1)
  assert.equal(r.adjustments,1)
  assert.ok(rayos[0].margen>=.014&&rayos[1].margen>=.014)
  assert.equal(rayos[2].margen,.002)
})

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
test('una alteración exclusiva de color se rechaza desde cinco vistas sin cruces geométricos',()=>{
  const g=datos(),a=informe()
  completarOjos(g,a);a.eyes.shift()
  const {bytes,report}=variable(empaquetar(g),a,{fps:24,cues:{mouthCues:[{start:0,end:1.75,value:'D'}]}})
  const [o]=report.orbits
  assert.ok(o.material.rgb[1]>o.material.rgb[0]+50)
  const base=auditarOjos(bytes,a)
  assert.deepEqual(base.issues,[])
  assert.equal(base.eyes[0].material.views.length,5)
  const {doc,leer}=abrirGLB(bytes),p=doc.meshes[0].primitives[0],col=leer(p.attributes.COLOR_0,'VEC3')
  for(let i=o.first;i<o.first+o.count;i++)col.set([.03,.01,.05],3*i)
  const fallo=auditarOjos(bytes,a)
  assert.deepEqual(fallo.rejectedEyes,[1])
  assert.deepEqual(fallo.eyes[0].poses,base.eyes[0].poses)
  assert.ok(fallo.issues.some(s=>s.includes('tono')))
  assert.ok(fallo.eyes[0].material.views.every(v=>v.error>60))
})
