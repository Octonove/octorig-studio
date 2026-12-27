// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {existsSync,readFileSync} from 'node:fs'
import {acoplar,auditarFisica,huellaConvexa,reaccion} from '../src/body-coupled.js'
import {acondicionarPlantas} from '../src/body-sole.js'
import {avancePie,cicloHumano} from '../src/bipedo-accion.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {rigBody} from '../src/body.js'
import {rigCuadrupedo,actuarCuadrupedo,medirCuadrupedo} from '../src/quad.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

const V=(...a)=>new Vector3(...a)
const cerca=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' ≠ '+y)
const suelo=[[-.1,-.15,0],[-.1,.15,0],[.1,-.15,1],[.1,.15,1]].map(([x,z,pata])=>({x,z,pata}))

test('0.22 · Presión con carga transferida y reserva interior sin falsear el apoyo',()=>{
  const p=[V(0,1.05,0),V(.31,.75,.19)]
  const {y,mx,mz}=reaccion(p,p,p,[1,.1],24)
  cerca(y,9.81*1.1);cerca(mx/y,.31/11);cerca(mz/y,.19/11)
  const d=huellaConvexa(suelo)
  cerca(d(.1,.15).d,0)
  cerca(d(.12,.15).d,.02)
  cerca(huellaConvexa(suelo,.1)(.1,.15).d,Math.hypot(.01,.015))
  assert.equal(huellaConvexa([suelo[1],suelo[1],suelo[2]]),null)
})

test('0.22 · Rechaza tracción, presión exterior y fricción insuficiente, distingue el vuelo',()=>{
  const q=(x,y=1,soporte=suelo)=>({p:[V(x,y,0)],pesos:[1],soporte})
  const medir=(filas,op={})=>auditarFisica(filas,{fps:24,patas:2,...op})
  const estable=medir([q(0),q(0),q(0)])
  assert.equal(estable.viable,true)
  cerca(estable.serie[0].normalPorApoyo[0],4.905)
  const fuera=medir([q(.15),q(.15),q(.15)])
  assert.equal(fuera.viable,false);cerca(fuera.errorPresionMax,.05)
  const traccion=medir([q(0),q(0,1.02),q(0)])
  assert.equal(traccion.sinCompresion,1)
  const resbala=medir([q(0),q(0),q(.001)],{mu:.03})
  assert.equal(resbala.excesosFriccion,1)
  assert.equal(resbala.sinReparto,0)
  assert.equal(resbala.viable,false)
  const a=medir([q(0),q(0,1+4.905/24**2,[]),q(0)],{vuelo:[1]})
  assert.equal(a.vuelo,1);cerca(a.residuoVuelo,0)
  assert.equal(a.muestras,0);assert.equal(a.viable,false)
})

test('0.22 · El solucionador acoplado reduce la sacudida sin modificar el polígono',()=>{
  const n=19,x=new Float64Array(n),z=new Float64Array(n)
  x[8]=.005;z[9]=-.006
  const sinCambios=structuredClone(suelo)
  const ajuste=acoplar({n,D:2,escala:1,fps:24,soportes:Array(n).fill(suelo),
    mover:(i,j,dt)=>{(j?z:x)[i]+=.005*dt},
    leer:i=>({p:[V(x[i],1,z[i])],modelos:[[1]],quieto:true})})
  assert.ok(ajuste.historial[0].max>.25)
  assert.ok(ajuste.final.max<.001)
  assert.deepEqual(suelo,sinCambios)
})

test('0.22 · Compresión de planta conserva el orden vertical, normales y la parte superior',()=>{
  const p=[],n=[]
  for(const s of [-1,1])for(const x of [.1,.14,.18])for(const z of [-.1,0,.1]){
    p.push(s*x,z===.1?0:.004,z);n.push(.6,-.8,0)
  }
  for(const y of [.001,.003,.008,.024,.4]){p.push(.105,y,.05);n.push(.6,-.8,0)}
  const antes=p.slice(),q=acondicionarPlantas(p,1.75,n)
  assert.ok(q.every(a=>a.modificados>0&&a.despues>a.antes&&a.maximo<.009))
  assert.deepEqual(p.slice(-6),antes.slice(-6))
  for(let i=0;i<n.length;i+=3){
    cerca(Math.hypot(n[i],n[i+1],n[i+2]),1)
    if(i>n.length-15)assert.ok(p[i+1]>p[i-2])
  }
  const plana=antes.map((v,k)=>k%3===1&&v<.005?0:v),original=plana.slice()
  acondicionarPlantas(plana,1.75)
  assert.deepEqual(plana,original)
})

test('0.22 · Cinco referencias completas, gesto periódico y velocidad continua',()=>{
  assert.equal(Object.keys(ciclos).length,5)
  for(const r of Object.values(ciclos)){
    const c=cicloHumano(r)
    for(const fase of [.125,1,1.75]){
      const x=c.gestos(fase)
      assert.equal(x.length,6)
      assert.deepEqual(x,c.gestos(fase+2))
    }
    assert.throws(()=>cicloHumano({...r,gestos:[[0]]}),/Referencia/)
  }
  assert.equal(seleccionarReferencia(ciclos,{accion:'llevar'}),ciclos['07_05'])
  assert.equal(seleccionarReferencia(ciclos,{accion:'correr',intensidad:1}),ciclos['09_03'])
  for(let i=0;i<=100;i++){
    const t=i/100
    cerca(avancePie(t)+avancePie(1-t),1)
    assert.ok(avancePie(t)>=avancePie(t-.01))
  }
})

for(const [id,accion] of [[1,'llevar'],[2,'caminar'],[3,'girar'],[4,'saltar']]){
  const glb=new URL('../../../../work/ciego21/'+id+'.glb',import.meta.url)
  const datos=new URL('../../../../work/v21/pase/datos/'+id+'.json',import.meta.url)
  test('0.22 · Relectura independiente y control anterior '+id+' · '+accion,
    {skip:!existsSync(glb)||!existsSync(datos)},async()=>{
      const {report:r,cues}=JSON.parse(readFileSync(datos)),q=id>2
      const rig=await(q?rigCuadrupedo:rigBody)(readFileSync(glb),{height:q?1.15:1.78,up:'+Y',front:'+Z',tejidos:true})
      const {bytes,report:m}=(q?actuarCuadrupedo:interpretarCuerpo)(rig.bytes,{...r.tiempo,accion,
        energia:cues.energy,animo:r.animo,referencia:q?undefined:seleccionarReferencia(ciclos,{accion,animo:r.animo})})
      const a=q?medirCuadrupedo(bytes,m):m.medicion
      assert.equal(m.fisica.viable,true)
      assert.equal(a.fisica.viable,true)
      assert.equal(a.fisica.muestras+a.fisica.vuelo,m.frames-2)
      assert.equal(a.fisica.muestras,m.fisica.muestras)
      assert.ok(a.deslizamientoMax<.005)
      if(accion==='llevar'){
        assert.ok(a.fisica.masaKg>0)
        assert.ok(m.interaccion.alzada>.08)
        assert.equal(a.segmentos.resumen.sinReparto,0)
      }
    })
}
