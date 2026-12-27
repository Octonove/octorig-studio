import test from 'node:test'
import assert from 'node:assert/strict'
import {volumenesOculares,apoyoDePupila} from '../src/eye-volumen.js'

function globo(escala=1,plano=false){
 const pos=[],tri=[],n=16
 for(let j=0;j<=8;j++)for(let i=0;i<n;i++){
   const a=j*Math.PI/8,t=i*Math.PI*2/n
   pos.push(escala*Math.sin(a)*Math.cos(t),escala*Math.cos(a),escala*Math.sin(a)*Math.sin(t)*(plano?.1:1))
   if(j===8)continue
   const k=n*j+i,m=n*j+(i+1)%n
   tri.push(k,m,k+n,m+n,k+n,m)
 }
 const ojo={center:[0,0,escala],width:1.55*escala,height:1.3*escala}
 return {pos,tri,ojo}
}
test('El centro de pupila se protege con un globo visible a cualquier escala',()=>{
 for(const escala of [.01,1,100]){
   const {pos,tri,ojo}=globo(escala)
   const v=volumenesOculares(pos,tri)
   assert.equal(v.length,1)
   const a=apoyoDePupila(pos,tri,v,ojo)
   assert.equal(a.visibles,9)
   assert.ok(a.error<1e-8)
   assert.equal(apoyoDePupila(pos,tri,v,{...ojo,center:[0,0,-escala]}),null)
   assert.equal(apoyoDePupila(pos,tri,[...v,...v],ojo),null)
 }
})
test('Una placa o un ojo tapado no se declaran pupilas confirmadas',()=>{
 const placa=globo(1,true)
 assert.equal(volumenesOculares(placa.pos,placa.tri).length,0)
 const {pos,tri,ojo}=globo()
 const k=pos.length/3
 pos.push(-1,-1,1.1,1,-1,1.1,0,1,1.1)
 tri.push(k,k+1,k+2)
 const v=volumenesOculares(pos,tri)
 assert.equal(v.length,1)
 assert.equal(apoyoDePupila(pos,tri,v,ojo),null)
})
test('El primer impacto no se deduce de la caja orientada de una pieza',()=>{
 const {pos,tri,ojo}=globo()
 for(let i=0;i<pos.length;i+=3)if(i%2===0)for(let k=0;k<3;k++)pos[i+k]*=.65
 assert.equal(volumenesOculares(pos,tri).length,0)
 assert.equal(apoyoDePupila(pos,tri,[],ojo),null)
})
