// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {regionesEspeciales} from '../src/face-find-cover.js'
import {labiosCubiertos} from '../src/face-find-lips.js'

// Pruebas sobre la proyección normalizada. Las muestras sintéticas representan
// distintas relaciones entre relieve y pigmento. No requieren imágenes privadas.
function proyeccion(){
  const cols=800,rows=540,px=1000
  const rgb=Buffer.alloc(cols*rows*3)
  const z=new Float32Array(cols*rows).fill(.25)
  const shade=new Float32Array(cols*rows).fill(1)
  function banda(x,y,w,h,color,depth=.25){
    for(let i=400+x;i<400+x+w;i++)for(let j=y;j<y+h;j++){
      const n=j*cols+i
      rgb.set(color,n*3);z[n]=depth
    }
  }
  banda(-400,0,800,540,[232,157,94])
  return {rgb,z,shade,px,rows,cols,banda}
}
const ojo={x:106,y:144,w:92,h:53,eyes:'preserve'}
const boca={score:.3,y:318,radius:69}
const revisar=v=>regionesEspeciales(v,ojo,boca,221,120)

test('el esmalte por sí solo conserva el ancho y la posición de dos sonrisas distintas',()=>{
  for(const [medio,ancho] of [[307,150],[349,222]]){
    const v=proyeccion()
    v.banda(-ancho/2,medio-17,ancho,34,[240,230,220])
    const r=revisar(v)
    assert.equal(r.mode,'open')
    assert.equal(r.exposedTeeth,true)
    assert(Math.abs(r.s.y-medio)<2)
    assert(Math.abs(r.s.radius*2-ancho)<ancho*.14)
    assert(r.height>=32)
  }
})
test('un hueco entre los incisivos se distingue de la raya oscura pintada',()=>{
  const v=proyeccion()
  v.banda(-88,269,176,77,[221,207,193])
  v.banda(-88,292,176,38,[64,19,21],.128)
  const r=revisar(v)
  assert.equal(r.mode,'open')
  assert.equal(r.exposedTeeth,false)
  assert(Math.abs(r.s.z-250)<1)
  assert(Math.abs(r.s.y-307)<5)
  v.banda(-88,292,176,38,[64,19,21])
  assert.notEqual(revisar(v)?.evidence,'cavidad')
})
test('la tela cubre la boca y quedan localizadas las cuencas visibles',()=>{
  const v=proyeccion()
  v.banda(-104,273,208,92,[37,31,76])
  assert.notEqual(revisar(v)?.mode,'mask')
  v.banda(-110,224,55,34,[224,220,211])
  v.banda(55,224,55,34,[224,220,211])
  const r=revisar(v)
  assert.equal(r.mode,'mask')
  assert(r.e.y>224&&r.e.y<258)
  assert(r.s.y>273&&r.s.y<365)
})
test('el contraste del bigote no se confunde con el contacto de los labios',()=>{
  const v=proyeccion()
  for(const x of [-95,15])v.banda(x,263,80,40,[49,27,17])
  assert.equal(labiosCubiertos(v,ojo,boca,223,125,437),undefined)
  v.banda(-64,326,128,5,[141,63,41])
  const r=labiosCubiertos(v,ojo,boca,223,125,437)
  assert.equal(r.mode,'beard')
  assert(Math.abs(r.s.y-328)<3)
  assert(Math.abs(r.s.radius-64)<8)
})
test('una superficie oscura sin bordes de dientes no cuenta como boca abierta',()=>{
  const v=proyeccion()
  v.banda(-104,250,208,100,[68,21,21])
  assert.equal(revisar(v),undefined)
})

