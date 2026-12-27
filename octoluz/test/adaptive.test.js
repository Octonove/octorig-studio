// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {canalesAnatomicos,deltaBoca,deltaOjo,separarLabios} from '../src/face-variable.js'
import {compararZona,proyectarZona} from '../src/face-review.js'

const organo={center:[0,0,0],width:1,height:.3,kind:'lips'}
test('cada boca y ojo conserva un canal individual, sin pares obligatorios',()=>{
 const canales=canalesAnatomicos({eyes:Array(9).fill(organo),mouths:Array(3).fill(organo)})
 assert.equal(canales.length,15)
 assert.equal(new Set(canales).size,15)
 assert.equal(canales.at(-1),'Parpadeo9')
 assert.throws(()=>canalesAnatomicos({eyes:[],mouths:[organo]}))
})
test('un corte comparte vértices de borde, interpola pesos y preserva UV',()=>{
 const datos={POSITION:{a:[-.28,-.15,0,.28,-.15,0,.28,.15,0,-.28,.15,0],d:3},
 NORMAL:{a:[0,0,1,0,0,1,0,0,1,0,0,1],d:3},TEXCOORD_0:{a:[0,0,1,0,1,1,0,1],d:2},
 JOINTS_0:{a:[1,0,0,0,1,0,0,0,2,0,0,0,2,0,0,0],d:4},
 WEIGHTS_0:{a:[1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],d:4}}
 const lados=new Map(),res=separarLabios(datos,[0,1,2,0,2,3],organo,lados)
 assert.equal(res.bordes.length,2)
 assert.equal(lados.size,6)
 assert.equal(res.tri.length,18)
 for(const i of lados.keys()){
   assert.deepEqual(datos.WEIGHTS_0.a.slice(4*i,4*i+4),[.5,.5,0,0])
   assert.equal(datos.TEXCOORD_0.a[2*i+1],.5)
 }
 assert.ok(deltaBoca(organo,[0,0,0],1)[0][1]>0&&deltaBoca(organo,[0,0,0],-1)[0][1]<0)
})
test('apertura radial y parpadeo local',()=>{
 const m={...organo,kind:'radial'}
 assert.ok(deltaBoca(m,[.32,0,0])[0][0]>0)
 assert.ok(deltaBoca(m,[-.32,0,0])[0][0]<0)
 assert.ok(deltaOjo(organo,[0,.1,0])[1]<0)
 assert.ok(deltaOjo(organo,[0,-.1,0])[1]>0)
 assert.ok(deltaOjo(organo,[9,8,7]).every(x=>x===0))
})
test('el control visual observa pliegues duplicados sin datos de colisión',()=>{
 const base=Buffer.alloc(100*100*3,180),p=Buffer.from(base),z={x:50,y:50,w:50,h:32}
 for(const y of [42,58])for(let x=28;x<=72;x++)p.fill(25,(y*100+x)*3,(y*100+x+1)*3)
 const q=compararZona(base,p,100,100,z,'eye')
 assert.ok(q.avisos.some(x=>x.includes('Doble pliegue')))
 assert.ok(compararZona(p,p,100,100,z,'mouth').avisos.some(x=>x.includes('sin cambio')))
 assert.ok(compararZona(p,p,100,100,{...z,w:3},'eye').avisos.some(x=>x.includes('resolución')))
 const c=proyectarZona(organo,{position:[0,0,2],target:[0,0,0],fov:90},200,100)
 assert.ok(Math.abs(c.w-25)<1e-8)
})

