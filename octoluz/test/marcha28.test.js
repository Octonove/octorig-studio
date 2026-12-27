// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {cicloQ,rescatarCiclo} from '../src/quad-cycle.js'
import {colgantes} from '../src/quad-fit.js'

const animal=(s=.31)=>({h:1,patas:[1,1,-1,-1].map((signo,i)=>{
  const x=.08*signo,z=(i%2?.5:-.5)*s
  const cadena=[.69,.44,.21,.08].map(y=>({rest:{x,y,z}}))
  return {ancho:.05,largoZ:.06,cadena,puntos:cadena.map(({rest:p})=>[p.x,p.y,p.z])}
})})
const o={accion:'caminar',fps:24,frames:134,inicioVoz:48,finVoz:86,ritmo:true}

test('El rescate es optativo, mantiene tiempos y amplía el paso de forma limitada',()=>{
  const a=animal(),base=cicloQ(a,o),nuevo=cicloQ(a,{...o,rescate:true})
  assert.deepEqual(base,cicloQ(a,{...o,rescate:false}))
  assert.ok(!base.rescate)
  assert.deepEqual(nuevo.fase,base.fase)
  assert.equal(nuevo.ciclos,base.ciclos)
  assert.ok(nuevo.paso>base.paso&&nuevo.paso<base.paso*1.19)
  assert.equal(cicloQ(a,{...o,ritmo:false,rescate:true}).paso,cicloQ(a,{...o,ritmo:false}).paso)
})

test('La orientación de los polos se refleja y se extingue en troncos largos',()=>{
  const {patas}=animal(),corta=rescatarCiclo(patas,.31,.61),larga=rescatarCiclo(patas,.88,.61)
  const [a,b,c,d]=corta.polos
  assert.ok(b>0&&a<0&&Math.abs(a)<b)
  assert.equal(a,-c)
  assert.equal(b,-d)
  assert.ok(larga.polos.every(x=>x===0))
  assert.ok(corta.polos.every(x=>Math.atan(Math.abs(x))<=.36))
})

test('Un apéndice suspendido central se separa de una pata con suela',()=>{
  const P=[[-.02,.08,.23],[.02,.08,.23],[.02,.13,.23],[-.02,.13,.23],
   [.08,.01,.17],[.08,.14,.18],[.01,.12,.17],[.08,.12,.15]]
  const T=[0,1,2,2,3,0,4,5,6,6,7,5],m={bajo:.15,cz:0}
  assert.deepEqual(Array.from(colgantes(P,T,m,animal().patas)),[1,1,1,1,0,0,0,0])
  // La coincidencia de posición a través de una costura sí transmite apoyo.
  P[7]=P[3].slice()
  assert.ok(colgantes(P,T,m,animal().patas).every(x=>!x))
})
