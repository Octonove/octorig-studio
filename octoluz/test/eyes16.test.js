// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {variable} from '../src/face-variable.js'
import {auditarOjos} from '../src/eye-audit.js'
import {protegerFlanco} from '../src/eye-clearance.js'

// Dos superficies inclinadas de colores opuestos. El eje óptico de la
// derecha se detectó sólo por el iris. Cada ojo tiene su propio volumen,
// separado del otro y de los triángulos que le prestan el material.
function pareja(){
  const m={asset:{version:'2.0'},nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(m),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const u=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),u(2,28+json.length,json.length),Buffer.from('JSON'),json,u(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],norm=[],color=[],tri=[],eyes=[],globos=[]
  for(const s of [-1,1]){
    const x=.94*s,tono=s<0?[.68,.22,.11]:[.11,.22,.68]
    const base=xyz.length/3
    for(const dy of [-1.52,1])for(const dx of [-.90,.90]){
      xyz.push(x+dx,dy,-.69+.38*dx*s)
      norm.push(0,0,1);color.push(...tono)
    }
    tri.push(base,base+1,base+2,base+2,base+1,base+3)
    const primero=xyz.length/3
    for(let j=0;j<=32;j++)for(let i=0;i<48;i++){
      const a=i/48*Math.PI*2,b=(j/32-.5)*Math.PI
      const u=Math.cos(a)*Math.cos(b),v=Math.sin(b),w=Math.sin(a)*Math.cos(b)
      xyz.push(x+.5*u,.5*v,.5*(w-1));norm.push(u,v,w)
      color.push(.012,.01,.016)
      const k=primero+j*48+i,h=i===47?k-47:k+1
      if(j)tri.push(k-48,k,h-48,k,h,h-48)
    }
    globos.push([primero,xyz.length/3])
    eyes.push({center:[x,0,0],width:s<0?1:.54,height:s<0?1:.78,evidence:{semantic:s<0?'sclera':'iris'}})
  }
  for(const [k,v] of [['POSITION',xyz],['NORMAL',norm],['COLOR_0',color]])
    p.attributes[k]=io.atributo(new Float32Array(v),'VEC3',{rango:k==='POSITION'})
  p.indices=io.atributo(new Uint32Array(tri),'SCALAR')
  const mouths=[{center:[0,-1.21,-.9],width:1.75,height:.24,kind:'radial'}]
  return {bytes:io.cerrar(),xyz:Float32Array.from(xyz),globos,anatomia:{eyes,mouths}}
}
const opciones={fps:24,cues:{mouthCues:[{start:0,end:1.75,value:'D'}]}}

test('cada globo tiene su piel, su canal, cobertura en cinco vistas y contacto sin cruces',()=>{
  const modelo=pareja()
  const {bytes,report}=variable(modelo.bytes,modelo.anatomia,opciones)
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0],p=m.primitives[0]
  const pos=leer(p.attributes.POSITION,'VEC3'),color=leer(p.attributes.COLOR_0,'VEC3')
  const audit=auditarOjos(bytes,modelo.anatomia)
  for(const [i,o] of report.orbits.entries()){
    assert.equal(o.mode,'projected-tissue',o.reason)
    assert.equal(o.support.componentSupport.globeRays,120)
    assert.equal(o.support.componentSupport.skinRays,120)
    assert.ok(o.support.componentSupport.control.tests>0&&o.support.maxGap<=.025)
    assert.ok(o.support.componentSupport.maxRecession>.86)
    assert.equal(o.posterior,null)
    const [a,b]=modelo.globos[i]
    assert.deepEqual(pos.slice(3*a,3*b),modelo.xyz.slice(3*a,3*b))
    const canal=m.extras.targetNames.indexOf('Parpadeo'+(i+1))
    assert.ok(canal>=0)
    const morph=doc.accessors[p.targets[canal].POSITION].sparse
    const base=bytes.readUInt32LE(12)+28+doc.bufferViews[morph.indices.bufferView].byteOffset
    for(let j=0;j<morph.count;j++){
      const k=bytes.readUInt32LE(base+4*j)
      assert.ok(k>=o.first&&k<o.first+o.count)
    }
    for(let j=o.first;j<o.first+o.count;j++)
      assert.ok(color[j*3+2*i]>color[j*3+2*(1-i)])
    const ojo=audit.eyes[i],cierre=ojo.poses.findIndex(v=>v.blink===1)
    assert.deepEqual(ojo.issues,[])
    assert.ok(cierre>=0&&ojo.views.length===5&&ojo.views.every(v=>v.residual[cierre]<.03))
    assert.equal(ojo.globe.vertices,b-a)
    assert.equal(ojo.globe.views.length,5)
    assert.ok(ojo.globe.views.every(v=>v.samples>=45&&v.visibleAtClosure===0))
    assert.equal(ojo.rest.crossings,0)
    assert.ok(ojo.poses.every(v=>v.newCrossings===0&&!v.truncated))
  }
})

test('el fallo de un cierre no queda oculto por el otro ojo',()=>{
  const modelo=pareja()
  const {bytes}=variable(modelo.bytes,modelo.anatomia,opciones)
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0]
  const canal=m.extras.targetNames.indexOf('Parpadeo2')
  const pesos=leer(doc.animations[0].samplers[0].output,'SCALAR')
  for(let i=canal;i<pesos.length;i+=m.weights.length)pesos[i]=0
  const [a,b]=auditarOjos(bytes,modelo.anatomia).eyes
  assert.deepEqual(a.issues,[])
  assert.ok(b.issues.some(e=>e.includes('cierre completo')))
  assert.ok(b.globe.views.every(v=>v.visibleAtClosure===null))
})

test('la envolvente detecta una cresta entre radios y rechaza una separación excesiva',()=>{
  function cresta(altura){
    const rayos=[[1,0],[0,1],[-1,0],[0,-1]].map(([u,v])=>({
      u,v,hit:{d:-.002},margen:.002,exterior:{d:-.004},falda:[{r:.58,d:0}]
    }))
    const caras=[{x0:.25,x1:.28,y0:.25,y1:.28,ax:.25,ay:.25,u:.03,v:0,s:0,t:.03,a:0,b:1,c:2}]
    const pos=[.25,.25,-.01,.28,.25,altura,.25,.28,-.01]
    const anclados=new Set()
    const control=protegerFlanco(rayos,.46,caras,pos,1,anclados)
    return {control,anclados}
  }
  const {control,anclados}=cresta(.011)
  assert.ok(control.tests>0&&control.liftedFaces>0)
  assert.ok(control.maxLift>=.0129&&control.maxSkinGap<=.025)
  assert.deepEqual(anclados,new Set([0,1,2]))
  assert.equal(cresta(.055).control,null)
})
