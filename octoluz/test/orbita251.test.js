// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {girar,rotar,globosVisibles} from '../src/skull.js'

// Globo con costura UV abierta y plano de piel que cubre parte del borde.
function escena({piel=.23,giro=0,escala=1,fondo=1,doble=false,desvio=0}={}){
 const pos=[],tri=[],r=.025
 function esfera(cx){
   const base=pos.length/3
   for(let j=0;j<=12;j++)for(let i=0;i<=24;i++){
     const a=j*Math.PI/12,t=i*Math.PI/12
     pos.push(cx+r*Math.cos(t)*Math.sin(a),r*Math.cos(a),fondo*r*Math.sin(t)*Math.sin(a))
     const k=base+j*25+i
     if(i&&j)tri.push(k-26,k-25,k,k-26,k,k-1)
   }
 }
 esfera(-.1)
 if(doble)esfera(-.09)
 if(piel!==null){
   const k=pos.length/3
   for(const [x,y] of [[-.25,-.2],[.25,-.2],[.25,.2],[-.25,.2]])pos.push(x,y,piel*2*r)
   tri.push(k,k+1,k+2,k,k+2,k+3)
 }
 const g=girar({pos:Float32Array.from(pos,x=>x*escala),tri},-giro)
 const puntos=[-.1,.1].map(x=>({p:rotar([x*escala,desvio*escala,r*escala],-giro),
     votos:[-15,0,15].map(t=>t+giro*180/Math.PI)}))
 const copia=g.pos.slice()
 const [izq,der]=globosVisibles(g,escala,{puntos,giro,separacion:.2*escala})
 assert.deepEqual(g.pos,copia)
 assert.equal(der,undefined)
 return izq
}
test('El polo se apoya en el primer impacto visible y conserva escala y giro',()=>{
 for(const giro of [0,.83,-.35])for(const escala of [.2,1,7]){
    const ojo=escena({giro,escala})
    assert.ok(ojo?.globo.vistas.length>=2)
    // La caja de un polígono regular alcanza su máximo en el vértice
    // más cercano al eje. El diámetro vertical permanece constante.
    const paso=Math.PI/12,delta=giro-paso*Math.round(giro/paso)
    const diametro=.05*(1+2*Math.cos(delta))/3
    assert.ok(Math.abs(ojo.width/escala-diametro)<1e-6)
    const [x,y,z]=rotar(ojo.center,giro)
    assert.ok(Math.hypot(x/escala+.1,y/escala,z/escala-.025)<1e-5)
 }
})
test('Descarta volumen flotante, ocluido, aplanado o fuera de la zona semántica',()=>{
 for(const opciones of [{piel:null},{piel:.7},{fondo:.45},{desvio:.13}])
   assert.equal(escena(opciones),undefined)
})
test('Dos esferas en la misma órbita se consideran ambiguas',()=>{
 assert.equal(escena({doble:true}),undefined)
})
