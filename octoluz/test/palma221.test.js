// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {CylinderGeometry} from 'three'
import {palmaOrientada} from '../src/palma-orientada.js'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'

// Sin personajes ni archivos externos. Eje longitudinal +X, ancho de
// palma +Y y pulgar hacia +Z, perpendicular al corte anatómico original.
function muestra(pulgar){
  const pos=[]
  function cilindro(x0,x1,y,z,alto,ancho){
    const g=new CylinderGeometry(1,1,x1-x0,16,14).rotateZ(-Math.PI/2)
      .scale(1,alto,ancho).translate((x0+x1)/2,.78+y,z).toNonIndexed()
    pos.push(...g.getAttribute('position').array)
  }
  cilindro(.32,.425,0,0,.022,.010)
  for(const y of [-.018,-.006,.006,.018])cilindro(.425,.477-Math.abs(y)*.27,y,0,.0055,.005)
  if(pulgar)cilindro(.397,.42,.036,.022,.006,.007)
  const t=Uint32Array.from({length:pos.length/3},(_,i)=>i)
  const modelo={raw:Buffer.from(t.buffer),tri:{count:t.length,start:0,stride:4,size:4}}
  const joints=[{name:'LeftHand',position:[.37,.78,0]},{name:'LeftForeArm',position:[.23,.78,0]}]
  return palmaOrientada(pos,1,modelo,{joints},'Left',1,true)
}
test('El sistema de la palma identifica el giro sin imponer el eje de profundidad',()=>{
  const ajuste=muestra(true)
  assert.ok(ajuste.orientada)
  assert.equal(ajuste.cuenta,4)
  assert.equal(ajuste.solidarios,false)
  assert.ok(Math.abs(ajuste.angulo)>70)
  assert.ok(ajuste.dedos[1][0][1]>ajuste.dedos[4][0][1])
  assert.equal(muestra(false),undefined)
})

for(const [id,pose] of [[1,'vertical'],[2,'T']]){
  const origen=new URL('../../../../work/ciego22/'+id+'.glb',import.meta.url)
  test('Regresión abierta 22/'+id+' · pivotes, pesos, pelvis y guardas de hombro',
    {skip:!existsSync(origen)},async()=>{
    const fuente=readFileSync(origen),antes=Buffer.from(fuente)
    const {report:r,bytes}=await rigBody(fuente,{height:1.78,tejidos:true,up:'+Y',front:'+Z'})
    assert.deepEqual(fuente,antes)
    assert.equal(r.pose,pose)
    assert.equal(r.anatomia.piernasMedidas,2)
    assert.equal(r.anatomia.volumen.dentro,r.bones)
    assert.deepEqual(r.weights.passive,[])
    assert.deepEqual(r.weights.unused,[])
    assert.ok(r.anatomia.lados.every(a=>a.articulados&&a.orientada&&a.dedosSolidarios&&a.cortesPulgar>0))
    const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0].primitives[0],a=m.attributes
    const p=leer(a.POSITION,'VEC3'),w=leer(a.WEIGHTS_0,'VEC4'),huesos=leer(a.JOINTS_0,'VEC4',[5121])
    const nombres=doc.skins[0].joints.map(i=>doc.nodes[i].name)
    const munecas=r.joints.filter(j=>/^(Left|Right)Hand$/.test(j.name))
    for(let i=0;i<r.vertices;i++){
      let total=0
      for(let j=4*i;j<4*i+4;j++){
        total+=w[j]
        if(!w[j])assert.equal(huesos[j],0)
        if(pose==='T'&&Math.abs(p[i*3])>Math.max(...munecas.map(a=>Math.abs(a.position[0])))+.045&&w[j])
          assert.match(nombres[huesos[j]],/Hand/)
      }
      assert.ok(Math.abs(total-1)<1e-6)
    }
  })
}
