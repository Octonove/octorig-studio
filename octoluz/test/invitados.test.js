// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {invitado} from '../src/invitados.js'

// Un segundo PCM mono. LIST representa los metadatos de las exportaciones de voz.
function pista(){
 const w=Buffer.alloc(48056)
 w.write('RIFF',0);w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8)
 w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22)
 w.writeUInt32LE(24000,24);w.writeUInt32LE(48000,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34)
 w.write('LIST',36);w.writeUInt32LE(4,40);w.write('INFOdata',44);w.writeUInt32LE(48000,52)
 return w
}
function entrada(extra={}){
 const cab=Buffer.from(JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:4}],...extra}))
 const largo=(cab.length+3)&~3
 const b=Buffer.alloc(largo+32,32)
 b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(largo,12)
 b.write('JSON',16);cab.copy(b,20)
 b.writeUInt32LE(4,largo+20);b.writeUInt32LE(0x004e4942,largo+24)
 return b
}
const cues={duration:1,mouthCues:[{start:0,end:1,value:'B'}]}
test('El invitado reconoce LIST y descarta esqueletos, clips o formas anteriores',async()=>{
 const wav=pista(),antes=Buffer.from(wav)
 for(const extra of [{skins:[{}]},{animations:[{}]},{meshes:[{primitives:[{targets:[{}]}]}]}]){
  await assert.rejects(invitado(entrada(extra),{wav,cues}),/estático/)
 }
 assert.deepEqual(wav,antes)
})
test('Respetar dos segundos de entrada y tiempo suficiente para la frase',async()=>{
 for(const t of [{entrada:-1},{habla:47},{entrada:42,habla:85},{frames:72},{frames:721}]){
  await assert.rejects(invitado(entrada(),{wav:pista(),cues,...t}),/Reloj incompatible/)
 }
})
test('Rechazar una pista truncada y visemas incompatibles antes del rig',async()=>{
 await assert.rejects(invitado(entrada(),{wav:pista().subarray(0,-2),cues}),/WAV mono/)
 await assert.rejects(invitado(entrada(),{wav:pista(),cues:{...cues,duration:1.5}}),/duración no coincide/)
 await assert.rejects(invitado(entrada(),{wav:pista(),cues:{duration:1,mouthCues:[{start:0,end:1,value:'Z'}]}}),/desconocidas/)
})
