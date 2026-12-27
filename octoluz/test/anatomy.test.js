// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirGLB} from '../src/face-glb.js'
import {construirSuperficie,ajustarCierre} from '../src/face-surface.js'
import {faceControls} from '../src/face-voice.js'

// Una piel de solo 18 triángulos. La boca cae por completo dentro de dos caras.
// La segunda articulación comprueba que la subdivisión no rigidice la piel.
function ejemplo(escala,eyes='preserve'){
  const gltf={asset:{version:'2.0'},nodes:[{name:'Piel',skin:0,mesh:0},{name:'Head'},{name:'Neck'}],
    skins:[{joints:[1,2]}],meshes:[{primitives:[{attributes:{}}]}],
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const texto=JSON.stringify(gltf),json=Buffer.from(texto.padEnd(Math.ceil(texto.length/4)*4))
  const n=(...v)=>Buffer.from(new Uint32Array(v).buffer)
  const io=abrirGLB(Buffer.concat([Buffer.from('glTF'),n(2,28+json.length,json.length),Buffer.from('JSON'),json,n(0,0x004e4942)]))
  const p=io.doc.meshes[0].primitives[0],xyz=[],rgb=[],normales=[],juntas=[],pesos=[],indices=[]
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    const x=(i-1.5)*.08,y=(j-1)*.07-.01
    xyz.push(escala*x,escala*y,-escala*x*x)
    normales.push(0,0,1)
    rgb.push(i/3,j/3,.8)
    juntas.push(0,1,0,0)
    pesos.push(.6+j*.1,.4-j*.1,0,0)
    const v=j*4+i
    if(i&&j)indices.push(v-5,v-4,v,v-5,v,v-1)
  }
  for(const [nombre,v,tipo] of [['POSITION',xyz,'VEC3'],['NORMAL',normales,'VEC3'],['COLOR_0',rgb,'VEC3'],['WEIGHTS_0',pesos,'VEC4']])
    p.attributes[nombre]=io.atributo(new Float32Array(v),tipo,{rango:nombre==='POSITION'})
  p.attributes.JOINTS_0=io.atributo(new Uint16Array(juntas),'VEC4')
  p.indices=io.atributo(new Uint32Array(indices),'SCALAR')
  const perfil={head:'Head',auto:true,mouth:[0,0,-.0016*escala],eye:[.032*escala,.064*escala,-.0016*escala],
    mouthWidth:.048*escala,curve:.005*escala,eyeWidth:.03*escala,eyeHeight:.017*escala,eyes,teeth:false}
  return {io:abrirGLB(io.cerrar()),perfil}
}

function preparar(escala,eyes,ajuste={}){
  const {io,perfil}=ejemplo(escala,eyes)
  const info=construirSuperficie(io,{...perfil,...ajuste})
  const b=io.cerrar(),{doc,leer}=abrirGLB(b)
  const bin=b.subarray(b.readUInt32LE(12)+28)
  const [piel,interior]=doc.meshes[0].primitives
  function delta(p,canal){
    const a=doc.accessors[p.targets[canal].POSITION]
    const vector=new Float32Array(a.count*3)
    if(!a.sparse)return vector
    const base=tipo=>bin.byteOffset+doc.bufferViews[a.sparse[tipo].bufferView].byteOffset
    const ids=new Uint32Array(bin.buffer,base('indices'),a.sparse.count)
    const valores=new Float32Array(bin.buffer,base('values'),3*a.sparse.count)
    for(let i=0;i<ids.length;i++)vector.set(valores.subarray(i*3,i*3+3),3*ids[i])
    return vector
  }
  return {info,doc,leer,piel,interior,delta}
}

test('la sonrisa se abre en el centro y conserva el contacto y los pesos de las comisuras',()=>{
  const {info,doc,leer,piel,interior,delta}=preparar(1)
  assert(info.verticesRefinados>0&&info.verticesLabios>8)
  const n=info.verticesOriginales+info.verticesRefinados
  const posiciones=leer(piel.attributes.POSITION,'VEC3')
  assert.equal(posiciones.length/3,n+info.verticesLabios)
  assert.deepEqual(doc.meshes[0].extras.targetNames,faceControls)
  for(const p of [piel,interior]){
    const cantidad=doc.accessors[p.attributes.POSITION].count
    assert(leer(p.indices,'SCALAR',[5125]).every(i=>i<cantidad))
    assert(leer(p.attributes.COLOR_0,'VEC3').every(c=>c>=0&&c<=1))
    const pesos=leer(p.attributes.WEIGHTS_0,'VEC4')
    for(let i=0;i<pesos.length;i+=4)assert(Math.abs(pesos[i]+pesos[i+1]+pesos[i+2]+pesos[i+3]-1)<1e-5)
    assert.equal(p.targets.length,faceControls.length)
    for(const t of p.targets)assert.equal(doc.accessors[t.POSITION].count,cantidad)
  }
  const abrir=delta(piel,0),sellar=delta(piel,1)
  let centro=0,esquinas=0
  for(let i=n*3;i<posiciones.length;i+=6){
    const x=Math.abs(posiciones[i]),y=posiciones[i+1]
    assert.deepEqual(posiciones.subarray(i,i+3),posiciones.subarray(i+3,i+6))
    assert(Math.abs(y-.005*Math.min(1,(x/.024)**2))<.0003)
    assert(Math.abs(sellar[i+1]-sellar[i+4])<1e-6)
    if(x<.003){assert(abrir[i+1]-abrir[i+4]>.011);centro++}
    if(x>.024){assert(Math.abs(abrir[i+1]-abrir[i+4])<1e-5);esquinas++}
  }
  assert(centro>0&&esquinas>1)
  assert(delta(interior,5).some(d=>d>0))
})

