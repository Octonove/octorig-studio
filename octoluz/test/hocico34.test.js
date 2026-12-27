// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {abrirGLB} from '../src/face-glb.js'
import {hocico34} from '../src/hocico34.js'
import {rostro34,remodelar34} from '../src/remodelado34.js'

test('Abstención sin una anatomía inequívoca',()=>{
 const b=Buffer.from('original')
 for(const perfil of ['bipedo','cuadrupedo']){
  for(const mouths of [[],[{},{}]]){
   const report={perfil,cara:{anatomy:{mouths}}}
   assert.equal(hocico34(b,report),b)
   assert.equal(rostro34(b,report),b)
  }
 }
 assert.equal(hocico34(b,{perfil:'bipedo',cara:{anatomy:{mouths:[{}]}}}),b)
})
for(const i of [3,4]){
 const dir=new URL('../../../../work/v34/base-es/',import.meta.url)
 const tomar=n=>new URL(n,dir)
 test('Subdivisión, pesos y continuidad en cuadrúpedo '+i,{skip:!existsSync(tomar('assets/toma'+i+'.glb'))},()=>{
  const b=readFileSync(tomar('assets/toma'+i+'.glb')),copia=Buffer.from(b)
  const {report}=JSON.parse(readFileSync(tomar('datos/'+i+'.json')))
  const previo=abrirGLB(rostro34(b,report,false)).doc.meshes[0]
  assert.equal(previo.extras.hocico34,undefined)
  const {bytes,remodelado}=remodelar34(b,report)
  assert.ok(b.equals(copia))
  assert.ok(remodelado.boca.nuevos>0)
  assert.ok(remodelar34(bytes,report).bytes.equals(bytes))
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0],[p,q]=m.primitives
  assert.deepEqual(m.extras.targetNames,previo.extras.targetNames)
  const pos=leer(p.attributes.POSITION,'VEC3'),n=pos.length/3,indices=leer(p.indices,'SCALAR',[5125])
  const pesos=leer(p.attributes.WEIGHTS_0,'VEC4')
  assert.ok(indices.every(x=>x<n))
  const usados=new Set(indices)
  for(let j=n-remodelado.boca.nuevos;j<n;j++){
   assert.ok(usados.has(j))
   assert.ok(Math.abs(pesos.slice(j*4,j*4+4).reduce((a,b)=>a+b,0)-1)<1e-5)
  }
  for(const t of p.targets)assert.equal(doc.accessors[t.POSITION].count,n)
  if(i===3){assert.equal(remodelado.boca.metodo,'ramas articuladas');return}
  const borde=q.extras.anclajes.filter(a=>a[2]===1)
  assert.equal(borde.length,remodelado.boca.uniones)
  for(const [k,d] of [['POSITION',3],['JOINTS_0',4],['WEIGHTS_0',4]]){
   const [exterior,interior]=[p,q].map(s=>leer(s.attributes[k],'VEC'+d,[5121,5123,5126]))
   for(const [a,u] of borde)assert.deepEqual(interior.slice(a*d,a*d+d),exterior.slice(u*d,u*d+d))
  }
 })
}
