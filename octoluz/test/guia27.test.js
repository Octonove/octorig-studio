import test from 'node:test'
import assert from 'node:assert/strict'
import {elegirCara,guia,orientar,comprobarGuia} from '../src/guia-ia.js'
import {observar,compararTomas} from '../src/adaptacion.js'
const rig={height:1,transform:{turnY:0,sourceUp:'+Y',sourceFront:'+Z',origin:[0,0,0],scale:1}}
const p=[[-.1,.8,0],[.1,.8,0],[0,.6,.1]]
const a=()=>({eyes:p.slice(0,2).reverse().map(center=>({center})),mouths:[{center:[0,.6,.05]}]})
test('Detección de desviación métrica y revisión sin alterar el original',()=>{
 const f=a(),c=orientar(f,p,rig,false)
 assert.ok(comprobarGuia(f,c,1)[2].despues>.02)
 assert.deepEqual(f,a())
 const cambios=orientar(f,p,rig,true)
 assert.deepEqual(cambios.map(x=>x.mover),[false,false,true])
 assert.deepEqual(comprobarGuia(f,cambios,1).map(x=>x.despues),[0,0,0])
})
test('No traslada una boca a través del cráneo y rechaza ejes incompatibles',()=>{
 const f=a(),m=structuredClone(p);m[2][2]=.34
 assert.ok(!orientar(f,m,rig,true)[2].mover)
 assert.throws(()=>orientar(f,p,{...rig,transform:{}},true))
})
test('Las marcas crean la cara que el detector no encuentra',()=>{
 const doble={...rig,transform:{...rig.transform,origin:[1,0,0],scale:2}},marcas=p.map(([x,y,z])=>[x/2+1,y/2,z/2])
 const cara=elegirCara(undefined,marcas,doble,false)
 for(const [i,o] of [...cara.eyes,...cara.mouths].entries())o.center.forEach((v,k)=>assert.ok(Math.abs(v-p[i][k])<1e-9))
 assert.ok(Math.abs(cara.eyes[0].width-.094)<1e-9&&Math.abs(cara.mouths[0].width-.174)<1e-9)
 assert.deepEqual(orientar(cara,marcas,doble,true).map(c=>c.mover),[false,false,false])
 assert.equal(elegirCara(undefined,p,rig,true).eyes[0].evidence.semantic,'órbita en varias vistas')
 // Con un casco solo se marcan la boca y sus comisuras.
 const casco=elegirCara(undefined,Object.assign([null,null,p[2]],{apoyo:{ancho:.05,curva:.01}}),rig,false)
 assert.ok(casco.oralOnly&&!casco.eyes.length&&casco.mouths[0].width===.05)
})
test('Las marcas sustituyen una cara encontrada en otro sitio y respetan la cercana',()=>{
 const f={...a(),confidence:.9}
 assert.equal(elegirCara(f,p,rig,false),f)
 const camiseta={eyes:p.slice(0,2).map(([x,y,z])=>({center:[x,y-.3,z]})),mouths:[{center:[0,.3,.1]}]}
 assert.equal(elegirCara(camiseta,p,rig,false).audit.seleccion,'marcas de la IA')
})
test('Se descartan forma inadecuada y píxeles fuera de imagen',()=>{
 const g={hash:'a'.repeat(64),ojos:[[42,10],[80,11]],boca:[65,54]}
 assert.deepEqual(guia.parse(g),g)
 assert.throws(()=>guia.parse({...g,boca:[768,54]}))
 assert.throws(()=>guia.parse({...g,ojos:[]}))
})
test('El coste de guía nunca legitima una nueva colisión',()=>{
 const a={perfil:'cuadrupedo',accion:'correr',frames:232,fps:24,canales:18,avance:1,datos:{guiaVisual:2,contactos:0},alertas:['guiaVisual']}
 const b={...a,datos:{guiaVisual:0,contactos:1},alertas:['contactos']}
 assert.ok(!compararTomas(a,b).aceptada)
})