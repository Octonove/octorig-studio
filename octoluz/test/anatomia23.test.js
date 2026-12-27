// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {controlDedos} from '../src/body-dedos.js'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'
import {interpretarCuerpo} from '../src/motion.js'
import {elastico} from '../src/conducta.js'
import ciclos from '../src/ciclos-cmu.json' with {type:'json'}

const nombres=['Index','Middle','Ring','Pinky']
// Cuatro cintas con unión proximal opcional. Se duplican los vértices
// de cada cara para que ninguna arista comparta índices por accidente.
function cintas({puente=[],palma=true,cruzar=false}={}){
  const puntos=[],ids=[],pesos=[]
  const centro=i=>.012*(1.5-i)
  const extremo=(i,t,c)=>[.4+.004*t,.76,centro(i)+.004*c]
  function cara(...vertices){
    for(const [i,t,c] of vertices){
      puntos.push(...extremo(i,t,c))
      ids.push(3*(cruzar?3-i:i),0,0,0)
      pesos.push(1,0,0,0)
    }
  }
  for(let i=0;i<4;i++)for(let t=0;t<10;t++){
    const a=[i,t,-1],b=[i,t,1],c=[i,t+1,-1],d=[i,t+1,1]
    cara(a,c,b);cara(b,c,d)
    if(i<3&&(puente.includes(i)||palma&&t===0)){
      const e=[i+1,t,1],f=[i+1,t+1,1]
      cara(a,e,c);cara(c,e,f)
    }
  }
  const t=Uint16Array.from({length:puntos.length/3},(_,i)=>i)
  const modelo={raw:Buffer.from(t.buffer),tri:{count:t.length,start:0,stride:2,size:2}}
  const joints=nombres.flatMap(n=>[1,2,3].map(j=>({name:'LeftHand'+n+j})))
  const dedos=[[],...nombres.map((_,i)=>[0,4,8,10].map(t=>extremo(i,t,0)))]
  const mano={dedos,horizontal:true,s:1,lado:'Left',muneca:[.35,.76,0]}
  const anterior=structuredClone({puntos,ids,pesos,mano})
  const r=controlDedos(puntos,1,modelo,{joints},{indices:ids,weights:pesos},mano)
  assert.deepEqual({puntos,ids,pesos,mano},anterior)
  return r
}
test('Cuatro ramas de una sola palma con costuras y respuesta local de la piel',()=>{
  const r=cintas()
  assert.deepEqual(r.independientes,nombres)
  assert.equal(r.completo,true)
  assert.ok(r.ensayos.every(a=>a.propia>0&&a.fuga===0))
})
test('Una membrana continua conserva el movimiento común y reduce la tensión al flexionar',()=>{
  const r=cintas({puente:[0,1,2]})
  assert.deepEqual(r.grupos,[nombres])
  assert.equal(r.completo,false)
  assert.ok(r.estiramiento.acoplados[0]<Math.min(...r.estiramiento.aislados))
  const parcial=cintas({puente:[1]})
  assert.deepEqual(parcial.grupos,[['Index'],['Middle','Ring'],['Pinky']])
  assert.deepEqual(parcial.independientes,['Index','Pinky'])
})
test('Cuatro piezas sin palma o con los canales de influencia permutados no demuestran independencia',()=>{
  const sueltas=cintas({palma:false})
  assert.deepEqual(sueltas.independientes,[])
  assert.deepEqual(sueltas.sinVinculo,nombres)
  const cruzadas=cintas({cruzar:true})
  assert.equal(cruzadas.grupos.length,4)
  assert.deepEqual(cruzadas.independientes,[])
  assert.ok(cruzadas.ensayos.every(a=>a.fuga>a.propia))
})

const archivo=n=>new URL('../../../../work/'+n,import.meta.url)
const lote=archivo('ciego22/articulaciones.json')
const casos=[1,2].map(id=>archivo('ciego22/'+id+'.glb'))
const opciones={height:1.78,up:'+Y',front:'+Z',tejidos:true}
const previos=['18/1','18/2','19/1','19/2','20/1','20/2','20/5','21/1','21/2']
  .map(k=>archivo('ciego'+k+'.glb'))
