// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {taller} from '../src/taberna.js'
import {recorrido,explorar} from '../src/recorrido.js'
import {abrirGLB} from '../src/face-glb.js'
import {integrar} from '../src/estudio.js'
const orden='Corre, salta el muro con la mano derecha, aterriza y habla'
const crear=(dos=false)=>{
 const {caja,glb,acabado}=taller('Prueba','Cortina')
 const m=acabado('Vidrio',.4)
 caja(m,'#202020',0,.357,0,2.77,.714,.314)
 caja(m,'#101010',-2,.67,0,.4,1.34,.9)
 if(dos)caja(m,'#fefefe',0,.342,.65,2.1,.684,.32)
 return glb()
}
const bytes=crear()
test('Lee el apoyo en triángulos con nombres engañosos y descarta piezas laterales',()=>{
 const r=explorar(bytes)
 assert.equal(r.candidatos.length,1)
 assert.ok(Math.abs(r.candidatos[0].max[1]-.714)<1e-6)
})
test('Transforma toda la jerarquía, incluida la inclinación',()=>{
 const io=abrirGLB(bytes),t=.076
 io.doc.nodes.push({children:[0],rotation:[0,0,Math.sin(.5*t),Math.cos(.5*t)],translation:[.28,.13,.021]})
 io.doc.scenes[0].nodes=[1]
 const r=recorrido(io.cerrar(),orden)
 assert.ok(Math.abs(r.muro.giro-t)<1e-6)
 assert.ok(Math.abs(r.muro.max[1]-(.13+.714*Math.cos(t)))<1e-6)
})
test('Rechaza una inclinación mayor que la soportada',()=>{
 const io=abrirGLB(bytes)
 io.doc.nodes[0].rotation=[0,0,Math.sin(.2),Math.cos(.2)]
 assert.throws(()=>recorrido(io.cerrar(),orden),/única tapa/)
})
test('Dos apoyos ambiguos no generan una pista silenciosamente',()=>{
 assert.throws(()=>recorrido(crear(true),orden),/única tapa/)
})
test('El plan detecta órdenes en inglés y conserva la carrera de la plataforma',()=>{
 const r=recorrido(bytes,'Run, vault the wall on one hand, land and speak',.18)
 assert.equal(r.muro.desplazamientos.length,139)
 assert.equal(r.muro.desplazamientos.at(-1)[0]-r.muro.desplazamientos[0][0],.18)
 assert.throws(()=>recorrido(bytes,orden,.8),/Desplazamiento/)
})
test('Órdenes incompatibles y negaciones se devuelven al agente',()=>{
 for(const s of ['Salta ya','No '+orden,orden.replace('derecha','izquierda'),orden.replace('con','sin'),'Speak, run, vault, hand, land'])assert.throws(()=>recorrido(bytes,s))
})
test('Ambas herramientas están en el registro del estudio',()=>{
 const herramientas=new Set()
 integrar(n=>herramientas.add(n),()=>{})
 for(const n of ['octorig_parkour','octorig_explorar_escena'])assert.ok(herramientas.has(n))
})
