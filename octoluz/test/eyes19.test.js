// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {separarTejidos,factoresTejido,retratoFrontal} from '../src/face-tissues.js'
import {reconstruirOjos} from '../src/eye-tissue.js'
import {refinar} from '../src/face-anatomy.js'

const rostro={
  eyes:[-1,1].map(s=>({center:[s*.5,1,0],width:.49,height:.19,evidence:{semantic:'iris'}})),
  mouths:[{center:[0,0,0],width:.85,height:.15,kind:'lips'}]
}
// Una sola rejilla, sin islas, con cinco materiales de verdad conocida.
function superficie(barba=true){
  const datos={POSITION:{a:[],d:3},COLOR_0:{a:[],d:3},TEXCOORD_0:{a:[],d:2}}
  const tri=[],n=81
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i-40)/20,y=(j-32)/20,id=j*n+i
    const labio=Math.abs(x)<.31&&Math.abs(y)<.066
    const pelo=y>1.65||Math.abs(x)>1&&y>.5
    const vello=barba&&Math.abs(x)<.7&&y<.18&&y>-.66
    datos.POSITION.a.push(x,y,0)
    datos.COLOR_0.a.push(...(labio?[.53,.042,.034]:pelo||vello?[.04,.024,.021]:
      y< -1.05?[.05,.08,.51]:[.60,.32,.21]))
    datos.TEXCOORD_0.a.push(i/81,j/81)
    if(i&&j)tri.push(id-n-1,id-n,id-1,id-1,id-n,id)
  }
  const at=(x,y)=>(32+Math.round(y*20))*n+40+Math.round(x*20)
  return {datos,tri,at}
}

test('una superficie con barba conserva el centro del labio y protege pelo y ropa',()=>{
  const {datos,tri,at}=superficie()
  const a=separarTejidos(datos,tri,rostro,null)
  const f=factoresTejido(JSON.parse(JSON.stringify(a.mascara)),a.factor.length)
  assert.deepEqual(f,a.factor)
  for(const [x,y,clase] of [[0,0,'labio'],[0,-.32,'barba'],[0,2,'pelo'],[.4,-1.3,'ropa'],
    [.5,.55,'piel'],[-.5,1,'orbita']])assert.equal(a.clases[a.etiqueta[at(x,y)]],clase)
  assert.equal(f[at(0,0)],1)
  // La barba frena de forma gradual entre el labio y la piel que tiene debajo.
  // Frenarla de golpe plegaba la barbilla al abrir la boca.
  assert.ok(f[at(0,-.4)]<.4&&f[at(0,-.2)]>f[at(0,-.4)]&&f[at(0,-.6)]>f[at(0,-.4)])
  assert.equal(f[at(0,2)],0)
  assert.equal(f[at(.4,-1.3)],0)
  assert.equal(f[at(.5,.55)],1)
})

test('el borde de la barba no salta aunque coincida con una costura de la textura',()=>{
  const {datos,tri}=superficie(),n=81,columna=53,copia=new Map()
  // Isla derecha con su propia copia del borde y color de piel.
  for(let j=0;j<n;j++){
    const id=j*n+columna
    copia.set(id,datos.POSITION.a.length/3)
    datos.POSITION.a.push(...datos.POSITION.a.slice(3*id,3*id+3))
    datos.COLOR_0.a.push(.60,.32,.21)
    datos.TEXCOORD_0.a.push(.9,j/81)
  }
  for(let k=0;k<tri.length;k+=3)if(tri.slice(k,k+3).some(i=>i%n>columna&&i<n*n))
    for(let c=k;c<k+3;c++)tri[c]=copia.get(tri[c])??tri[c]
  const {factor}=separarTejidos(datos,tri,rostro,null),p=datos.POSITION.a
  const dentro=i=>Math.abs(p[3*i])<=1.4&&p[3*i+1]>=-.98&&p[3*i+1]<=1.95
  let peor=0
  for(let k=0;k<tri.length;k+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){
    const i=tri[k+a],j=tri[k+b]
    if(dentro(i)&&dentro(j))peor=Math.max(peor,
      Math.abs(factor[i]-factor[j])/(Math.hypot(p[3*i]-p[3*j],p[3*i+1]-p[3*j+1])/.85))
  }
  for(const [i,j] of copia)if(p[3*i+1]>-.95&&p[3*i+1]<.45)assert.equal(factor[i],factor[j])
  assert.ok(peor<1.85,'pendiente '+peor)
})

