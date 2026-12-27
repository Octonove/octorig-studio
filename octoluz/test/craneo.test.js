import test from 'node:test'
import assert from 'node:assert/strict'
import {triangular,rotar,superficie} from '../src/skull.js'
import {marco} from '../src/skull-frame.js'
function muestra(giro){
 const puntos=[[.057,.86,.54],[-.057,.86,.54],[0,.79,.63]].map(p=>rotar(p,-giro))
 return [-90,-65,-30,0,35,65,90].map(t=>{
   const a=t*Math.PI/180
   return {a:t,c:Math.cos(a),s:-Math.sin(a),p:puntos.map(q=>[...rotar(q,a),1.2])}
 })
}
test('Cráneo · conserva ángulo y escala pese a una vista ocluida y otra espuria',()=>{
 for(const a of [-.91,-.4,0,.4,.91]){
    const v=muestra(a)
    v[1].p[0][2]=-Infinity;v[3].p[2]=[0,.4,.2,.91]
    const t=triangular(v,1.15)
    assert.ok(Math.abs(t.giro-a)<1.e-7&&Math.abs(t.separacion-.114)<1.e-7)
    const b=marco({eyes:t.puntos.slice(0,2).map(p=>({center:p.p})),mouths:[],audit:t})
    assert.ok(Math.abs(b.cara.eyes[0].center[2]-.54)<1.e-7)
 }
})
test('Cráneo · no hace pasar dos vistas sucesivas por evidencia suficiente',()=>{
 assert.throws(()=>triangular(muestra(.7).slice(0,2),1.15),/vistas/)
})
test('Cráneo · una nariz a la altura del pecho no admite costura',()=>{
 const v=muestra(.25)
 v.forEach(x=>{x.p[2][1]=.31})
 assert.throws(()=>triangular(v,1.15),/cráneo/)
 const t=triangular(muestra(.25),1.15)
 assert.throws(()=>superficie({pos:new Float32Array()},1.15,{min:[0,0,.96]},t),/cabeza/)
})
test('Cráneo · una superficie vacía se rechaza sin colocar una boca de reserva',()=>{
 const t=triangular(muestra(.4),1.15)
 assert.throws(()=>superficie({pos:new Float32Array(),tri:[]},1.15,{min:[-.25,.5,.1]},t),/mandíbula/)
})