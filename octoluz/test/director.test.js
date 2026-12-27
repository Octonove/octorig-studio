import test from 'node:test'
import assert from 'node:assert/strict'
import {grade} from '../src/art-analysis.js'
import {interpret,design,generateBase,camera} from '../src/art-design.js'
import {fresh,validate} from '../src/scene.js'
import {assistant} from '../src/bridge.js'
import {installCinema} from '../src/cinema.js'
import {z} from 'zod'
import {envelope} from '../src/frame-check.js'
test('La corrección del salto cubre un pico breve, el límite final y un plano imposible',()=>{
 const rows=Array.from({length:42},(_,frame)=>({frame,fov:30,required:frame===25?38.16:28}))
 const keys=envelope(rows)
 assert.deepEqual(keys.map(k=>k.frame),[0,20,40,41])
 assert.equal(keys[1].value,38.2)
 assert.equal(keys[2].value,38.2)
 assert.throws(()=>envelope([{frame:0,required:120,fov:30}]),/lejos|Aleja/)
})
test('Director diferencia recorte accidental, retrato y silueta invisible',()=>{
  const row={x:.5,y:.5,h:.83,p90:.73,burn:0,top:.08,bottom:.09,side:.28,fill:.23,contrast:.35}
  assert.equal(grade([row],'full').score,100)
  assert.equal(grade([row,{...row,top:0}],'full').passed,false)
  assert.equal(grade([{...row,bottom:0}],'portrait').passed,true)
  assert.equal(grade([{...row,fill:0}],'portrait').passed,false)
})
test('Dirección conserva objetos al reencuadrar y crea decorado para un GLB nuevo',()=>{
  const b={min:[-.4,0,-.3],max:[.4,2,.3],restHeight:2,path:[{x:0,z:0,top:2}]}
  const a=interpret({subject:'nova',intent:'Retrato de luna, cámara fija'})
  assert.equal(a.style,'moon');assert.equal(a.shot,'portrait');assert.equal(a.movement,'still')
  const s=fresh(),v=JSON.stringify(s)
  assert.equal(design(s,a,b,'moon').objects.length,s.objects.length)
  assert.equal(JSON.stringify(s),v)
  const brief=interpret({file:'hero.glb',subject:'hero',frames:1,style:'dawn'})
  const result=camera(design(generateBase(brief),brief,b,'dawn'),brief,b,{yaw:14,distance:1,dx:0,dy:0,ev:1})
  assert(result.objects.length>50);assert(validate(result))
})
test('El puente del navegador limita las herramientas y el render valida voz y resolución',async()=>{
  await assert.rejects(assistant({name:'scene_edit'}),/autorizada/)
  installCinema((name,_,schema)=>{
    assert.equal(name,'cinema_render')
    const read=data=>z.object(schema).parse(data)
    assert.throws(()=>read({width:301}))
    assert.throws(()=>read({voice:'../voz.wav'}))
    assert.equal(read({voice:'voz.wav'}).bounces,8)
  })
})
