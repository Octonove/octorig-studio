// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {suavizarCarga} from '../src/bipedo-carga.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {prepararVoz} from '../src/performance.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('Conserva las dos anclas y una velocidad constante, sin editar la trayectoria de entrada',()=>{
  const puntos=Array.from({length:31},(_,i)=>new Vector3(i*.016,1-i*.003,i*.004))
  const copia=puntos.map(p=>p.clone())
  const {nueva}=suavizarCarga(puntos,30,16)
  assert.ok(nueva.every((p,i)=>p!==puntos[i]&&p.distanceTo(puntos[i])<1e-10))
  assert.deepEqual(puntos,copia)
  assert.equal(suavizarCarga(puntos,30,9),null)
  assert.equal(suavizarCarga(puntos,0,20),null)
  assert.equal(suavizarCarga(puntos.slice(0,2),24,14),null)
})

test('Un impulso corto se reparte en el tiempo con aceleración limitada y sin cambiar las anclas',()=>{
  for(const fps of [24,30,60]){
    const puntos=Array.from({length:fps+1},(_,i)=>new Vector3(.21*i/fps,1+(i===fps/2?.07:0),0))
    const {nueva,medida}=suavizarCarga(puntos,fps,17)
    assert.deepEqual(nueva[0],puntos[0])
    assert.deepEqual(nueva.at(-1),puntos.at(-1))
    assert.ok(nueva[fps/2].y<1.04&&nueva[fps/2-1].y>1)
    for(let i=1;i<fps;i++){
      const a=nueva[i-1].clone().add(nueva[i+1]).addScaledVector(nueva[i],-2)
      a.multiplyScalar(fps*fps);a.y+=9.81
      assert.ok(a.length()<=medida.objetivo+.001)
    }
  }
})

const archivo=n=>new URL('../../../../work/'+n,import.meta.url)
const json=p=>JSON.parse(readFileSync(p))
for(const idioma of ['pase','ingles']){
  const cuerpo=archivo('ciego22/2.glb'),info=archivo('v231/'+idioma+'/datos/2.json')
  const dir=idioma==='pase'?'voces':'english'
  const wav=archivo('v231/'+dir+'/2.wav'),marcas=archivo('v231/'+dir+'/2.json')
  test('Regresión abierta 22/2 · transporte con barrido entre claves · '+idioma,
      {skip:![cuerpo,info,wav,marcas].every(existsSync)},async()=>{
    const {tiempo,cues}=prepararVoz(readFileSync(wav),json(marcas))
    const {report,opciones}=json(info)
    const {bytes}=await rigBody(readFileSync(cuerpo),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
    const {report:r}=interpretarCuerpo(bytes,{...tiempo,energia:cues.energy,dinamico:true,...opciones,accion:'llevar',
      referencia:seleccionarReferencia(ciclos,{accion:'llevar',animo:report.animo})})
    const {pinza,alzada,picoEntreClaves}=r.interaccion
    assert.ok(r.fisica.viable&&pinza.resumen.viable)
    assert.equal(r.medicion.envolventes.propio.frames,0)
    assert.ok(r.maxAngulo<22&&alzada>.08&&picoEntreClaves<.09)
    assert.ok(pinza.barrido.muestras>=350)
    assert.equal(pinza.barrido.despues,0)
    assert.ok(pinza.muestras.every(q=>q.oposicion<=-.25&&q.disponible>=q.necesaria&&!q.cruces&&!q.penetran))
  })
  const entrada=archivo('ciego25/2.glb'),voz=archivo('v251/'+idioma+'/datos/2.json')
  test('Regresión abierta 25/2 · separación del codo y apoyo de muñeca · '+idioma,
      {skip:![entrada,voz].every(existsSync)},async()=>{
    const {report:r,cues}=json(voz)
    const {bytes}=await rigBody(readFileSync(entrada),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
    const {report:m}=interpretarCuerpo(bytes,{...r.tiempo,energia:cues.energy,dinamico:true,accion:'apoyar',animo:r.animo,
      referencia:seleccionarReferencia(ciclos,{accion:'apoyar',animo:r.animo})})
    assert.ok(m.fisica.viable&&m.interaccion.disponible&&m.interaccion.excursion<.003)
    assert.equal(m.medicion.envolventes.propio.frames,0)
    assert.ok(m.maxAngulo<22&&m.medicion.deslizamientoMax<.005)
  })
}
