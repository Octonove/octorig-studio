// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'
import {brazosAbiertos,bajoSuperpuesto} from '../src/body-abierto.js'

test('Sin superficie suficiente se mantiene la primera hipótesis corporal',()=>{
  const ajuste={pose:'A',palms:true,diagnostico:[{metodo:'extremos'}]}
  const copia=structuredClone(ajuste)
  assert.equal(brazosAbiertos([],1,{},ajuste),undefined)
  assert.equal(bajoSuperpuesto([],1,{},ajuste),undefined)
  assert.deepEqual(ajuste,copia)
})
const carpeta=new URL('../../../../work/ciego23/',import.meta.url)
const clave=new URL('articulaciones.json',carpeta)
for(const id of [1,2]){
  const fuente=new URL(id+'.glb',carpeta)
  test('Regresión abierta 23/'+id+' · 13 centros y respuesta de falanges con ropa',
    {skip:!existsSync(clave)||!existsSync(fuente)},async t=>{
    const b=readFileSync(fuente),original=Buffer.from(b)
    const {report:r,bytes}=await rigBody(b,{height:1.78,tejidos:true,up:'+Y',front:'+Z'})
    assert.deepEqual(b,original)
    const referencia=JSON.parse(readFileSync(clave)).find(q=>q.id===id)
    const {origin,scale}=r.transform
    const errores=Object.entries(referencia.centros).map(([nombre,p])=>{
      const {position}=r.joints.find(j=>j.name===nombre)
      const d=position.map((x,k)=>x-(p[k]-origin[k])*scale)
      const frontal=Math.hypot(d[0],d[1])/r.height
      assert.ok(frontal<=.04,nombre+' · '+frontal)
      return frontal
    })
    assert.equal(errores.length,13)
    assert.equal(r.anatomia.volumen.dentro,52)
    assert.deepEqual(r.weights.passive,[])
    assert.deepEqual(r.weights.unused,[])
    assert.ok(r.anatomia.lados.every(l=>l.articulados&&l.controlDedos))
    const {doc,leer}=abrirGLB(bytes),a=doc.meshes[0].primitives[0].attributes
    const w=leer(a.WEIGHTS_0,'VEC4')
    for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<1e-6)
    t.diagnostic('Error XY medio en estaturas = '+errores.reduce((a,b)=>a+b)/errores.length)
  })
}
