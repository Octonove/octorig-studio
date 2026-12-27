// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {perfilDePisadas} from '../src/bipedo-accion.js'
import {acoplar,auditarFisica} from '../src/body-coupled.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

test('Acelerar y frenar con la huella más corta, independientemente de la escala',()=>{
  const modelo=(a,b)=>({suelas:[[0,1],[2,3]],puntos:[0,0,0,0,0,a,0,0,0,0,0,b]})
  const corta=perfilDePisadas(modelo(.11,.24),.32)
  assert.deepEqual(corta,corta.slice().reverse())
  assert.deepEqual(corta,perfilDePisadas(modelo(.48,.22),.64))
  assert.ok(corta[1]>0&&corta[1]<corta[2]&&corta[2]<corta[3])
  assert.deepEqual(perfilDePisadas(modelo(.23,.24),.32),[0,1,1,1,1,1,0])
  assert.throws(()=>perfilDePisadas(modelo(.2,.2),0))
})

test('El despegue y la recepción determinan la masa suspendida, con reacción cero en vuelo',()=>{
  const n=19,fps=24,a=7,b=11,vuelos=[]
  const x=new Float64Array(n)
  x[a]=.009;x[b]=-.008
  const poligono=[[-.05,-.08],[-.05,.08],[.05,.08],[.05,-.08]].map(([x,z])=>({x,z,pata:0}))
  for(let i=a+1;i<b;i++)vuelos[i]={a,b,u:(i-a)/(b-a),pesos:[1]}
  const soportes=Array.from({length:n},(_,i)=>vuelos[i]?[]:poligono)
  const ajuste=acoplar({n,D:1,escala:1,fps,vuelos,soportes,
    mover:(i,j,t)=>{if(!vuelos[i])x[i]+=.006*t},
    leer:i=>({p:[new Vector3(x[i],1,0)],modelos:[[1]],quieto:false})})
  assert.ok(ajuste.historial[0].max>.1)
  assert.ok(ajuste.final.max<.001)
  const serie=soportes.map((soporte,i)=>{
    const u=(i-a)/(b-a)
    const p=vuelos[i]?new Vector3((1-u)*x[a]+u*x[b],1+4.905*(i-a)*(b-i)/fps**2,0):new Vector3(x[i],1,0)
    return {p:[p],pesos:[1],soporte}
  })
  const r=auditarFisica(serie,{fps,patas:1,vuelo:[8,9,10]})
  assert.equal(r.viable,true)
  assert.ok(r.residuoVuelo<1e-8)
  assert.equal(r.muestras,14)
})

for(const [lote,id,accion] of [[24,1,'correr'],[23,2,'llevar']]){
  const ruta=n=>new URL('../../../../work/'+n,import.meta.url)
  const glb=ruta('ciego'+lote+'/'+id+'.glb')
  const entrada=ruta('v'+lote+'1/pase/datos/'+id+'.json')
  test('Regresión abierta '+lote+'/'+id+' · '+accion,{skip:![glb,entrada].every(existsSync)},async()=>{
    const {report:r,cues,opciones}=JSON.parse(readFileSync(entrada))
    const rig=await rigBody(readFileSync(glb),{height:1.78,up:'+Y',front:'+Z',tejidos:true})
    const {report:m}=interpretarCuerpo(rig.bytes,{...r.tiempo,energia:cues.energy,dinamico:true,accion,animo:r.animo,
      giro:accion==='llevar'?opciones.giro:undefined,referencia:seleccionarReferencia(ciclos,{accion,animo:r.animo})})
    assert.ok(m.fisica.viable)
    assert.equal(m.fisica.sinReparto,0)
    assert.equal(m.medicion.envolventes.propio.frames,0)
    assert.ok(m.medicion.deslizamientoMax<.005)
    if(accion==='correr'){
      assert.ok(m.avance>2&&m.direccion.pasosPorTramo===6)
      assert.ok(m.fisica.vuelo>10&&m.fisica.residuoVuelo<.002)
      assert.ok(m.medicion.zmp.marcha.max<=.03)
    }else{
      const p=m.interaccion.pinza
      assert.ok(p.resumen.viable&&p.resumen.oposicion)
      assert.ok(p.muestras.length>50&&p.muestras.every(q=>q.oposicion<=-.25&&q.disponible>=q.necesaria&&!q.cruces&&!q.penetran))
    }
  })
}
