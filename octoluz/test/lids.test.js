// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {project} from '../src/face-view.js'
import {rigFace,faceControls} from '../src/face.js'

// Superficie de prueba con piel azul, escleróticas blancas y pupilas en
// relieve. Head ocupa la segunda posición para detectar anclajes al índice 0.
function superficie(){
  const gltf={asset:{version:'2.0'},nodes:[{name:'Piel',skin:0,mesh:0},{name:'Neck'},{name:'Head'}],
    skins:[{joints:[1,2]}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(gltf),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const n=(...v)=>Buffer.from(new Uint32Array(v).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),n(2,28+json.length,json.length),Buffer.from('JSON'),json,n(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],rgb=[],normales=[],juntas=[],pesos=[],indices=[]
  for(let j=0;j<=54;j++)for(let i=0;i<=60;i++){
    const x=(i-30)*.003,y=(j-18)*.003
    const r=Math.hypot((Math.abs(x)-.033)/.016,(y-.063)/.010)
    xyz.push(x,y,.003*Math.max(0,1-r*r))
    normales.push(0,0,1)
    rgb.push(...(r<.45?[.001,.002,.003]:r<1?[1,1,1]:[.06,.34,.81]))
    juntas.push(1,0,0,0)
    pesos.push(1,0,0,0)
    const v=j*61+i
    if(i&&j)indices.push(v-62,v-61,v,v-62,v,v-1)
  }
  for(const [nombre,v,tipo] of [['POSITION',xyz,'VEC3'],['NORMAL',normales,'VEC3'],['COLOR_0',rgb,'VEC3'],['WEIGHTS_0',pesos,'VEC4']])
    p.attributes[nombre]=io.atributo(new Float32Array(v),tipo,{rango:nombre==='POSITION'})
  p.attributes.JOINTS_0=io.atributo(new Uint16Array(juntas),'VEC4')
  p.indices=io.atributo(new Uint32Array(indices),'SCALAR')
  return io.cerrar()
}

async function preparar(ajustes={}){
  const profile={head:'Head',body:'',scale:1,auto:true,mouth:[0,0,0],eye:[.033,.063,.003],
    mouthWidth:.048,eyeWidth:.032,eyeHeight:.02,eyes:'preserve',teeth:false,lids:true,mode:'mask',...ajustes}
  const cues={mouthCues:[{start:0,end:2,value:'X'}]}
  const {bytes,report}=await rigFace(superficie(),{profile,cues,fps:24})
  const {doc,leer}=abrirGLB(bytes),[piel,parpados]=doc.meshes[0].primitives
  const canal=faceControls.indexOf('Parpadeo')
  const forma=m=>doc.accessors[m.targets[canal].POSITION].sparse
  function proyectar(peso,giro){
    const pos=leer(parpados.attributes.POSITION,'VEC3').slice()
    const a=forma(parpados)
    const base=tipo=>bytes.byteOffset+bytes.readUInt32LE(12)+28+doc.bufferViews[a[tipo].bufferView].byteOffset
    const ids=new Uint32Array(bytes.buffer,base('indices'),a.count)
    const valores=new Float32Array(bytes.buffer,base('values'),3*a.count)
    for(let i=0;i<a.count;i++)for(let j=0;j<3;j++)pos[3*ids[i]+j]+=peso*valores[3*i+j]
    // Proyección oblicua. En reposo una superficie desplegada de canto
    // podría ser invisible desde el frente y quedar expuesta al girar.
    for(let i=0;i<pos.length;i+=3)pos[i]+=giro*pos[i+2]
    return project({pos,tri:leer(parpados.indices,'SCALAR',[5125]),
      color:leer(parpados.attributes.COLOR_0,'VEC3'),stride:3},
    {span:.12,top:.083,cols:240,rows:80})
  }
  return {report,piel,parpados,forma,leer,proyectar}
}

test('parpadear conserva la piel, la pupila y la ceja y ancla ambos párpados a Head',async()=>{
  const {piel,parpados,forma,leer,report}=await preparar()
  assert.equal(forma(piel),undefined)
  assert(forma(parpados).count>0)
  const {vertices,triangles,eyes}=report.lids
  assert.equal(eyes.length,2)
  assert.equal(leer(parpados.indices,'SCALAR',[5125]).length,triangles*3)
  assert.equal(leer(parpados.attributes.POSITION,'VEC3').length,vertices*3)
  const juntas=leer(parpados.attributes.JOINTS_0,'VEC4',[5123])
  const pesos=leer(parpados.attributes.WEIGHTS_0,'VEC4')
  assert(juntas.every((j,i)=>j===(i%4?0:1)))
  assert(pesos.every((v,i)=>v===(i%4?0:1)))
  const color=leer(parpados.attributes.COLOR_0,'VEC3')
  assert(Math.max(...color)>.68)
  assert(color.every((v,i)=>i%3||v<.10))
  assert(Math.min(...color)<.005)
})

test('el cierre cubre la córnea sin rendijas y los pliegues desaparecen en reposo incluso en oblicuo',async()=>{
  const {proyectar}=await preparar()
  for(const giro of [-.32,0,.32]){
    const inicio=proyectar(0,giro),medio=proyectar(.5,giro),fin=proyectar(1,giro)
    assert(!inicio.z.some(Number.isFinite))
    for(const centro of [54,186]){
      assert(!Number.isFinite(medio.z[40*240+centro]))
      assert(medio.z[24*240+centro]>0)
      for(let j=-20;j<=20;j++)for(let i=-32;i<=32;i++){
        const r2=(i/32)**2+(j/20)**2
        if(r2>.90)continue
        assert(fin.z[(40+j)*240+centro+i]>.003*(1-r2),'Se ve la córnea al cerrar el ojo')
      }
    }
  }
})

test('los perfiles heredados, los ojos ya cerrados y el iris procedural conservan su propio gesto',async()=>{
  for(const opcion of [{lids:false},{eyeClosed:true},{eyes:'procedural'}]){
    const {report,forma,piel}=await preparar(opcion)
    assert.equal(report.lids,undefined)
    assert(forma(piel).count>0)
  }
})
