// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {seguimiento} from '../src/vision-contour.js'
import {girar,islas} from '../src/sight-depth.js'

const z={x:60,y:60,w:40,h:40}
function disco(r,c=60){
 const img=Buffer.alloc(120*120*3,210)
 for(let y=0;y<120;y++)for(let x=0;x<120;x++)if(Math.hypot(x-c,y-60)<r)img.fill(18,(y*120+x)*3,(y*120+x+1)*3)
 return img
}
const base=disco(20)
function medir(radios,clase='radial'){
 const cuadros=radios.map((r,f)=>({f,img:disco(r)}))
 return seguimiento(base,cuadros,120,120,z,clase,2)
}
test('la apertura radial se mide aunque el fondo permanezca idéntico',()=>{
 const r=medir([20,22,25,24,20])
 assert.equal(r.movimiento,true)
 assert.ok(r.maximo.expansion>.8&&r.maximo.px>=4)
})
test('un anillo inmóvil o en contracción no cuenta como expansión',()=>{
 assert.equal(medir([20,20,20,20]).movimiento,false)
 assert.equal(medir([20,18,16,19,20]).movimiento,false)
 assert.equal(medir([20,18,16,19,20],'eye').movimiento,true)
})
test('la traslación de otra zona y una región sin apoyo no activan el órgano',()=>{
 const v=[0,1,2,3].map(f=>({f,img:disco(6,9+f)}))
 assert.equal(seguimiento(v[0].img,v,120,120,z,'radial',2).medible,false)
 assert.equal(seguimiento(base,v,120,120,{...z,w:1},'eye',2).movimiento,false)
})
test('la segunda vista conserva las coordenadas del objeto original',()=>{
 const g={pos:Float32Array.from([-2,-2,0,2,-2,0,0,2,0]),tri:[0,1,2],uv:[]}
 for(const a of [-57,57]){
  const {inversa}=girar(g,a),t=a*Math.PI/180
  const p=inversa([Math.cos(t)-.5*Math.sin(t),.1,Math.sin(t)+.5*Math.cos(t)])
  assert.ok(Math.hypot(p[0]-1,p[1]-.1,p[2]-.5)<1e-6)
 }
})
test('una mancha de color plana no sirve como evidencia de profundidad',()=>{
 const v={cols:120,rows:120,px:120,rgb:disco(10),z:new Float32Array(14400),point:(x,y)=>[x,y,0]}
 assert.equal(islas(v).length,0)
 for(let i=0;i<v.z.length;i++)if(v.rgb[i*3]<40)v.z[i]=-.04
 assert.ok(islas(v).some(o=>o.kind==='radial'))
})

