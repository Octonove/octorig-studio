// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {BoxGeometry} from 'three'
import {interiorMetacarpo,regularTransicion} from '../src/manos31.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {juzgar} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

function caja(){
 const geo=new BoxGeometry(.06,.08,.04).translate(.21,.48,0)
 const t=Uint32Array.from(geo.index.array)
 return {p:geo.attributes.position.array,m:{tri:{count:t.length,start:0,stride:4},raw:Buffer.from(t.buffer)}}
}
function base(){
 const nombres=['Pinky1','Ring1','Pinky2']
 const puntos=[[.21,.485,.022],[.21,.485,.005],[.21,.465,.018]]
 const joints=nombres.map((n,k)=>({name:'LeftHand'+n,position:puntos[k]}))
 return {pose:'A',joints,manos:[{s:1,lado:'Left',muneca:[-.525,.21,0],
   dedos:[[],[],[],[],[[-.485,.21,.022],[-.465,.21,.018]]]}]}
}
test('La base exterior sólo se contrae hacia una sección dentro de la malla',()=>{
 const fit=base(),{p,m}=caja()
 const [r]=interiorMetacarpo(p,1,m,fit,{fuera:['LeftHandPinky1']})
 assert.equal(r.hueso,'LeftHandPinky1')
 const z=fit.joints[0].position[2]
 assert.ok(z<.02&&z>.005)
 assert.equal(fit.manos[0].dedos[4][0][2],z)
 assert.ok(r.delta>0&&r.delta<=.008)
})
test('Una palma lejana no absorbe una base de dedo ni produce nuevas ramas',()=>{
 const fit=base(),{p,m}=caja()
 fit.joints[0].position[2]=.091
 const antes=structuredClone(fit)
 assert.deepEqual(interiorMetacarpo(p,1,m,fit,{fuera:['LeftHandPinky1']}),[])
 assert.deepEqual(fit,antes)
 assert.deepEqual(regularTransicion(p,1,m,{pose:'vertical',joints:fit.joints},{metrics:{}}),[])
})
test('La transición conserva dos superficies muy próximas separadas por aire',()=>{
 const p=[],caras=[]
 for(const x of [.2,.2001]){
   for(let j=0;j<10;j++)for(let k=0;k<8;k++){
    const n=p.length/3
    p.push(x,.495+j*.003,k*.003)
    if(j&&k)caras.push(n-9,n-8,n,n,n-1,n-9)
   }
 }
 const t=Uint32Array.from(caras)
 const modelo={tri:{start:0,stride:4,count:t.length},raw:Buffer.from(t.buffer)}
 const joints=[{name:'LeftHand',position:[.2,.49,0]},{name:'LeftForeArm',position:[.2,.64,0]},{name:'Hips'}]
 const indices=new Uint16Array(160*4),weights=new Float32Array(160*4)
 for(let i=0;i<160;i++){indices[i*4]=i>=80?2:i<40?0:1;weights[i*4]=1}
 const datos={indices,weights,metrics:{mangas:{unidas:['Left']}}}
 const [r]=regularTransicion(p,1,modelo,{pose:'vertical',manos:[],joints},datos)
 assert.ok(r.fusion)
 assert.ok(weights[4*39]<1&&weights[4*39]>0)
 for(let i=0;i<160;i++){
   let suma=0
   for(let k=i*4;k<i*4+4;k++)if(weights[k]){
     suma+=weights[k]
     assert.equal(indices[k]===2,i>=80)
   }
   assert.ok(Math.abs(suma-1)<1e-6)
 }
})

const raiz=new URL('../../../../work/v30/',import.meta.url)
const datos=p=>JSON.parse(readFileSync(p))
for(const i of [1,2]){
 const lista=new URL('reparto.json',raiz),reloj=new URL('pase/datos/'+i+'.json',raiz)
 const fuente=existsSync(lista)&&new URL(datos(lista)[i-1].archivo,raiz)
 test('Escaneo 30/'+i+' · piel, influencia y prueba física de la mano',
 {skip:!fuente||!existsSync(fuente)||!existsSync(reloj)},async()=>{
   const rig=await rigBody(readFileSync(fuente),{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true,rescate:true})
   const {opciones,report,cues}=datos(reloj)
   const op={...opciones,...report.tiempo,energia:cues.energy,dinamico:true,intensidad:1,rescate:true,referencia:seleccionarReferencia(ciclos,{...opciones,intensidad:1})}
   const toma=interpretarCuerpo(rig.bytes,op)
   const m=juzgar(toma,{tiempo:op,rig:rig.report})
   const estado=rig.report.anatomia.reconstruccion.transicion
   assert.equal(estado.rechazo,false)
   assert.ok(estado.cambios.every(a=>a.retencion>=.5))
   assert.ok(rig.report.weights.maxWeightError<1e-5)
   assert.deepEqual(rig.report.weights.unused,[])
   assert.ok(m.causas.includes('Mano sin influencia de falanges'))
   assert.ok(m.outliers/m.edges<.001&&m.maximo<8)
   if(i===1){
     const pinza=toma.report.interaccion.pinza
     assert.ok(pinza.resumen.viable)
     assert.equal(pinza.barrido.despues,0)
     assert.ok(pinza.resumen.oposicion)
   }else{
     assert.deepEqual(estado.munecasFijas,['Right'])
     assert.equal(rig.report.weights.passive.length,30)
   }
 })
}