test('una boca oscura aislada no justifica barba y una boca radial queda sin prior de retrato',()=>{
  const {datos,tri}=superficie(false)
  assert.equal(separarTejidos(datos,tri,rostro,null).informe.grupos.barba,0)
  const a=structuredClone(rostro)
  a.mouths[0].kind='radial'
  assert.equal(retratoFrontal(a),false)
  assert.equal(separarTejidos(datos,tri,a,null),null)
  delete datos.COLOR_0
  assert.equal(separarTejidos(datos,tri,rostro,null),null)
})

test('subdividir el iris interpola UV, conserva los vértices originales y normaliza pesos',()=>{
  const datos={POSITION:{d:3,a:[0,0,0,1,0,0,0,1,0,1,1,0]},TEXCOORD_0:{d:2,a:[0,0,1,0,0,1,1,1]},
    JOINTS_0:{d:4,a:[1,0,0,0,2,0,0,0,1,0,0,0,2,0,0,0]},WEIGHTS_0:{d:4,a:Array(4).fill([1,0,0,0]).flat()}}
  const antes=datos.POSITION.a.slice()
  for(const d of Object.values(datos))d.extra=[]
  const tri=refinar(datos,[0,1,2,1,3,2],[[.28,.25,0,.1,.1,.1,.09]])
  const p=datos.POSITION.a
  assert.deepEqual(p.slice(0,12),antes)
  assert.ok(tri.length>6&&p.length>12)
  assert.ok(tri.every(i=>i<p.length/3))
  for(let i=0;i<p.length/3;i++){
    assert.deepEqual(datos.TEXCOORD_0.a.slice(i*2,i*2+2),p.slice(i*3,i*3+2))
    assert.ok(Math.abs(datos.WEIGHTS_0.a.slice(i*4,i*4+4).reduce((a,b)=>a+b)-1)<1e-6)
  }
})

test('la banda de piel conserva variación de textura y cierra sin invertir el paño',()=>{
  const {datos,tri}=superficie()
  const n=datos.POSITION.a.length/3
  const pixels=Uint8Array.from({length:3*128**2},(_,i)=>200+Math.round(15*Math.sin(Math.floor(i/3))))
  const r=reconstruirOjos(datos,tri,rostro.eyes,rostro.mouths,1e5,{w:128,h:128,pixels},true)
  for(const {mov,info} of r.salidas){
    assert.equal(info.mode,'surface-lids')
    assert.equal(info.support.method,'bounded-meridians/2')
    assert.ok(info.material.transferred>200)
    assert.equal(info.support.closedTurn,0)
    assert.ok(mov.size>1000&&[...mov.keys()].every(i=>i>=n))
    const c=datos.COLOR_0.a
    const detalle=new Set([...mov.keys()].map(i=>Math.round(c[i*3]*255)))
    assert.ok(detalle.size>10)
    // Con el ojo abierto la banda se recoge en su raíz y no dibuja un cerco.
    const p=datos.POSITION.a,area=fin=>{
      let total=0
      for(let k=0;k<r.tri.length;k+=3){
        const t=r.tri.slice(k,k+3)
        if(!t.every(i=>i>=info.first&&i<info.first+info.count))continue
        const [a,b,c]=t.map(i=>[p[3*i],p[3*i+1]+(fin?mov.get(i)?.[1]??0:0)])
        total+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))
      }
      return total
    }
    assert.ok(area(false)<.05*area(true),'banda visible '+area(false)/area(true))
  }
})

test('con el ojo humano ya medido, la cuenca no se confunde con el globo',()=>{
  const modos=completo=>{
    const {datos,tri}=superficie(),eyes=structuredClone(rostro.eyes)
    for(const o of eyes){
      const base=datos.POSITION.a.length/3,[a,b,c]=[.71*o.width,.72*o.height,.2*o.width]
      for(let j=0;j<=16;j++)for(let i=0;i<32;i++){
        const u=i*Math.PI/16,v=j*Math.PI/16
        datos.POSITION.a.push(o.center[0]+a*Math.cos(u)*Math.sin(v),1+b*Math.sin(u)*Math.sin(v),c*Math.cos(v))
        datos.COLOR_0.a.push(.60,.32,.21);datos.TEXCOORD_0.a.push(i/64,j/64)
        const k=base+32*j+i,l=i===31?k-31:k+1
        if(j)tri.push(k-32,k,l-32,k,l,l-32)
      }
      o.center[2]=c
      if(completo)o.evidence.completo=true
    }
    return reconstruirOjos(datos,tri,eyes,rostro.mouths,1e5,{w:8,h:8,pixels:new Uint8Array(192).fill(200)},true).salidas.map(o=>o.info.mode)
  }
  assert.deepEqual(modos(false),['detached-lids','detached-lids'])
  assert.deepEqual(modos(true),['surface-lids','surface-lids'])
})
