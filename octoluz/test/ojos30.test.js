// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {cavidad,triangularCuenca,verificarCuenca} from '../src/eye-cuenca.js'
import {superficie} from '../src/eye-support.js'

function ensayo(iris=true,opciones={}){
 const o={x:0,y:0,z:0,w:1,h:.4,adaptada:true,continua:true,semantic:'iris',...opciones}
 const datos={POSITION:{a:[-1,-1,0,1,-1,0,1,1,0,-1,1,0],d:3},TEXCOORD_0:{a:[0,0,1,0,1,1,0,1],d:2}}
 const tri=[0,1,2,0,2,3],mapa={w:128,h:128,pixels:Buffer.alloc(128*128*3,170)}
 if(iris)for(let y=53;y<75;y++)for(let x=58;x<70;x++)mapa.pixels.fill(58,3*(128*y+x),3*(128*y+x+1))
 const rayo=superficie(datos.POSITION.a,tri,4,o)
 return cavidad(datos,tri,4,mapa,rayo,o)
}
test('El volumen de contacto queda bajo la textura y su malla es cerrada y orientada',()=>{
 const c=ensayo()
 assert.ok(c.margen>0&&c.centro[2]+c.radio<0)
 const {vertices,caras}=triangularCuenca(c)
 const aristas=new Map()
 for(let i=0;i<caras.length;i+=3)for(let j=0;j<3;j++){
   const a=caras[i+j],b=caras[i+(j+1)%3]
   assert.ok(a>=0&&a<vertices.length/3&&a!==b)
   assert.ok(!aristas.has(a+'/'+b))
   aristas.set(a+'/'+b,b+'/'+a)
 }
 for(const v of aristas.values())assert.ok(aristas.has(v))
 assert.equal(vertices.length/3-aristas.size/2+caras.length/3,2)
 assert.throws(()=>triangularCuenca({...c,radio:NaN}),/no válida/)
})
test('Abstención con contraste insuficiente, ojos tapados, párpados cerrados o globo existente',()=>{
 assert.equal(ensayo(false),undefined)
 for(const opcion of [{fijo:true},{recorte:{}},{semantic:'closed'},{separado:true},{inclinacion:24}]){
   assert.equal(ensayo(true,opcion),undefined)
 }
})
test('Se mide la cara de un triángulo entre sus vértices en poses intermedias',()=>{
 const c=ensayo(),o={center:[0,0,0],width:1}
 const m={piel:[0,1,2],resto:[]},p=z=>({p:[-1,-1,z,1,-1,z,0,1,z]})
 assert.ok(verificarCuenca(c,o,m,[p(0)]).margenMM>0)
 assert.ok(verificarCuenca(c,o,m,[p(0),p(-.05),p(0)]).margenMM<0)
})