test('Regresión abierta 18 a 21 · volumen y conservación de controles en nueve humanos',
  {skip:!previos.every(existsSync)},async t=>{
  let activos=0
  const manos=[]
  for(const f of previos){
    const {report:r}=await rigBody(readFileSync(f),opciones)
    assert.equal(r.anatomia.volumen.dentro,r.bones)
    assert.deepEqual(r.weights.unused,[])
    assert.ok(r.weights.maxWeightError<1e-6)
    activos+=r.bones-r.weights.passive.length
    for(const l of r.anatomia.lados)if(l.controlDedos)manos.push(l.controlDedos)
  }
  assert.ok(activos>=408)
  t.diagnostic(JSON.stringify({activos,manos:manos.length,completas:manos.filter(m=>m.completo).length,
    localizados:manos.reduce((s,m)=>s+m.independientes.length,0)}))
})
function textura(b,d){
  const v=d.bufferViews[d.images[0].bufferView]
  const inicio=b.readUInt32LE(12)+28+(v.byteOffset??0)
  return b.subarray(inicio,inicio+v.byteLength)
}
test('Regresión abierta 22 · 26 centros frontales y geometría, textura, postura y pesos de reposo',
  {skip:![lote,...casos].every(existsSync)},async t=>{
  const referencias=JSON.parse(readFileSync(lote))
  const errores=[]
  for(const [i,caso] of casos.entries()){
    const entrada=readFileSync(caso),antes=Buffer.from(entrada)
    const {report:r,bytes}=await rigBody(entrada,opciones)
    assert.deepEqual(entrada,antes)
    const {origin,scale}=r.transform
    for(const [name,v] of Object.entries(referencias.find(a=>a.id===i+1).centros)){
      const j=r.joints.find(z=>z.name===name)
      const dif=j.position.map((x,k)=>x-(v[k]-origin[k])*scale)
      const e=Math.hypot(dif[0],dif[1])/r.height
      assert.ok(e<=.04,name+' en caso '+(i+1)+' · '+e)
      errores.push(e)
    }
    assert.equal(r.anatomia.volumen.dentro,52)
    assert.equal(r.anatomia.centros.length,4)
    const original=abrirGLB(entrada),{doc,leer}=abrirGLB(bytes)
    const a=doc.meshes[0].primitives[0],o=original.doc.meshes[0].primitives[0]
    assert.deepEqual(textura(entrada,original.doc),textura(bytes,doc))
    assert.deepEqual(leer(a.indices,'SCALAR',[5125]),original.leer(o.indices,'SCALAR',[5125]))
    assert.deepEqual(leer(a.attributes.TEXCOORD_0,'VEC2'),original.leer(o.attributes.TEXCOORD_0,'VEC2'))
    const p=leer(a.attributes.POSITION,'VEC3'),p0=original.leer(o.attributes.POSITION,'VEC3')
    const w=leer(a.attributes.WEIGHTS_0,'VEC4')
    assert.equal(p.length,p0.length)
    for(let k=0;k<p.length/3;k++){
      // La corrección de plantas de 0.22.1 sigue limitada al calzado.
      if(p[3*k+1]>.054*r.height)for(let d=0;d<3;d++)
        assert.ok(Math.abs((p0[3*k+d]-origin[d])*scale-p[3*k+d])<1e-6)
      const suma=w[4*k]+w[4*k+1]+w[4*k+2]+w[4*k+3]
      assert.ok(Math.abs(suma-1)<1e-6)
    }
    for(const lado of r.anatomia.lados){
      const q=lado.controlDedos
      assert.equal(q.completo,false)
      assert.deepEqual(q.grupos.filter(g=>g.length>1),doc.meshes[0].extras.gruposDedos[lado.lado])
      assert.deepEqual(q.grupos.flat(),nombres)
      assert.ok(q.estiramiento.aislados.every(Number.isFinite))
    }
  }
  assert.equal(errores.length,26)
  t.diagnostic('Error XY medio en estaturas = '+errores.reduce((a,b)=>a+b)/errores.length)
})
for(const [i,caso] of casos.entries()){
  const datos=archivo('v22/pase/datos/'+(i+1)+'.json')
  test('Regresión 22/'+(i+1)+' · distensión sobre el GLB animado cada cuatro cuadros',
    {skip:!existsSync(caso)||!existsSync(datos)},async t=>{
    const {report:r,cues,opciones:op}=JSON.parse(readFileSync(datos))
    const rig=await rigBody(readFileSync(caso),opciones)
    const mov=interpretarCuerpo(rig.bytes,{...r.tiempo,energia:cues.energy,animo:r.animo,...op,referencia:ciclos['07_01']})
    const lectura=elastico(mov.bytes,{tiempo:r.tiempo,rig:rig.report})
    assert.equal(lectura.riesgo,false)
    assert.ok(lectura.edges>0)
    const {doc,leer}=abrirGLB(mov.bytes),clip=doc.animations[0]
    const pista=nombre=>{
      const nodo=doc.nodes.findIndex(n=>n.name===nombre)
      const canal=clip.channels.find(c=>c.target.node===nodo&&c.target.path==='rotation')
      return leer(clip.samplers[canal.sampler].output,'VEC4')
    }
    // Comprobar el resultado exportado y no sólo la propuesta del rig.
    for(const lado of rig.report.anatomia.lados)for(const g of lado.controlDedos.grupos){
      for(const k of [1,2,3]){
        const [primera,...otras]=g.map(n=>pista(lado.lado+'Hand'+n+k))
        for(const rotacion of otras)assert.deepEqual(rotacion,primera)
      }
    }
    t.diagnostic(JSON.stringify({aristas:lectura.edges,mayoresDeDos:lectura.outliers,maximo:lectura.maximo}))
  })
}
