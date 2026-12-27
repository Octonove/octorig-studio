// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {residuoLuminoso} from '../src/eye-residuo.js'
import {aberturaOcular,centroIris,restituirCentros} from '../src/eye-pigmento.js'

test('El testigo RGB conserva los residuos bilaterales y no inventa un ojo en sombra plana',()=>{
 const n=160,a=Buffer.alloc(n*n*3,10),b=Buffer.from(a)
 assert.equal(residuoLuminoso(a,b,n),null)
 for(const x of [51,109])for(let u=-2;u<=2;u++)for(let v=-2;v<=2;v++){
   const i=((72+u)*n+x+v)*3
   a.fill(189,i,i+3)
 }
 assert.deepEqual(residuoLuminoso(a,b,n).map(p=>p.quedan),[0,0])
 assert.deepEqual(residuoLuminoso(a,a,n).map(p=>p.quedan),[25,25])
})
test('Se rechaza un destello puntiforme y se recupera una isla con profundidad válida',()=>{
 const n=96,rgb=Buffer.alloc(n*n*3,10),z=new Float32Array(n*n).fill(.25)
 const v={rgb,z,px:40,cols:n,point:(x,y)=>[x,y,.25]},o={width:1,center:[0,0,.25]}
 const i=3*(60*n+48)
 rgb.fill(250,i,i+3)
 assert.equal(centroIris(v,o),undefined)
 for(let x=39;x<=57;x++)for(let y=53;y<=67;y++){
   const j=3*(y*n+x)
   rgb.fill(230,j,j+3)
 }
 const p=centroIris(v,o)
 assert.ok(Math.abs(p.center[0]-48)<.1&&Math.abs(p.center[1]-60)<.1)
 z.fill(4)
 assert.equal(centroIris(v,o),undefined)
})
test('Un centro que ya está en el iris no se va al pelo claro de debajo del ojo',()=>{
 const n=96,rgb=Buffer.alloc(n*n*3,120),z=new Float32Array(n*n).fill(.25)
 const v={rgb,z,px:40,cols:n,point:(x,y)=>[x,y,.25]},o={width:1,center:[0,0,.25]}
 const elipse=(x0,y0,a,b,luz)=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(((x-x0)/a)**2+((y-y0)/b)**2<=1)rgb.fill(luz,3*(y*n+x),3*(y*n+x)+3)}
 elipse(54,64,17,7,10);elipse(54,64,14,4,245)
 elipse(54,47,17,12,10);elipse(54,47,14,9,150);elipse(56,45,4,4,5)
 const p=aberturaOcular(v,o)
 assert.ok(Math.hypot(p.center[0]-54,p.center[1]-47)<1.2)
 assert.ok(Math.abs(p.ancho-28/40)<.1&&Math.abs(p.alto-18/40)<.1)
 // Sin un borde que cierre la zona no hay abertura.
 rgb.fill(150);assert.equal(aberturaOcular(v,o),undefined)
 rgb.fill(10);assert.equal(aberturaOcular(v,o),undefined)
})
test('El centro ajustado se restaura con giro inverso sin desplazar el cráneo',()=>{
 const a={eyes:[{center:[7,3,1]}],mouths:[],audit:{giro:Math.PI/2}}
 const b={eyes:[{center:[2,3,7]}],mouths:[]}
 const c={eyes:[{center:[2,4,8]}],mouths:[]}
 assert.deepEqual(restituirCentros(a,b,c).eyes[0].center,[8,4,1])
 assert.deepEqual(a.eyes[0].center,[7,3,1])
})
