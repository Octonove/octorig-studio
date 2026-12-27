// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {acondicionarPlantas} from '../src/body-sole.js'
import {transferirPeso} from '../src/motion-apoyos.js'

function escaneo(h,plano=false){
  const p=[]
  for(let i=0;i<3;i++)p.push(.09,0,.065)
  for(let i=0;i<8;i++)p.push(-.09-i*.004,0,.014-i*.009)
  for(const s of [-1,1])for(let i=0;i<5;i++)for(let j=0;j<8;j++){
    p.push(s*(.07+i*.012),plano?0:.008,.070-j*.020)
  }
  p.push(.09,.041,0)
  return p.map(x=>x*h)
}

test('La huella debe tener espesor en dos ejes aunque haya una costura UV o una línea de contactos',()=>{
  for(const h of [.9,1.78,2.1]){
    const p=escaneo(h),q=p.slice(),N=p.map((_,k)=>k%3===0?.6:k%3===1?-.8:0)
    const estados=acondicionarPlantas(p,h,N)
    assert.deepEqual(estados.map(a=>a.apoyo.unicos),[1,8])
    assert.ok(estados.every(a=>a.despues>=40&&a.banda===.009&&a.maximo<.012*h))
    for(let i=0;i<p.length;i+=3){
      assert.equal(p[i],q[i]);assert.equal(p[i+2],q[i+2])
      assert.ok(Math.abs(Math.hypot(...N.slice(i,i+3))-1)<1e-8)
      if(q[i+1]===.008*h)assert.ok(p[i+1]>0&&p[i+1]<h*.001)
    }
    assert.equal(p.at(-2),q.at(-2))
    const antes=p.slice()
    acondicionarPlantas(p,h,N)
    assert.deepEqual(p,antes)
  }
})

test('La línea sin superficie posterior y la planta plana conservan su forma',()=>{
  const linea=[.1,0,.07]
  for(let j=0;j<36;j++)linea.push(.1+j*.001,.007,.07-j*.004)
  for(const p of [linea,escaneo(1,true)]){
    const q=p.slice()
    acondicionarPlantas(p,1)
    assert.deepEqual(p,q)
  }
})

test('La carrera reserva flexión de rodilla sin desplazar el pie plantado ni hundir la pausa',()=>{
  const planes=Array.from({length:32},(_,i)=>({root:[0,0,i/32],feet:[0,1].map(k=>({
    p:[k,0,i>15?1:0],plantado:!k||i<8||i>15,pitch:0
  }))}))
  const copia=structuredClone(planes)
  const x=transferirPeso({accion:'correr',planes,long:1,fps:24})
  assert.ok(x.reserva>0)
  assert.equal(planes[9].root[1],-x.reserva)
  assert.equal(planes.at(-1).root[1],0)
  assert.ok(planes[6].root[1]<0&&planes[6].root[1]>-x.reserva)
  for(const [i,p] of planes.entries())for(const k of [0,1]){
    if(p.feet[k].plantado)assert.deepEqual(p.feet[k],copia[i].feet[k])
  }
})
