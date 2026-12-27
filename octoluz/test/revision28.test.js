import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluarRevision,zonas} from '../src/revision-ia.js'
import {separarFrases} from '../src/tomas-voz.js'
import {abrirArcadas,arcadas} from '../src/arcadas.js'
const t={perfil:'bipedo'},l={accion:'llevar',alertas:[]}
const todos={ojos:'bien',boca:'bien',piel:'bien',marcha:'bien',manos:'bien',agarre:'bien',voz:'bien'}
test('Una cara correcta no autoriza a dar por bueno el cuerpo',()=>{
 assert.equal(evaluarRevision(t,l,{ojos:'bien',boca:'bien'}).estado,'sin verificar')
 assert.equal(evaluarRevision(t,l,todos).estado,'revisada')
 assert.equal(evaluarRevision(t,{...l,alertas:['pinza']},todos).estado,'parcial')
})
test('Una observación visual negativa se conserva aunque no haya alertas internas',()=>{
 const r=evaluarRevision(t,l,{...todos,boca:'fallo',agarre:'fallo'})
 assert.equal(r.estado,'parcial')
 assert.deepEqual(r.probar,['boca','agarre'])
})
test('La dicción dudosa no se corrige sustituyendo la pista a mitad de una comparación',()=>{
 assert.ok(evaluarRevision(t,l,{...todos,voz:'fallo'}).voz.includes('octoluz_elegir_voz'))
 assert.throws(()=>zonas.parse(['voz']))
 assert.throws(()=>zonas.parse([]))
})
test('Los silencios no son diálogo y nunca se mezclan dos frases separadas',()=>{
 const pcm=Buffer.alloc(480*200)
 assert.deepEqual(separarFrases(pcm),[])
 pcm.fill(1,480*15,480*56)
 pcm.fill(1,480*104,480*144)
 const bloques=separarFrases(pcm)
 assert.equal(bloques.length,2)
 assert.ok(bloques[0].fin<bloques[1].inicio)
})
test('No dar por existente una arcada sin evidencia de material',()=>{
 assert.equal(arcadas({POSITION:{a:[]}},[],{}),null)
})
test('La arcada superior se mantiene fija y el radio de la inferior se conserva',()=>{
 const inferior={ids:[1,2],min:[0,0,-1]},alta={ids:[3,4]},lengua={ids:[5],min:[0,0,-1],tam:[1,1,1]}
 const r=abrirArcadas({}, {center:[0,0,0],width:1},{baja:inferior,alta,lengua,ancho:1},1,0)
 const p=[.1,-.04,.02],d=r.mover(1,p)[0],base=r.info.eje
 const radio=q=>Math.hypot(...q.map((x,k)=>x-base[k]))
 assert.ok(d[1]<0&&Math.abs(radio(p)-radio(p.map((x,k)=>x+d[k])))<1e-8)
 assert.equal(Math.hypot(...r.mover(3,p)[0]),0)
})