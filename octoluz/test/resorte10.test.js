// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {integrar10,pies10,progresion10} from '../src/resorte10.js'
import {proponer10,evaluar10,elegir10,avance10} from '../src/tutor10.js'
import {readFileSync as leer} from 'node:fs'
import path from 'node:path'
test('10 · activación y descarga con integración en subpasos',()=>{
 let estado={activacion:0,longitud:0,rapidez:0,fatiga:0}
 const tick=(entrada,carga)=>integrar10(estado,{dt:1/24,masa:40,velocidad:.32,estiramiento:.13,entrada,carga})
 assert.throws(()=>integrar10(estado,{dt:0}))
 estado=tick(1,1450)
 assert.ok(estado.activacion>.5&&estado.activacion<1&&estado.fuerza>0&&estado.longitud>0)
 for(let i=0;i<60;i++)estado=tick(.85,740)
 assert.ok(estado.fatiga>.01&&estado.fatiga<1)
 for(let i=0;i<60;i++)estado=tick(0,0)
 assert.ok(estado.activacion<1e-8&&Math.abs(estado.longitud)<1e-7)
})
test('10 · progresión de la carga entre talón y antepié',()=>{
 const perfil={c:{z:3},borde:[2.8,2.85,3.1,3.2].map(z=>({z}))},v={inicio:2,fin:7}
 const a=[2,3,4,5,6].map(f=>progresion10(perfil,v,f,.85))
 assert.equal(a[2],0)
 assert.ok(a[0]<0&&a[4]>0&&a.slice(1).every((x,i)=>x>a[i]))
})
test('10 · la falange flexiona en vuelo y conserva las dos anclas',()=>{
 const rig={limbs:[{b:()=>({offset:{z:.18}})}],scale:1}
 const muestra=()=>({feet:[{p:[0,0,0],pitch:0}]})
 const planes=Array.from({length:18},muestra)
 const apoyos=[{lado:'Left',inicio:1,fin:4},{lado:'Left',inicio:14,fin:17}]
 const info=pies10(planes,rig,apoyos,{ajuste:{},recepciones:[16]})
 assert.ok(info.lista[0].pico>10)
 for(const i of [1,2,3,14,15,16])assert.deepEqual(planes[i],muestra())
 assert.ok(planes[5].feet[0].dedo<0)
})
test('10 · observaciones de las siluetas y choques cambian las propuestas',()=>{
 const base={talon:1,resorte:.68,valla:0,bajada:0,velocidad:20,margen:0,absorcion:0}
 const ajuste=proponer10([],base)
 const r={ajuste,vision:{recomendaciones:['amortiguar','suavizar_piernas'],valido:true,coste:2},pico:4,avisos:[],choques:[],suelo:0,cantidad:5,viable:true,angulo:35,aceleracion:31,rms:7,picoBrazo:26,carga:.2}
 const a=proponer10([r],base)
 assert.ok(a.absorcion>0&&a.velocidad<20)
 assert.equal(proponer10([{...r,choques:[0]}],base).valla,1)
 assert.equal(evaluar10({...r,viable:false}),null)
 assert.equal(evaluar10({...r,carga:NaN}),null)
 assert.throws(()=>elegir10([{...r,avisos:['deslizamiento']}]))
 assert.equal(elegir10([r,{...r,picoBrazo:42}]),r)
})
const carpeta=process.env.OCTORIG_TEST_CIRCUITO10
test('10 · seis GLB con flexión, control muscular, apoyo y auditoría sin marcadores',{skip:!carpeta},()=>{
 const json=n=>JSON.parse(leer(path.join(carpeta,n)))
 for(const i of [0,1,2])for(const idioma of ['es','en']){
  const k=i+'-'+idioma,r=json('Control/accion-'+k+'.json')
  assert.equal(r.fisica.viable,true)
  assert.ok(avance10(r.fisica)>.1)
  for(const z of r.fisica.serie)if(z.planta){
   const {talonN,medioN,puntaN}=z.planta
   assert.ok(Math.min(talonN,medioN,puntaN)>-.00001)
   assert.ok(Math.abs(talonN+medioN+puntaN-z.fuerzaN[1])<.00001)
  }
  const {pies,musculos,aprendizaje}=r.accion.locomocion
  assert.ok(pies.lista.filter(q=>q.pico>5).length>=8)
  assert.equal(musculos.serie.length,349)
  assert.ok(musculos.picoM>0&&musculos.picoM<.05)
  assert.equal(aprendizaje.capturas,13)
  assert.equal(r.recepciones.resumen.conAvisos,0)
  assert.ok(r.accion.dinamica.brazos.correccionMaxGrados>0)
  const v=json('Movimiento/'+k+'/vision.json')
  assert.ok(v.valido&&v.vistas.lateral.cuadros===348&&v.vistas.oblicua.cuadros===348)
 }
})
