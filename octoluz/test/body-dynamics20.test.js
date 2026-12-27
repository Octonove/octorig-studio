// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {Vector3} from 'three'
import {presionArticulada,medirSegmentos,segmentos} from '../src/body-segments.js'
import {dirigir,actuar} from '../src/motion-direction.js'
import {choreography} from '../src/motion-curves.js'
import {rigBody} from '../src/body.js'
import {interpretarCuerpo,medirActuacion} from '../src/motion.js'
import {makeWriter,unpack} from '../src/motion-glb.js'

const cerca=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b)
const puntos=(x=0,y=1,z=0)=>segmentos.flatMap(()=>[new Vector3(x,y,z),new Vector3(x,y,z)])
const suelo=[[-1,-1,0],[-1,1,0],[1,-1,1],[1,1,1]].map(([x,z,pata])=>({x,z,pata}))

test('Dieciséis segmentos conservan masa, gravedad y presión de reposo trasladada',()=>{
  assert.equal(segmentos.length,16)
  cerca(segmentos.reduce((s,p)=>s+p.masa,0),1)
  const c=puntos(.4,1.14,-.6)
  const m=presionArticulada(c,c,c,24)
  cerca(m.presion[0],.4)
  cerca(m.presion[1],-.6)
  cerca(m.reaccion[1],9.81)
  cerca(Math.hypot(...m.inercia),0)
})

test('Un par de aceleraciones opuestas produce momento sin acelerar el centro',()=>{
  const c=puntos(),d=puntos()
  c[0].x=d[0].x=-.4
  c[1].x=d[1].x=.4
  d[0].y-=1/(24*24)
  d[1].y+=1/(24*24)
  const m=presionArticulada(c,c,d,24)
  cerca(m.reaccion[1],9.81)
  cerca(m.centro[0],0)
  cerca(m.inercia[2],.4*segmentos[0].masa)
  cerca(m.presion[0],m.inercia[2]/9.81)
  cerca(m.presion[1],0)
})

test('La presión articulada conserva las muestras sin apoyo factible',()=>{
  const medir=lista=>medirSegmentos(lista.map(masas=>({masas,soporte:suelo})),24,['L','R'])
  const fuera=medir([puntos(),puntos(.1),puntos()])
  assert.ok(fuera.muestras[0].presion[0]>1)
  assert.equal(fuera.resumen.sinReparto,1)
  assert.equal(fuera.muestras[0].normalPorPata,null)
  const vuelo=medir([puntos(),puntos(0,1.03),puntos()])
  assert.equal(vuelo.resumen.sinCompresion,1)
  assert.equal(vuelo.muestras[0].presion,null)
  const presion=medir([puntos(.5),puntos(.5),puntos(.5)])
  cerca(presion.muestras[0].normalPorPata[1],9.81*.75)
})

test('Picos de voz separados, anticipación de hombro, mirada y respuesta de muñeca',()=>{
  const reloj={inicioVoz:48,finVoz:120,fps:24}
  const energia=Array.from({length:168},(_,i)=>Number(i===63||i===91))
  const pauta=animo=>dirigir({...reloj,animo,energia})
  const alegre=pauta('alegre')
  assert.deepEqual(alegre.acentos.map(a=>[a.frame,a.mano,a.accion]),[[63,0,'presentar'],[91,1,'abrir']])
  assert.equal(pauta('atento').acentos[0].accion,'concretar')
  assert.equal(pauta('sereno').acentos[0].accion,'ofrecer')
  assert.deepEqual(dirigir({...reloj,animo:'sereno',energia:energia.map(()=>0)}).acentos,[])
  const pose=(f,p=alegre)=>{
    const m=choreography('idle',0)
    actuar(m,p,f,24,48,120,4)
    return m
  }
  assert.ok(pose(59).hands[0].lift>pose(52).hands[0].lift)
  assert.ok(pose(59).look[1]>pose(52).look[1])
  assert.ok(pose(66).hands[0].muneca>pose(59).hands[0].muneca)
  const limitada=pose(63,{...alegre,mangasUnidas:['Left']})
  assert.ok(limitada.hands[0].target[1]<pose(63).hands[0].target[1])
  assert.deepEqual(limitada.hands[1],pose(63).hands[1])
})

for(const id of [1,2]){
  const modelo=new URL('../../../../work/ciego19/'+id+'.glb',import.meta.url)
  const datos=new URL('../../../Prueba-0.19.0/datos/'+id+'.json',import.meta.url)
  test('Andén 19, dinámica, mangas y relectura independiente de la toma '+id,
    {skip:!existsSync(modelo)||!existsSync(datos)},async()=>{
      const {report:r,cues}=JSON.parse(readFileSync(datos))
      const rig=await rigBody(readFileSync(modelo),{height:r.rig.height,up:'+Y',front:'+Z',tejidos:true})
      const t=r.tiempo
      const {bytes,report:m}=interpretarCuerpo(rig.bytes,{...t,energia:cues.energy,dinamico:true,
        animo:r.animo,obstaculos:r.movimiento.colisiones.obstaculos})
      assert.deepEqual(m.direccion.mangasUnidas,id===2?['Left','Right']:[])
      assert.ok(m.direccion.acentos.length>=2)
      assert.equal(new Set(m.raiz.slice(t.inicioVoz,t.finVoz).map(p=>p[2])).size,1)
      const a=m.medicion
      assert.ok(a.deslizamientoMax<.005&&a.alturaSuelaMax<.005&&a.penetracionSuelo<.005)
      assert.ok(a.zmp.marcha.max<=.03&&a.zmp.voz.max<=.01)
      assert.equal(a.envolventes.propio.frames,0)
      assert.equal(a.continuo.tejido.intervalos,0)
      assert.equal(a.muslos.contactos,0)
      assert.ok(m.maxAngulo<17)
      for(const lectura of [a.fuerzas,a.segmentos]){
        assert.equal(lectura.resumen.sinReparto,0)
        assert.equal(lectura.resumen.sinCompresion,0)
        assert.equal(lectura.muestras.length,t.frames-2)
        for(const f of lectura.muestras)cerca(f.normalPorPata[0]+f.normalPorPata[1],f.reaccion[1])
      }
      const {doc,bin}=unpack(bytes),clip=doc.animations[0]
      const canal=clip.channels.find(c=>doc.nodes[c.target.node].name==='LeftArm')
      const rot=doc.accessors[clip.samplers[canal.sampler].output]
      const k=doc.bufferViews[rot.bufferView].byteOffset+(rot.byteOffset??0)+16*(t.inicioVoz+8)
      ;[1,0,0,0].forEach((v,j)=>bin.writeFloatLE(v,k+4*j))
      const golpe=medirActuacion(makeWriter({doc,bin}).finish(),m)
      assert.ok(golpe.segmentos.resumen.sinReparto>0)
    })
}
