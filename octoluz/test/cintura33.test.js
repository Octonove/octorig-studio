// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {protegerCintura} from '../src/cintura33.js'
import {protegerMangas} from '../src/manga33.js'
import {rigBody} from '../src/body.js'
import {abrirGLB} from '../src/face-glb.js'

function banco(altura=1){
  const p=[],caras=[],etiqueta=[]
  function tira(x,y0,y1,ancho,nombre){
    for(let i=0;i<32;i++)for(let j=0;j<12;j++){
      const k=etiqueta.push(nombre)-1
      p.push(altura*(x+ancho*j/11),altura*(y0+(y1-y0)*i/31),0)
      if(i&&j)caras.push(k-13,k-1,k-12,k-12,k-1,k)
    }
  }
  tira(-.09,.15,.82,.18,'Hips')
  const joints=[]
  const poner=(name,x,y)=>joints.push({name,position:[x*altura,y*altura,0]})
  for(const [k,n] of ['Hips','Spine','Spine1'].entries())poner(n,0,.49+.082*k)
  for(const [k,lado] of ['Left','Right'].entries()){
    const s=k?-1:1
    poner(lado+'Arm',s*.14,.774)
    poner(lado+'ForeArm',s*.17,.62)
    poner(lado+'Hand',s*.22,.48)
    poner(lado+'UpLeg',s*.056,.46)
  }
  function armar(libres,pose){
    if(libres){
      tira(-.23,.412,.746,.034,'RightForeArm')
      tira(.196,.412,.746,.034,'LeftForeArm')
    }
    const indices=new Uint16Array(etiqueta.length*4),weights=new Float32Array(indices.length)
    const id=n=>joints.findIndex(j=>j.name===n)
    for(const [i,n] of etiqueta.entries()){
      const y=p[i*3+1]/altura
      const error=n==='Hips'?y>.42&&y<.56:y>.588&&y<.602
      indices[4*i]=id(n);weights[4*i]=error?.3:1
      if(error){
        indices[4*i+1]=n==='Hips'?id(p[i*3]<0?'RightHand':'LeftHand'):id('Spine')
        weights[4*i+1]=.7
      }
    }
    const metrics={passive:Array(30),mangas:{unidas:['Left','Right']}}
    const t=Uint32Array.from(caras)
    const modelo={raw:Buffer.from(t.buffer),tri:{count:t.length,start:0,stride:4}}
    return {p,modelo,fit:{pose,joints},etiqueta,datos:{indices,weights,metrics}}
  }
  return armar
}

test('La cintura sin ramas no debe seguir una muñeca supuesta',()=>{
  for(const h of [.3,1.8,5]){
    const {p,modelo,fit,datos}=banco(h)(false,'vertical')
    const r=protegerCintura(p,h,modelo,fit,datos)
    assert.ok(r.sinPalmas&&r.cambiados>20)
    for(let i=0;i<datos.weights.length;i+=4){
      assert.ok(Math.abs(datos.weights.slice(i,i+4).reduce((a,b)=>a+b)-1)<1e-6)
      for(let j=i;j<i+4;j++)if(datos.weights[j]>0)
        assert.doesNotMatch(fit.joints[datos.indices[j]].name,/Arm|Hand/)
    }
  }
})

test('Una mano libre o articulada conserva sus pesos en una captura vertical',()=>{
  for(const libres of [false,true]){
    const {p,modelo,fit,datos}=banco()(libres,'vertical')
    if(!libres)datos.metrics.passive=[]
    const originales=datos.weights.slice()
    assert.equal(protegerCintura(p,1,modelo,fit,datos),undefined)
    assert.deepEqual(datos.weights,originales)
  }
})

test('Las mangas separadas del tronco no se pueden unir a la columna por un pliegue',()=>{
  const {p,modelo,fit,datos,etiqueta}=banco()(true,'A')
  const r=protegerMangas(p,1,modelo,fit,datos)
  assert.ok(r.cambiados>0&&r.pendientes===0)
  for(const [i,n] of etiqueta.entries())if(n!=='Hips'){
    assert.equal(datos.weights[i*4],1)
    assert.equal(fit.joints[datos.indices[i*4]].name,n)
  }
  assert.equal(protegerMangas(p,1,modelo,fit,datos),undefined)
})

for(const [version,k] of [[32,1],[32,2],[33,2]]){
  const raiz=new URL('../../../../work/v'+version+'/',import.meta.url)
  const reparto=new URL('reparto.json',raiz)
  const ruta=existsSync(reparto)&&new URL(JSON.parse(readFileSync(reparto))[k-1].archivo,raiz)
  test('Fuga de influencias de brazo en la captura '+version+'/'+k,
  {skip:!ruta||!existsSync(ruta)},async()=>{
    const rig=await rigBody(readFileSync(ruta),{height:1.78,up:'+Y',front:'+Z',tejidos:true,adaptativo:true})
    const {doc,leer}=abrirGLB(rig.bytes),a=doc.meshes[0].primitives[0].attributes
    const p=leer(a.POSITION,'VEC3'),j=leer(a.JOINTS_0,'VEC4',[5121,5123]),w=leer(a.WEIGHTS_0,'VEC4')
    let evidencia=0
    for(let i=0;i<p.length/3;i++){
      const u=p[i*3]/1.78,y=p[i*3+1]/1.78
      const muestra=version===32?y>.513&&y<.545:
        Math.abs(u)>.155&&y>.608&&y<.638
      if(!muestra)continue
      let total=0,brazos=0
      for(let t=i*4;t<i*4+4;t++){
        total+=w[t]
        if(/Hand|Arm|Shoulder/.test(rig.report.joints[j[t]].name))brazos+=w[t]
      }
      assert.ok(Math.abs(total-1)<1e-5)
      if(version===32)assert.ok(brazos<.001,'El pantalón sigue al brazo')
      else assert.ok(brazos>.999,'El codo está pegado al tórax')
      evidencia++
    }
    assert.ok(evidencia>30)
  })
}
