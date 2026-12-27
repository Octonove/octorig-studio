// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {resolverZMP,barrerCaja,profundidadBarrida} from '../src/body-dynamics.js'
import {islas} from '../src/body-islands.js'
import {intencion} from '../src/performance-expression.js'
import {installPerformance} from '../src/performance-mcp.js'
import {z} from 'zod'
test('La presión de referencia se reconstruye desde la aceleración y la posición',()=>{
 const objetivo=[0,.03,.095,.15,.13,.06,0],h=.88,fps=24,c=resolverZMP(objetivo,h,fps)
 for(let i=1;i<c.length-1;i++){
   const p=c[i]-h/9.81*(c[i+1]+c[i-1]-2*c[i])*fps*fps
   assert.ok(Math.abs(p-objetivo[i])<1e-10)
 }
 assert.throws(()=>resolverZMP([0,NaN,0],h,fps))
})
test('Caja estrecha y manos que se cruzan entre dos poses libres',()=>{
 const a={min:[-.1,-.1,-.1],max:[.1,.1,.1]}
 assert.ok(Math.abs(barrerCaja([1,0,0],[-1,0,0],a)-.45)<1e-8)
 assert.equal(barrerCaja([1,1,1],[-1,1,1],a),null)
 const bola=x=>({p:{x,y:0,z:0},prev:{x:-x,y:0,z:0},r:.05})
 assert.equal(profundidadBarrida(bola(1),bola(-1)),.1)
})
test('Unir costuras de UV sin soldar un accesorio aislado',()=>{
 const puntos=[0,0,0,1,0,0,0,1,0,0,1,0,1,1,0,1,0,0,0,0,2,1,0,2,1,1,2]
 assert.deepEqual(islas(puntos,[0,1,2,3,4,5,6,7,8],2).map(p=>p.ids.length),[6,3])
})
test('Ritmo y duración de vocales distinguen las tres indicaciones de actuación',()=>{
 const datos=n=>({mouthCues:Array.from({length:n},()=>({value:'B'}))})
 assert.equal(intencion(datos(2),1),'atento')
 assert.equal(intencion(datos(5),1),'sereno')
 assert.equal(intencion(datos(7),1),'alegre')
})
test('MCP separa inferencia de especie, indicación artística y estatura',()=>{
 installPerformance((nombre,_,schema)=>{
    const args=z.object(schema),entrada={file:'a.glb',voice:'b.wav',cues:{duration:1,mouthCues:[{start:0,end:1,value:'D'}]}}
    assert.equal(args.parse(entrada).perfil,'auto')
    assert.equal(args.parse(entrada).height,undefined)
    assert.throws(()=>args.parse({...entrada,animo:'inexistente'}))
    assert.equal(args.parse({...entrada,perfil:'cuadrupedo'}).perfil,'cuadrupedo')
 },()=>{})
})
