// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {barridoDental,separados} from '../src/oclusion32.js'
import {actuarCoronas} from '../src/oral-coronas.js'
import {distanciaDental} from '../src/distancia-dental32.js'

const fijo=[0,0,0],quieto=()=>[fijo,fijo,fijo,fijo]
function filas(p,escala=1){
  const vertices=p.map(x=>x*escala)
  const fila=ids=>({ids,x:0,ancho:1,y:p[ids[0]*3+1],z:0,piezas:[{ids,centro:[0,0,0]}]})
  const alta=fila([0,1,2]),baja=fila([3,4,5])
  return {vertices,conjunto:{alta,baja,ancho:escala,menton:{ids:[]},superior:[alta.ids],inferior:[baja.ids]}}
}
const plana=[-.25,0,-.1,.25,0,-.1,0,0,.2]
const abajo=y=>[-.25,y,-.1,.25,y,-.1,0,y,.2]

test('rechaza una intersección intermedia aunque los extremos estén separados',()=>{
  const {vertices,conjunto}=filas([...plana,...abajo(-.2)])
  const barrer=barridoDental(vertices,conjunto)
  const curva=y=>()=>[fijo,fijo,[0,y,0],fijo]
  assert.equal(barrer(curva(.19)).libre,true)
  assert.equal(barrer(curva(.2)).libre,false)
  assert.equal(barrer(curva(.28)).libre,false)
  assert.equal(barrer(curva(.1995)).libre,false)
})

test('dos triángulos con cajas que se solapan admiten un plano oblicuo de separación',()=>{
  const a=[[0,0,0],[1,0,0],[0,2,0]]
  const forma=p=>({p,d:fijo,q:fijo})
  const b=[[.5,1.1,0],[1.5,1.1,0],[.5,2.1,0]].map(forma)
  assert.ok(separados(a,b,.005))
  assert.ok(!separados(a,b,.06))
  assert.ok(!separados(a,a.map(forma),.00001))
})

test('el mínimo espacial incluye dos aristas cruzadas en proyección y separadas en profundidad',()=>{
  const {vertices,conjunto:c}=filas([-1,0,0,1,0,0,0,0,1,0,-1,-.03,0,1,-.03,0,0,-1])
  const d=distanciaDental(vertices,c,quieto,c.alta.ids,c.baja.ids)
  assert.ok(Math.abs(d.distancia3D-.03)<1e-8)
  assert.equal(d.incisivos3D,d.distancia3D)
})

test('la separación vertical pequeña no valida por sí sola el contacto tridimensional',()=>{
  const {vertices,conjunto:c}=filas([...plana,...[-.2,-.12,-.8,.2,-.12,-.8,0,-.12,-.51]])
  const d=distanciaDental(vertices,c,quieto,c.alta.ids,c.baja.ids)
  assert.ok(d.distancia3D>.4)
})

test('el cierre mantiene el margen al cambiar de escala y evita invadir el maxilar',()=>{
  for(const escala of [.005,1,50]){
    const {vertices,conjunto:c}=filas([...plana,...abajo(-.22)],escala)
    const {info,mover}=actuarCoronas({POSITION:{a:vertices}},{width:escala},c,1,0)
    const r=info.control
    assert.ok(r.oclusion.frontal)
    assert.equal(r.posiblesContactos,0)
    assert.ok(r.distancia3D>=r.oclusion.margen)
    assert.ok(r.distancia3D<.005*escala)
    for(const i of c.baja.ids){
      const p=vertices.slice(i*3,i*3+3),[a,,q,z]=mover(i,p)
      for(let f=0;f<=64;f++){
        const t=f/64
        const y=p[1]+a[1]*t+z[1]*(1-t)+4*t*(1-t)*q[1]
        assert.ok(y<-.001*escala)
      }
    }
  }
})
