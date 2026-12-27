// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {parpados33} from '../src/fauna33.js'
import {abrirGLB} from '../src/face-glb.js'
import {labios34} from '../src/labios34.js'

test('Remodelar se abstiene en hocicos, bocas abiertas y casos sin anatomía',()=>{
 const b=Buffer.from('sin tocar')
 const boca={kind:'lips',center:[0,1.4,.15],width:.062,gap:0}
 for(const [perfil,mouths] of [['cuadrupedo',[boca]],['bipedo',[]],['bipedo',[boca,boca]],['bipedo',[{...boca,gap:.015}]]])
  assert.equal(labios34(b,{perfil,cara:{anatomy:{mouths}}}),b)
 assert.throws(()=>labios34(b,{perfil:'bipedo',cara:{anatomy:{mouths:[boca]}}}),/GLB/)
})

function proyeccion(b,report){
 const {doc,leer}=abrirGLB(b),mesh=doc.meshes[0],[p,q]=mesh.primitives
 const Q=leer(q.attributes.POSITION,'VEC3'),P=leer(p.attributes.POSITION,'VEC3')
 const [cx]=report.cara.anatomy.mouths[0].center,w=report.cara.anatomy.mouths[0].width
 const N=mesh.extras.targetNames
 const pares=q.extras.anclajes.filter(x=>x[2]===1)
 const clip=doc.animations[0],sam=clip.channels.find(x=>x.target.path==='weights')
 const pesos=leer(clip.samplers[sam.sampler].output,'SCALAR')
 const obtener=t=>{
  const s=doc.accessors[t.POSITION].sparse
  if(!s)return new Map()
  const e=v=>28+b.readUInt32LE(12)+doc.bufferViews[v.bufferView].byteOffset+(v.byteOffset??0)
  const ids=new Uint32Array(b.buffer,b.byteOffset+e(s.indices),s.count)
  const delta=new Float32Array(b.buffer,b.byteOffset+e(s.values),s.count*3)
  return new Map(Array.from(ids,(v,i)=>[v,delta.slice(3*i,3*i+3)]))
 }
 const F=p.targets.map(obtener),G=q.targets.map(obtener)
 const cero=[0,0,0],cerrados=[]
 let max=0,min=Infinity,muestras=0,comparadas=0
 for(let j=0;j<pares.length;j+=2){
  const [a,u]=pares[j],[d,v]=pares[j+1]
  assert.deepEqual(P.slice(u*3,u*3+3),Q.slice(a*3,a*3+3))
  assert.deepEqual(P.slice(v*3,v*3+3),Q.slice(d*3,d*3+3))
  if(Math.abs(P[u*3]-cx)>.21*w)continue
  for(let f=0;f<pesos.length/N.length;f++){
   let abertura=0
   for(let c=0;c<N.length;c++){
    const t=pesos[f*N.length+c]*(/^Apertura/.test(N[c])?(mesh.extras.labios34?.metodo ? .8 : .67):/^ArcoMandibula/.test(N[c])?.71:1)
    abertura+=t*((F[c].get(u)??cero)[1]-(F[c].get(v)??cero)[1])
    if(mesh.extras.labios34&&f===0){
     for(const [interior,exterior]of [[a,u],[d,v]])for(let k=0;k<3;k++){
      const s=(G[c].get(interior)??cero)[k]-(F[c].get(exterior)??cero)[k]
      assert.ok(Math.abs(s)<1e-7)
      comparadas++
     }
    }
   }
   min=Math.min(min,abertura);max=Math.max(max,abertura);muestras++
   if(Math.abs(abertura)<.00001)cerrados.push(f)
  }
 }
 return {min,max,muestras,cerrados:cerrados.length,comparadas}
}
for(const idioma of ['es','en'])for(const i of [1,2]){
 const dir=['v34','v33'].map(v=>new URL('../../../../work/'+v+'/base-'+idioma+'/',import.meta.url))
   .find(v=>existsSync(new URL('assets/toma'+i+'.glb',v))&&existsSync(new URL('datos/'+i+'.json',v)))
 if(!dir)continue
 test('Anillos labiales, fonemas y sellado en '+idioma+' '+i,t=>{
  const toma=readFileSync(new URL('assets/toma'+i+'.glb',dir))
  const {report}=JSON.parse(readFileSync(new URL('datos/'+i+'.json',dir)))
  const b=parpados33(toma,report),copia=Buffer.from(b)
  const nuevo=labios34(b,report)
  assert.deepEqual(b,copia)
  assert.equal(labios34(nuevo,report),nuevo)
  const antes=abrirGLB(b),despues=abrirGLB(nuevo)
  // Una forma de cierre incompatible debe conservar el archivo recibido.
  if(i===1){
   const imposible=Buffer.from(b),z=abrirGLB(imposible)
   const clip=z.doc.animations[0],c=clip.channels.find(x=>x.target.path==='weights')
   const pesos=z.leer(clip.samplers[c.sampler].output,'SCALAR')
   pesos.fill(0);pesos[z.doc.meshes[0].extras.targetNames.indexOf('Labiodental')]=1
   assert.equal(labios34(imposible,report),imposible)
  }
  for(const k of ['skins','animations','nodes'])assert.deepEqual(antes.doc[k],despues.doc[k])
  const m=despues.doc.meshes[0],q=m.primitives[1],info=m.extras.labios34
  assert.ok(info.verticesNuevos===4*info.filas&&info.contactos>=4)
  assert.deepEqual(m.extras.targetNames,antes.doc.meshes[0].extras.targetNames)
  const tri=despues.leer(q.indices,'SCALAR',[5125]),ids=new Set(tri)
  const W=despues.leer(q.attributes.WEIGHTS_0,'VEC4')
  for(let v=W.length/4-info.verticesNuevos;v<W.length/4;v++){
   assert.ok(ids.has(v),'Vértice sin coser en el anillo')
   assert.ok(Math.abs(W.slice(v*4,v*4+4).reduce((a,b)=>a+b,0)-1)<1e-5)
  }
  for(const prim of m.primitives)for(const nombre of ['WEIGHTS_0','JOINTS_0']){
   const id=prim.attributes[nombre],read=io=>io.leer(id,'VEC4',[5121,5123,5126])
   const previo=read(antes)
   assert.deepEqual(read(despues).slice(0,previo.length),previo)
  }
  const a=proyeccion(b,report),r=proyeccion(nuevo,report)
  t.diagnostic(JSON.stringify({a,r}))
  assert.ok(r.muestras>1000&&r.comparadas>0&&r.max>a.max&&r.min>=-.00001&&r.cerrados>0)
 })
}
