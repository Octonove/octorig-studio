import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prepararVoz} from '../src/performance.js'
import {estacion,postes} from '../src/performance-scene.js'
import {installPerformance} from '../src/performance-mcp.js'
import {z} from 'zod'
const wav=Buffer.alloc(44+48000)
wav.write('RIFF');wav.write('WAVEfmt ',8);wav.write('data',36)
for(const [i,n] of [[4,48036],[16,16],[24,24000],[28,48000],[40,48000]])wav.writeUInt32LE(n,i)
for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])wav.writeUInt16LE(n,i)
wav.fill(62,44)
const datos={duration:1,mouthCues:[{start:0,end:.3,value:'X'},{start:.3,end:1,value:'D'}]}
test('La voz conserva cada muestra entre dos pasos de dos segundos',()=>{
  const {wav:salida,cues,tiempo}=prepararVoz(wav,datos)
  assert.equal(tiempo.frames,120)
  assert.equal(cues.mouthCues[1].start,2.3)
  assert.equal(cues.energy.length,120)
  assert.deepEqual(salida.subarray(96044,144044),wav.subarray(44))
  assert.ok(!salida.subarray(44,96044).some(Boolean)&&!salida.subarray(144044).some(Boolean))
  assert.equal(datos.mouthCues[1].start,.3)
})
test('Las pausas añadidas no deben ocultar visemas fuera de la toma',()=>{
  for(const [start,end] of [[-.25,.25],[0,1.4],[.3,.3]]){
    assert.throws(()=>prepararVoz(wav,{duration:1,mouthCues:[{start,end,value:'A'}]}))
  }
  assert.throws(()=>prepararVoz(wav,{...datos,duration:7}))
  assert.throws(()=>prepararVoz(wav,datos,30))
})
test('Plano general y acercamiento comparten actor, reloj y geometría',()=>{
  const {tiempo}=prepararVoz(wav,datos)
  const r={tiempo,rig:{height:1.78},movimiento:{raiz:Array.from({length:120},(_,i)=>[0,1,i/100])}}
  const [a,b]=[false,true].map(general=>estacion('viajero.glb','voz.wav',r,{general}))
  assert.equal(a.objects[0].clip,'actuacion')
  assert.deepEqual(a.objects,b.objects)
  assert.notDeepEqual(a.keys,b.keys)
  assert.equal(a.frames,120)
  assert.equal(a.voice,b.voice)
  assert.equal(postes.length,2)
})
test('La actuación MCP exige marcas y el render solo arranca bajo petición',()=>{
  installPerformance((nombre,_,schema)=>{
    assert.equal(nombre,'octorig_actuar')
    const args=z.object(schema),entrada={file:'a.glb',voice:'b.wav'}
    assert.throws(()=>args.parse(entrada))
    assert.equal(args.parse({...entrada,cues:datos}).render,false)
  },()=>{})
})
