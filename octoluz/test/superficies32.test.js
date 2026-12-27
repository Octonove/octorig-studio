// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {separarSuperficies,ramasBajas} from '../src/superficies32.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {juzgar} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

function modelo(h=1,simetrico=true){
 const p=[],caras=[],etiquetas=[]
 // El duplicado de la fila de transición equivale a una costura UV.
 function tira(x,y0,y1,etiqueta,ancho=.025){
  for(let y=0;y<14;y++)for(let j=0;j<12;j++){
    const i=etiquetas.push(etiqueta)-1
    p.push((x+ancho*j/11)*h,(y0+(y1-y0)*y/13)*h,0)
    if(y&&j)caras.push(i-13,i-1,i-12,i-12,i-1,i)
  }
 }
 tira(-.15,.42,.49,'RightHand')
 tira(-.15,.49,.665,'RightForeArm')
 if(simetrico)tira(.125,.42,.665,'LeftHand')
 tira(-.12499,.1,.765,'Hips',.15499)
 const t=Uint32Array.from(caras)
 const modelo={tri:{start:0,stride:4,count:t.length},raw:Buffer.from(t.buffer)}
 const joints=[]
 const poner=(name,x,y)=>joints.push({name,position:[h*x,h*y,0]})
 for(const [i,n] of ['Hips','Spine','Spine1','Spine2','Neck','Head'].entries())
    poner(n,0,[.48,.57,.65,.71,.8,.86][i])
 for(const lado of ['Left','Right']){
  const s=lado==='Left'?1:-1
  for(const [i,n] of ['Hand','ForeArm','Arm','Shoulder','UpLeg','Leg'].entries())
   poner(lado+n,s*[.138,.14,.12,.08,.04,.05][i],[.46,.60,.755,.765,.455,.25][i])
 }
 const indices=new Uint8Array(etiquetas.length*4),weights=new Float32Array(indices.length)
 for(const [i,n] of etiquetas.entries()){
   indices[i*4]=(i%2===0&&n==='RightHand')?0:joints.findIndex(a=>a.name===n)
   weights[i*4]=1
 }
 return {p,t,modelo,fit:{pose:'vertical',joints},datos:{indices,weights,metrics:{passive:Array(30)}}}
}

test('Las costuras coincidentes se sueldan para analizar la rama y el aire entre capas la separa',()=>{
 for(const h of [.3,1,7]){
  const {p,t}=modelo(h)
  const {rama,componentes}=ramasBajas(p,h,t,[[.138,.46,0],[-.138,.46,0]],.6651)
  assert.equal(componentes[1].nodos,324)
  assert.ok(rama.slice(0,336).every(v=>v===2))
  assert.ok(rama.slice(336,504).every(v=>v===1))
  assert.ok(rama.slice(504).every(v=>v===0))
 }
})
test('Los pesos de cadera salen de la rama independiente sin cambiar posiciones ni índices de triángulos',()=>{
 const {p,t,modelo:m,fit,datos}=modelo()
 const antes=p.slice(),tri=t.slice()
 const r=separarSuperficies(p,1,m,fit,datos)
 assert.equal(r.rechazo,false)
 assert.ok(r.despues.pico<r.antes.pico&&r.despues.bruscas===0)
 assert.deepEqual(p,antes);assert.deepEqual(t,tri)
 const {indices,weights}=datos
 for(let i=0;i<weights.length;i+=4){
   let suma=0
   for(let j=i;j<i+4;j++){
    assert.ok(weights[j]>=0)
    suma+=weights[j]
    if(i<168*4&&weights[j]>0)assert.match(fit.joints[indices[j]].name,/^Right(Hand|ForeArm)$/)
   }
   assert.ok(Math.abs(suma-1)<1e-6)
 }
 assert.equal(separarSuperficies(p,1,m,fit,datos),undefined)
})
test('Sin evidencia para la mano opuesta se revierte la propuesta y se conserva la articulación previa',()=>{
 const {p,modelo:m,fit,datos}=modelo(1,false)
 const w=datos.weights.slice(),j=datos.indices.slice()
 assert.ok(separarSuperficies(p,1,m,fit,datos).rechazo)
 assert.deepEqual(datos.weights,w);assert.deepEqual(datos.indices,j)
 datos.metrics.passive=Array(15)
 assert.equal(separarSuperficies(p,1,m,fit,datos),undefined)
})

const raiz=new URL('../../../../work/v31/',import.meta.url)
const ficha=n=>JSON.parse(readFileSync(n))
for(const i of [1,2]){
 const lista=new URL('reparto.json',raiz),reloj=new URL('pase/datos/'+i+'.json',raiz)
 const fuente=existsSync(lista)&&new URL(ficha(lista)[i-1].archivo,raiz)
 test('Escaneo con manga cerrada 31/'+i+' · pesos y aristas al actuar',
 {skip:!fuente||!existsSync(fuente)||!existsSync(reloj)},async()=>{
   const rig=await rigBody(readFileSync(fuente),{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true,rescate:true})
   const {opciones,report,cues}=ficha(reloj)
   const op={...opciones,...report.tiempo,energia:cues.energy,dinamico:true,intensidad:1,rescate:true,referencia:seleccionarReferencia(ciclos,{...opciones,intensidad:1})}
   const toma=interpretarCuerpo(rig.bytes,op)
   const m=juzgar(toma,{tiempo:op,rig:rig.report})
   const r=rig.report.anatomia.superficies
   assert.equal(r.rechazo,false)
   assert.ok(r.despues.pico<r.antes.pico)
   assert.ok(r.ramas.some(Boolean))
   assert.ok(rig.report.weights.maxWeightError<1e-5)
   assert.deepEqual(rig.report.weights.unused,[])
   assert.ok(m.outliers/m.edges<.001&&m.maximo<8)
   assert.equal(rig.report.weights.passive.length,30)
 })
}
