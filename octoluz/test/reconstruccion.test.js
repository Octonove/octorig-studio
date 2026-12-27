// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {contorno,confirmar} from '../src/face-contour.js'
import {denticion,corona,orbita} from '../src/face-reconstruct.js'

function ensayo(bigote){
  const rgb=new Uint8Array(448*448*3),z=new Float32Array(448*448)
  const v={rgb,z,px:1,top:448,point:(x,y)=>[x-224,448-y,z[y*448+x]]}
  const p={regions:{mouth:{}},mode:'beard',mouthWidth:120,mouth:[0,448-(bigote?236:264),0]}
  for(let y=0;y<448;y++)for(let x=0;x<448;x++){
    const i=y*448+x,t=x-224,h=264-.18*t
    const big=bigote&&Math.abs(t)<80&&y>h-34&&y<h-14
    const boca=Math.abs(t)<65
    rgb.set(big?[173,181,190]:boca&&Math.abs(y-h)<2?[30,7,16]:
      boca&&Math.abs(y-h)<11?[143,33,66]:[115,95,156],i*3)
    z[i]=big?19:1
  }
  const c=contorno(v,p)
  confirmar(v,p,new Uint8Array(z.length),c)
  return p
}
test('el trazo sigue ambas comisuras inclinadas bajo un bigote gris',()=>{
  const p=ensayo(true)
  assert.equal(p.mode,'beard')
  assert(Math.abs(p.mouth[1]-184)<3)
  assert(p.regions.mouth.contact[24]-p.regions.mouth.contact[0]>16)
  assert(!p.exposedTeeth)
})
test('un labio oscuro sobre piel violeta no implica pelo facial',()=>{
  assert.equal(ensayo(false).mode,'closed')
  assert.equal(contorno({}, {mode:'mask'}),undefined)
})
test('la envolvente palpebral recupera el relieve sin usar RGB',()=>{
  const superficie=(x,y)=>.012+.027*x-.52*x*x-.24*y*y
  const {evaluar,datos}=orbita(superficie,.8,1)
  assert(datos.confianza>.85)
  assert(Math.abs(evaluar(.34,.32)-superficie(.34,.32))<.004)
})
test('dos arcos de distinta profundidad producen coronas orientadas y diferenciadas',()=>{
  const a=denticion(x=>[x*.22,-.031*x*x])
  const b=denticion(x=>[0,-.01*x*x])
  assert(a.sagita>b.sagita)
  assert.equal(new Set(a.piezas.map(p=>p.tipo)).size,4)
  assert(a.piezas[0].giro<0&&a.piezas.at(-1).giro>0)
  const rejilla=(u,v,f)=>{for(let j=0;j<=v;j++)for(let i=0;i<=u;i++)f(i/u,j/v)}
  const puntos=a.piezas.map(p=>{
    const out=[]
    corona(rejilla,(q,n)=>{assert([...q,...n].every(Number.isFinite));out.push(q)},[0,0,0],[2,4,1],[],1,p)
    assert.equal(out.length,209)
    return out
  })
  assert.notDeepEqual(puntos[0],puntos[3])
})