test('la escala cambia el recorrido y conserva el cierre bilateral con ojos pintados',()=>{
  const a=preparar(1),b=preparar(2)
  assert.equal(a.info.ojos,'preserve')
  for(const k of [0,2,3,6,7,8,9,10]){
    const x=a.delta(a.piel,k),y=b.delta(b.piel,k)
    assert(x.some(v=>Math.abs(v)>.0005))
    assert.equal(x.length,y.length)
    assert(x.every((v,i)=>Math.abs(v*2-y[i])<1e-6))
  }
  const parpado=a.delta(a.piel,6),pos=a.leer(a.piel.attributes.POSITION,'VEC3')
  for(const lado of [-1,1]){
    let muestras=0
    for(let i=0;i<pos.length;i+=3){
      if(Math.abs(pos[i]-lado*.032)>.003||Math.abs(pos[i+1]-.064)>.007)continue
      assert(Math.abs(pos[i+1]+parpado[i+1]-(.064-.12*.017))<.001)
      muestras++
    }
    assert(muestras>2)
  }
  assert(a.delta(a.interior,8).every(v=>v===0))
})

test('el iris procedural tiene parpadeo y mirada propios, con validación de medidas',()=>{
  const r=preparar(1,'procedural')
  assert.equal(r.info.ojos,'procedural')
  assert(r.delta(r.interior,6).some(d=>d<-.003))
  assert(r.delta(r.interior,8).some(d=>d>.001))
  assert(r.delta(r.piel,8).every(v=>v===0))
  const {io,perfil}=ejemplo(1)
  assert.throws(()=>construirSuperficie(io,{...perfil,mouthWidth:0}),/anchura de boca/)
})

test('la máscara se desplaza sobre la mandíbula sin abrir ni duplicar la tela',()=>{
  const r=preparar(1,'preserve',{mode:'mask',mouthHeight:.024,teeth:true})
  const {info,doc,leer,piel,delta}=r
  assert.equal(info.aperturaNueva,false)
  assert.equal(info.segmentosBoca,0)
  assert.equal(info.verticesInterior,0)
  assert.equal(doc.meshes[0].primitives.length,1)
  const pos=leer(piel.attributes.POSITION,'VEC3'),abrir=delta(piel,0),redondear=delta(piel,2)
  const zona=[]
  for(let i=0;i<pos.length;i+=3){
    if(Math.abs(pos[i])<.009&&pos[i+1]<-.006&&pos[i+1]>-.013)zona.push(i)
    if(pos[i+1]>.032)assert.equal(abrir[i+1],0)
  }
  assert(zona.length>4)
  assert(zona.every(i=>abrir[i+1]<-.004&&redondear[i+2]>.002))
})

test('una cavidad abierta alterna reposo, vocal y cierre conservando la malla continua',()=>{
  const perfil={mode:'open',mouthHeight:.018,auto:true}
  const {info,leer,piel,delta}=preparar(1,'preserve',perfil)
  assert.equal(info.verticesLabios,0)
  const pos=leer(piel.attributes.POSITION,'VEC3')
  const cerrar=delta(piel,1),abrir=delta(piel,0)
  const inferior=[],superior=[]
  for(let i=0;i<pos.length;i+=3){
    if(Math.abs(pos[i])>.004)continue
    if(Math.abs(pos[i+1]+.009)<.0015)inferior.push(i)
    if(Math.abs(pos[i+1]-.009)<.0015)superior.push(i)
  }
  assert(inferior.length&&superior.length)
  assert(superior.every(i=>cerrar[i+1]<-.003))
  assert(inferior.every(i=>cerrar[i+1]>.006&&abrir[i+1]<-.003))
  const pesos=new Float32Array(33)
  pesos[1]=.48;pesos[11]=.98;pesos[23]=1
  ajustarCierre(perfil,pesos)
  assert(pesos[1]>.85&&pesos[1]<1)
  assert.equal(pesos[12],0)
  assert.equal(pesos[23],1)
})

test('la barba y las sonrisas pintadas reciben una banda interior de poco fondo',()=>{
  for(const mode of ['beard','open']){
    const r=preparar(1,'preserve',{mode,exposedTeeth:mode==='open',teeth:true,eyeClosed:true})
    assert(r.info.segmentosBoca>0&&r.info.verticesInterior>0)
    const xy=r.leer(r.piel.attributes.POSITION,'VEC3')
    const parpado=r.delta(r.piel,6)
    assert(parpado.some(n=>n>0))
    for(let i=0;i<xy.length;i+=3)assert(parpado[i+1]>=0)
    assert(r.delta(r.interior,5).some(n=>n>0))
    const base=3*(r.info.verticesRefinados+r.info.verticesOriginales)
    const abrir=r.delta(r.piel,0)
    let centro=false
    for(let i=base;i<xy.length;i+=6){
      if(Math.abs(xy[i])<.003){
        assert(abrir[i+1]-abrir[i+4]>.008)
        centro=true
      }
      if(Math.abs(xy[i])>.024)assert(Math.abs(abrir[i+1]-abrir[i+4])<1e-6)
    }
    assert(centro)
  }
})

test('se rechazan modos desconocidos y dimensiones imposibles',()=>{
  assert.throws(()=>preparar(1,'preserve',{mode:'desconocido'}),/Modo de boca/)
  assert.throws(()=>preparar(1,'preserve',{mode:'open',mouthHeight:.24}),/Altura de boca/)
})
