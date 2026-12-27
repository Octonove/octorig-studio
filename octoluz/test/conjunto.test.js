// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {mezclar} from '../src/conjunto.js'
import {planificar} from '../src/posada.js'
function fragmento(){
 const b=Buffer.alloc(2044)
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
 b.write('data',36);b.writeUInt32LE(2000,40);b.writeInt16LE(-550,44)
 return b
}
test('El reloj de diálogo pone cada ataque en la muestra correspondiente',()=>{
 const audio=fragmento()
 const doblaje=[1,4,8].map(habla=>({audio,habla}))
 const {bytes,tramos}=mezclar(doblaje,10,[])
 assert.equal(bytes.length,20044)
 assert.deepEqual(tramos.map(t=>t.fin),[2,5,9])
 for(const {habla} of doblaje)assert.ok(bytes.readInt16LE(44+habla*2000)<-20000)
 assert.ok(audio.equals(fragmento()))
 assert.deepEqual(bytes,mezclar(doblaje,10,[]).bytes)
})
test('Detiene solapes, desbordamientos, silencio y WAV dañados',()=>{
 const voz={habla:3,audio:fragmento()}
 assert.throws(()=>mezclar([voz,voz],10,[]),/solapes/)
 assert.throws(()=>mezclar([voz],3,[]),/solapes/)
 for(const audio of [fragmento().subarray(0,2000),fragmento().fill(0,44),fragmento().fill(0,24,28),fragmento().fill(0,0,4)])
  assert.throws(()=>mezclar([{...voz,audio}],10,[]))
})
const orco={file:'orco.glb',habla:65}
const actores=[{perfil:'bipedo',file:'uno.glb',foco:[0,1.58,.85],marca:[0,0,.7],habla:220},
 {perfil:'cuadrupedo',file:'dos.glb',foco:[.1,.9,.95],marca:[0,0,.22],habla:320}]
const montar=(lista=actores)=>planificar(orco,lista,'posada.glb','pista.wav',425)
test('Tres actuaciones simultáneas y contraplanos ligados a las caras',()=>{
 const s=montar(),k=s.keys.filter(k=>k.channel==='target')
 assert.equal(s.objects.filter(o=>o.clip).length,3)
 assert.equal(k.at(-1).frame,424)
 assert.equal(k.filter((x,i)=>i>0&&x.frame===k[i-1].frame+1).length,8)
 const otros=structuredClone(actores)
 otros[1].foco[1]+=.15
 const t=montar(otros).keys.filter(v=>v.frame===320&&v.channel==='target')[0].value
 assert.ok(Math.abs(t[1]-k.find(v=>v.frame===320).value[1]-.15)<1e-8)
 assert.throws(()=>montar([...otros].reverse()),/reparto/)
})
