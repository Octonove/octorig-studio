// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {abrirGLB} from '../src/face-glb.js'
import {fauna33,parpados33} from '../src/fauna33.js'

function contenedor(){
  const json=JSON.stringify({buffers:[{byteLength:0}],meshes:[{primitives:[{targets:[{}]}],extras:{targetNames:['Apertura1']}}]})
  const n=Math.ceil(json.length/4)*4
  const glb=Buffer.alloc(28+n,32)
  glb.write('glTF');glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8)
  glb.writeUInt32LE(n,12);glb.write('JSON',16);glb.write(json,20)
  glb.writeUInt32LE(0,n+20);glb.write('BIN\0',n+24)
  return glb
}
test('Fauna rechaza datos truncados y perfiles incompatibles antes de leer la textura',()=>{
  const b=contenedor()
  assert.throws(()=>fauna33(b.subarray(0,20),{}),/GLB/)
  assert.throws(()=>fauna33(b,{perfil:'humano'}),/cuadrúpedo/)
  const orbits=Array(2).fill({mode:'surface-lids'}),anatomy={eyes:[{},{}],mouths:[{}]}
  assert.throws(()=>fauna33(b,{perfil:'cuadrupedo',cara:{anatomy,orbits,canales:['Otra'],oral:[]}}),/Canales/)
})

// Si está instalado el ensayo, cotejar cada muestra de cada pista en los GLB reales.
const origen=new URL('../../../../work/v33/base-es/',import.meta.url)
for(const i of [1,2,3,4]){
  const toma=new URL('assets/toma'+i+'.glb',origen),ficha=new URL('datos/'+i+'.json',origen)
  if(!existsSync(toma)||!existsSync(ficha))continue
  const adaptar=i<=2?parpados33:fauna33
  test('El cierre conserva los clips y el esqueleto de la toma '+i,()=>{
    const bytes=readFileSync(toma),{report}=JSON.parse(readFileSync(ficha))
    const copia=Buffer.from(bytes),salida=adaptar(bytes,report)
    assert.deepEqual(bytes,copia)
    assert.throws(()=>adaptar(salida,report),i<=2?/bípedo/:/cuadrúpedo/)
    const a=abrirGLB(bytes),b=abrirGLB(salida)
    for(const clave of ['skins','animations','nodes'])assert.deepEqual(a.doc[clave],b.doc[clave])
    const A=a.doc.meshes[0],B=b.doc.meshes[0]
    assert.deepEqual(A.extras.targetNames,B.extras.targetNames)
    assert.deepEqual(A.primitives.map(p=>p.attributes),B.primitives.map(p=>p.attributes))
    if(i>2){
      const retiradas=B.extras.fauna33.carasDentalesSinteticasRetiradas
      assert.equal(retiradas>0,report.cara.oral.some(x=>x.metodo==='arcadas/1'))
    }else{
      assert.equal(B.extras.parpados33.pliegues.length,2)
      assert.deepEqual(A.primitives.slice(1),B.primitives.slice(1))
    }
    const comprobar=id=>{
      const ref=a.doc.accessors[id],leer=io=>io.leer(id,ref.type,[ref.componentType])
      assert.deepEqual(leer(a),leer(b))
    }
    for(const p of A.primitives)for(const nombre of ['JOINTS_0','WEIGHTS_0'])comprobar(p.attributes[nombre])
    for(const clip of a.doc.animations)for(const s of clip.samplers){
      comprobar(s.input)
      comprobar(s.output)
    }
  })
}
