import test from 'node:test'
import assert from 'node:assert/strict'
import {guia,orientar,comprobarGuia} from '../src/guia-ia.js'
import {evaluarPareja} from '../src/voz-pareja.js'
import {aislarRostro} from '../src/adaptacion.js'
import {revisarCostura} from '../src/reconstruir-boca.js'
test('La IA puede especificar los labios sin inventar ojos bajo una visera',()=>{
 const g={hash:'a'.repeat(64),boca:[340,331],comisuras:[[290,322],[390,322]]}
 assert.deepEqual(guia.parse(g),g)
 assert.throws(()=>guia.parse({hash:g.hash,boca:g.boca}))
 const forma={eyes:[{center:[-.02,.94,.06]},{center:[.02,.94,.06]}],mouths:[{kind:'lips',center:[.01,.85,.04]}]}
 const puntos=[null,null,[0,.9,.07]]
 puntos.apoyo={ancho:.04,curva:.002,visibles:[3,2,2]}
 const rig={height:1,transform:{turnY:0,sourceUp:'+Y',sourceFront:'+Z',scale:1,origin:[0,0,0]}}
 const cambios=orientar(forma,puntos,rig,true)
 assert.equal(comprobarGuia(forma,cambios,1)[2].despues,0)
 assert.equal(forma.mouths[0].width,.04)
 assert.equal(forma.eyes[0].center[1],.94)
})
test('Si la nueva marcha empeora permite aislar solo la corrección oral',()=>{
 assert.ok(aislarRostro({veto:['contactos'],mejoras:['centroLabial']}))
 assert.ok(!aislarRostro({veto:['ojos'],mejoras:['centroLabial']}))
 assert.ok(!aislarRostro({veto:['contactos'],mejoras:['pinza']}))
})
test('El control de tejido detecta inversión y corte insuficiente',()=>{
 const d={POSITION:{a:[-.1,0,0,-.1,0,0,0,0,0,0,0,0,.1,0,0,.1,0,0]}}
 const borde=[[[0,1],[2,3]],[[2,3],[4,5]]]
 const probar=(y,b=borde)=>revisarCostura(d,b,{width:1,center:[0,0,0]},[new Map([0,2,4].map(i=>[i,[0,y,0]]))],0,{},{},2)
 assert.deepEqual(probar(.2).alertas,[])
 assert.ok(probar(-.1).alertas.includes('Inversión de labios'))
 assert.ok(probar(.2,[]).alertas.includes('Costura central insuficiente'))
})
test('La procedencia, el oído y el registro son controles separados',()=>{
 const a={referencia:'A',wav:'uno',firma:{medianaHz:101}}
 const b={...a,wav:'dos'}
 assert.equal(evaluarPareja(a,b,'A','compatible').estado,'compatible')
 for(const [x,e]of [[b,'pendiente'],[a,'compatible'],[{...b,referencia:'B'},'compatible'],[{...b,firma:{medianaHz:220}},'compatible']])assert.equal(evaluarPareja(a,x,'A',e).estado,'revisar')
})