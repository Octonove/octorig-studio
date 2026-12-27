// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {CylinderGeometry,SphereGeometry} from 'three'
import {fijarPiezas} from '../src/piezas-altas.js'

const nombres=['Spine2','Neck','Head','LeftArm','RightArm','LeftHand']
// Cuerpo de altura 1 en una sola malla, con un mástil inclinado que sube desde la espalda.
function figura({z=-.09,unido='torso',mano=false}={}){
  const p=[],T=[],partes={}
  const poner=(n,g)=>{const base=p.length/3;partes[n]=[base,base+g.getAttribute('position').count];p.push(...g.getAttribute('position').array);T.push(...[...g.index.array].map(i=>i+base))}
  const esfera=(x,y,rx,ry)=>new SphereGeometry(1,24,24).scale(rx,ry,rx).translate(x,y,0)
  poner('torso',esfera(0,.6,.12,.18));poner('cuello',esfera(0,.79,.04,.08));poner('cabeza',esfera(0,.9,.07,.1))
  poner('mastil',new CylinderGeometry(.012,.012,.3,12,30).rotateZ(-.3).translate(.13,.82,z))
  // Un triángulo basta para que dos partes sean la misma malla.
  const cerca=(n,y)=>{const [a,b]=partes[n];let m=a;for(let i=a;i<b;i++)if(Math.abs(p[3*i+1]-y)<Math.abs(p[3*m+1]-y))m=i;return m}
  const unir=(a,ya,b,yb)=>T.push(cerca(a,ya),cerca(a,ya),cerca(b,yb))
  unir('torso',.7,'cuello',.73);unir('cuello',.84,'cabeza',.86);unir(...(unido==='torso'?['torso',.7,'mastil',.7]:['cabeza',.95,'mastil',.95]))
  const joints=[[0,.7,0],[0,.78,0],[0,.83,0],[.1,.75,0],[-.1,.75,0],[.3,.8,0]].map((position,k)=>({name:nombres[k],position}))
  const n=p.length/3,indices=new Uint16Array(4*n),weights=new Float32Array(4*n)
  for(let i=0;i<n;i++){
    const t=Math.max(0,Math.min(1,(p[3*i+1]-.74)/.1)),suyo=mano&&i>=partes.mastil[0]
    indices.set(suyo?[5,2]:[0,2],4*i);weights.set(suyo?[.6,.4]:[1-t,t],4*i)
  }
  return {p:Float64Array.from(p),T:Uint32Array.from(T),joints,piel:{indices,weights},partes}
}
const fijar=f=>fijarPiezas(f.p,1,f.T,f.joints,f.piel)

test('Un mástil a la espalda se mueve entero con el torso y no sigue a la cabeza',()=>{
  const f=figura(),antes=f.piel.weights.slice(),r=fijar(f)
  assert.equal(r.length,1);assert.deepEqual(r[0].huesos,['Spine2'])
  for(let i=0;i<f.p.length/3;i++){
    if(i<f.partes.mastil[0])assert.deepEqual([...f.piel.weights.slice(4*i,4*i+4)],[...antes.slice(4*i,4*i+4)],'El cuerpo conserva su reparto')
    else if(f.p[3*i+1]>r[0].altura)assert.deepEqual([f.piel.indices[4*i],f.piel.weights[4*i]],[0,1])
    else assert.equal([0,1,2,3].reduce((s,k)=>s+(f.piel.indices[4*i+k]===2?f.piel.weights[4*i+k]:0),0),0)
  }
})
test('Lo que nace de la cabeza o de la mano no se toca',()=>{
  for(const f of [figura({unido:'cabeza'}),figura({mano:true})]){
    const antes=structuredClone(f.piel)
    assert.deepEqual(fijar(f),[]);assert.deepEqual(f.piel,antes)
  }
})
