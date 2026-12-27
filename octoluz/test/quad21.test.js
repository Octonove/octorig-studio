// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,SphereGeometry} from 'three'
import {abrirGLB} from '../src/face-glb.js'
import {makeWriter} from '../src/motion-glb.js'
import {rigCuadrupedo,actuarCuadrupedo,medirCuadrupedo} from '../src/quad.js'

// Control autónomo. Cada extremidad consta de dos cajas y no tiene huesos.
function molde(){
  const p=[],n=[],ix=[]
  function parte(x,y,z,a,b,c,pata=false){
    const g=pata?new BoxGeometry(a,b,c):new SphereGeometry(.5,8,6).scale(a,b,c)
    g.translate(x,y,z)
    for(const i of g.index.array)ix.push(i+p.length/3)
    p.push(...g.attributes.position.array)
    n.push(...g.attributes.normal.array)
    g.dispose()
  }
  parte(0,.54,0,.32,.4,.94)
  parte(0,.7,.41,.26,.38,.27)
  parte(0,.87,.56,.27,.25,.3)
  parte(0,.839,.697,.16,.14,.19)
  for(const x of [-.101,.101])for(const z of [-.293,.293]){
    parte(x,.29,z,.084,.5,.097,true)
    parte(x,.04,z+.013,.105,.08,.134,true)
  }
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{}]}],
    buffers:[{byteLength:4}],bufferViews:[],accessors:[]}
  const io=abrirGLB(makeWriter({doc,bin:Buffer.alloc(4)}).finish())
  const pieza=io.doc.meshes[0].primitives[0]
  pieza.attributes={POSITION:io.atributo(new Float32Array(p),'VEC3',{target:34962,rango:true}),
    NORMAL:io.atributo(new Float32Array(n),'VEC3',{target:34962})}
  pieza.indices=io.atributo(new Uint32Array(ix),'SCALAR',{target:34963})
  return rigCuadrupedo(io.cerrar(),{height:1.15}).bytes
}

const bytes=molde()
const reloj={fps:24,frames:148,inicioVoz:48,finVoz:100}
const actuar=(accion,op={})=>actuarCuadrupedo(bytes,{...reloj,accion,...op})
const contactos=(r,i)=>r.apoyos.filter(a=>a.inicio<=i&&i<a.fin).map(a=>a.lado)
test('0.21 · Paso a cuatro tiempos y trote diagonal con parada en cuatro patas',()=>{
  const giro=actuar('girar',{giro:-9}),trote=actuar('correr',{giro:-9})
  assert.equal(giro.report.direccion.ciclo.tipo,'paso')
  assert.equal(trote.report.direccion.ciclo.tipo,'trote')
  assert.ok(trote.report.avance>giro.report.avance)
  assert.ok(giro.report.direccion.rumbo<0)
  assert.equal(trote.report.direccion.ciclo.referencia.periodo,.43)
  for(const resultado of [giro,trote]){
    const {bytes,report:r}=resultado
    const m=medirCuadrupedo(bytes,r)
    assert.ok(m.deslizamientoMax<.0001&&m.alturaSuelaMax<.0001)
    assert.ok(r.errorIKMax<.0001)
    for(let i=48;i<100;i++)assert.equal(contactos(r,i).length,4)
  }
  const diagonales=Array.from({length:48},(_,i)=>contactos(trote.report,i)).filter(l=>l.length===2)
  assert.ok(diagonales.length>14)
  for(const [a,b] of diagonales){
    assert.notEqual(a.endsWith('Front'),b.endsWith('Front'))
    assert.notEqual(a.startsWith('Left'),b.startsWith('Left'))
  }
})
test('0.21 · Ritmo externo, expresión, intensidad y entradas imposibles',()=>{
  const base=actuar('caminar')
  const otra=actuar('caminar',{referencia:{periodo:1.7,apoyo:.68}})
  assert.equal(otra.report.direccion.ciclo.origen,'externa')
  assert.ok(otra.report.direccion.ciclo.n<base.report.direccion.ciclo.n)
  assert.ok(actuar('caminar',{intensidad:.6}).report.avance<base.report.avance)
  assert.notDeepEqual(actuar('girar',{animo:'sereno'}).bytes,actuar('girar',{animo:'alegre'}).bytes)
  assert.deepEqual(base.bytes,actuar('caminar').bytes)
  assert.throws(()=>actuar('correr',{referencia:{periodo:0,apoyo:0}}),/Referencia/)
  assert.throws(()=>actuar('caminar',{intensidad:Infinity}),/Intensidad/)
  assert.throws(()=>actuar('volar'),/Acción/)
})
test('0.21 · Flexión en pausa, sin soltar el suelo, y salto de centro balístico sin apoyo',()=>{
  const suave=actuar('agacharse'),normal=actuar('caminar')
  assert.ok(suave.report.raiz[74][1]<normal.report.raiz[74][1]-.015)
  assert.equal(contactos(suave.report,74).length,4)
  const salto=actuar('saltar'),m=medirCuadrupedo(salto.bytes,salto.report)
  assert.ok(m.salto.vuelo>=3)
  assert.equal(m.salto.contactoEnVuelo,0)
  assert.ok(m.salto.residualVuelo<.001)
  assert.ok(m.segmentos.resumen.sinReparto>=m.salto.vuelo)
  assert.ok(m.deslizamientoMax<.0001)
})
