// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {BoxGeometry,Vector3} from 'three'
import {cortar} from '../src/cortes-anatomicos.js'
import {medirVolumen} from '../src/volumen-corporal.js'
import {reconstruirMano} from '../src/dedos.js'
import {revisarAnatomia} from '../src/anatomia.js'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'

function indices(t){
  return {raw:Buffer.from(t.buffer,t.byteOffset,t.byteLength),tri:{count:t.length,start:0,stride:t.BYTES_PER_ELEMENT,size:t.BYTES_PER_ELEMENT}}
}
function cajas(){
  const p=[]
  for(const z of [-.135,.135]){
    const g=new BoxGeometry(.1,.45,.12).translate(.16,.53,z).toNonIndexed()
    p.push(...g.getAttribute('position').array)
  }
  const modelo=indices(Uint16Array.from({length:p.length/3},(_,i)=>i))
  return {modelo,p}
}
test('Dos contornos superpuestos de frente permanecen separados tras unir costuras UV',()=>{
  const {modelo,p}=cajas()
  const [f]=cortar(p,1,modelo,{desde:.52,hasta:.52})
  assert.equal(f.contornos.length,2)
  const [a,b]=f.contornos
  assert.ok(Math.abs(a.x-b.x)<1e-6&&Math.abs(a.z-b.z)>.26)
})
test('El voto por volumen descarta el hueco entre capas, incluso sobre una diagonal',()=>{
  const {modelo,p}=cajas()
  const fit={joints:[{name:'dentro',position:[.16,.53,.135]},{name:'fuera',position:[.16,.53,0]}]}
  const a=medirVolumen(p,1,modelo,fit)
  assert.equal(a.dentro,1)
  assert.deepEqual(a.fuera,['fuera'])
  assert.deepEqual(a.indeterminados,[])
  const limite=medirVolumen(p,1,{tri:{count:1800003}},fit)
  assert.deepEqual(limite.indeterminados,['dentro','fuera'])
})
test('Las falanges requieren un pulgar diferenciado y bifurcación distal',()=>{
  const filas=Array.from({length:26},(_,j)=>{
    const u=j*.004
    const tramo=(v,z,fondo)=>({u,v,z,z0:z-fondo/2,z1:z+fondo/2,fondo,ancho:.014})
    const partes=j>16?[.018,.006,-.006,-.018].map(z=>tramo(.18,z,.011)):[tramo(.18,0,.048)]
    if(j>=11&&j<=15)partes.push(tramo(.155,.027,.014))
    return {u,partes}
  })
  const reconstruir=()=>reconstruirMano(filas,[0,.18,0],.1)
  const r=reconstruir()
  assert.equal(r.dedos.length,5)
  assert.equal(r.cuenta,4)
  for(const q of r.dedos)assert.ok(q.slice(1).every((p,k)=>p[0]>q[k][0]))
  for(const f of filas)f.partes=f.partes.filter(p=>p.v>.16)
  assert.equal(reconstruir(),undefined)
})
test('La auditoría reconoce la inversión entre longitud de brazo y mano',()=>{
  const juntas={Arm:.80,ForeArm:.74,Hand:.67,HandMiddle1:.58,HandMiddle2:.53,HandMiddle3:.49,UpLeg:.47,Leg:.26,Foot:.07}
  const joints=['Left','Right'].flatMap(l=>Object.entries(juntas).map(([n,y])=>({name:l+n,position:[0,y,0]})))
  const r=revisarAnatomia({joints},1,{influence:{},unused:[]},false)
  assert.equal(r.valido,false)
  assert.equal(r.alertas.length,2)
  assert.ok(r.lados.every(a=>a.ratio>1&&!a.articulados))
})
for(const id of [1,2]){
  const origen=new URL('../../../../work/ciego21/'+id+'.glb',import.meta.url)
  test('Terminal 21 · volumen, proporciones, pesos y flexión individual de las dos manos · '+id,
    {skip:!existsSync(origen)},async()=>{
    const fuente=readFileSync(origen),antes=Buffer.from(fuente)
    const opciones={height:1.78,tejidos:true,up:'+Y',front:'+Z'}
    const {report:r,bytes}=await rigBody(fuente,opciones)
    assert.deepEqual(fuente,antes)
    assert.equal(r.anatomia.volumen.dentro,52)
    assert.equal(r.anatomia.piernasMedidas,2)
    assert.equal(r.anatomia.valido,true)
    assert.deepEqual(r.weights.passive,[])
    assert.deepEqual(r.weights.unused,[])
    assert.equal(r.hands,'articulated')
    const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0].primitives[0],a=m.attributes
    const p=leer(a.POSITION,'VEC3'),w=leer(a.WEIGHTS_0,'VEC4'),huesos=leer(a.JOINTS_0,'VEC4',[5121])
    const nombres=doc.skins[0].joints.map(i=>doc.nodes[i].name)
    const maximo=Array(nombres.length).fill(0)
    const z=new Vector3(0,0,1)
    for(let i=0;i<r.vertices;i++){
      let total=0
      for(let j=4*i;j<4*i+4;j++){
        total+=w[j]
        const k=huesos[j]
        if(w[j]===0)assert.equal(k,0)
        if(w[j]&&Math.abs(p[i*3])>.25&&p[i*3+1]>.74&&p[i*3+1]<.85)
          assert.ok(!/Leg|Hips/.test(nombres[k]))
        if(!w[j]||!nombres[k].includes('Hand'))continue
        const local=new Vector3().fromArray(p,i*3).sub(new Vector3(...r.joints[k].position))
        const d=local.clone().applyAxisAngle(z,.45).distanceTo(local)*w[j]
        maximo[k]=Math.max(maximo[k],d)
      }
      assert.ok(Math.abs(total-1)<1e-6)
    }
    for(const l of r.anatomia.lados){
      assert.ok(l.ratio>.19&&l.ratio<.40&&l.articulados)
      assert.ok(l.brazo>.21&&l.antebrazo>.19)
      for(const d of l.dedos){
        for(let k=1;k<=3;k++)assert.ok(maximo[nombres.indexOf(l.lado+'Hand'+d+k)]>.0005)
      }
    }
    const otro=await rigBody(fuente,{...opciones,alternativa:true})
    assert.equal(otro.report.anatomia.alternativa,true)
    assert.notDeepEqual(otro.report.joints,r.joints)
  })
}
