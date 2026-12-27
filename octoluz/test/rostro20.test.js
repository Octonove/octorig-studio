// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {variable} from '../src/face-variable.js'
import {recorteSuperior} from '../src/eye-layers.js'
import {mandibula,labios,construirBoca} from '../src/oral-tejido.js'

const boca={center:[0,0,0],width:1,height:.2,gap:0,kind:'lips'}
function rejilla(relieve=()=>0){
  const pos=[],tri=[],juntas=[],pesos=[]
  for(let j=0;j<32;j++)for(let i=0;i<33;i++){
    const x=(i-16)/16,y=(j-15.5)/16,k=pos.length/3
    pos.push(x,y,relieve(x,y))
    juntas.push(0,0,0,0);pesos.push(1,0,0,0)
    if(i&&j)tri.push(k-34,k-33,k-1,k-1,k-33,k)
  }
  return {pos,tri,juntas,pesos}
}
function entrada(){
  const {pos,tri,juntas,pesos}=rejilla((x,y)=>-.15*x*x)
  const doc={asset:{version:'2.0'},nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(doc),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0]
  p.attributes.POSITION=io.atributo(new Float32Array(pos),'VEC3',{rango:true})
  p.attributes.JOINTS_0=io.atributo(new Uint16Array(juntas),'VEC4')
  p.attributes.WEIGHTS_0=io.atributo(new Float32Array(pesos),'VEC4')
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  return io.cerrar()
}
const cues={mouthCues:['A','D','H','F','X'].map((value,j)=>({start:j/4,end:(j+1)/4,value})),energy:Array(30).fill(.94)}
const anatomia={eyes:[],mouths:[boca],oralOnly:true}

test('la trayectoria de la mandíbula conserva el radio hasta el punto medio',()=>{
  const p=[.1,-.38,-.09],[fin,medio]=mandibula(boca,p,1)
  const radio=q=>Math.hypot(q[1]-.41,q[2]+1.12)
  for(const t of [0,.5,1]){
    const q=p.map((v,k)=>v+fin[k]*t+4*t*(1-t)*medio[k])
    assert.ok(Math.abs(radio(q)-radio(p))<1e-10)
    if(t)assert.ok(q[1]<p[1]&&q[2]<p[2])
  }
  assert.ok(labios(boca,[0,0,0],1,1)[0][1]>0)
  assert.ok(labios(boca,[0,0,0],-1,1)[0][1]<0)
  // El redondeo anticipado no separa ni cruza un cierre bilabial.
  for(const x of [-.4,-.17,0,.14,.4])
    assert.deepEqual(labios(boca,[x,0,0],1,1)[1],labios(boca,[x,0,0],-1,1)[1])
  assert.deepEqual(labios(boca,[.57,0,0],-1,1)[0].map(Math.abs),[0,0,0])
})

test('dos arcadas y lengua con profundidad, cierre bilabial, vocal, lateral y silencio',()=>{
  const original=entrada()
  const {bytes,report}=variable(original,anatomia,{fps:24,cues})
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0],q=m.primitives[1]
  assert.equal(q.targets.length,m.weights.length)
  const a=report.oral[0]
  assert.equal(a.dientes,12)
  assert.equal(a.arcadas.length,2)
  const p=leer(q.attributes.POSITION,'VEC3')
  const comprobar=(rango,k,condicion)=>{
    const [inicio,n]=rango
    assert.ok(n>12&&3*(inicio+n)<=p.length)
    for(let i=inicio;i<inicio+n;i++)assert.ok(condicion(p[3*i+k]))
  }
  comprobar(a.arcadas[0],1,v=>v>0)
  comprobar(a.arcadas[1],1,v=>v<0)
  comprobar(a.lengua,2,v=>v<-.17)
  const sampler=doc.animations[0].samplers.at(-1),v=leer(sampler.output,'SCALAR')
  const valor=(f,n)=>v[f*m.weights.length+m.extras.targetNames.indexOf(n)]
  assert.equal(valor(3,'Apertura1'),0)
  assert.ok(valor(9,'Apertura1')>.8)
  assert.ok(valor(15,'Lengua1')>.8)
  const t=valor(15,'Apertura1')
  assert.ok(Math.abs(valor(15,'ArcoMandibula1')-4*t*(1-t))<1e-6)
  assert.ok(valor(21,'Redondeo1')>.95)
  assert.equal(valor(27,'Apertura1'),0)
  assert.equal(valor(27,'Lengua1'),0)
  assert.equal(doc.accessors[q.targets[m.extras.targetNames.indexOf('Lengua1')].POSITION].sparse.count>20,true)
  assert.deepEqual(bytes,variable(original,anatomia,{fps:24,cues}).bytes)
  assert.throws(()=>variable(original,anatomia,{fps:24,cues,ajusteFacial:{apertura:4}}),/rango/)
})

test('si falta el centro de la costura no aparecen dientes o lengua sin soporte',()=>{
  const datos={POSITION:{a:[-.49,0,0,-.49,0,0,-.39,0,0,-.39,0,0]}}
  const interior={xyz:[],tri:[],norm:[],color:[],delta:[new Map(),new Map()]}
  const {info}=construirBoca({datos,bordes:[[[0,1],[2,3]]],m:boca,formas:[new Map(),new Map()],j:0,interior,apertura:1})
  assert.equal(info.dientes,0)
  assert.equal(info.lengua,undefined)
  assert.ok(interior.tri.length>0)
})

test('un relieve oblicuo genera una máscara parcial, una superficie plana no',()=>{
  const medir=relieve=>{
    const {pos,tri}=rejilla(relieve)
    return recorteSuperior(pos,tri,pos.length/3,{x:0,y:0,z:0,w:1,h:.7})
  }
  assert.equal(medir(()=>0),null)
  const pliegue=medir((x,y)=>Math.min(.46,Math.max(0,2.1*(y+.71*x-.085))))
  assert.ok(pliegue.superpuestos.size>4)
  assert.ok(pliegue.leer(.25)<pliegue.leer(-.25))
})
