// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {crearParpados} from '../src/face-lids.js'
import {project} from '../src/face-view.js'

// Superficie asimétrica con una córnea abombada y una pequeña cresta
// situada entre las columnas de la rejilla del párpado.
function caso(montura=false){
  const pos=[],tri=[],cx=1,alto=.62
  for(let j=0;j<=120;j++)for(let i=0;i<=120;i++){
    const u=i/80-.75,v=j/80-.75
    const r2=4*(u*u+(v-.09*u)**2)
    const z=.115*Math.max(0,1-r2)+.018*Math.exp(-900*(u-.112)**2-460*(v+.07)**2)
    pos.push(cx+u,alto*v,z+.1*u)
    const k=j*121+i
    if(i&&j)tri.push(k-122,k-121,k,k-122,k,k-1)
  }
  if(montura){
    const n=pos.length/3
    for(const [u,v] of [[-.31,.18],[-.18,.18],[-.18,.4],[-.31,.4]])pos.push(cx+u,v*alto,.38)
    tri.push(n,n+1,n+2,n,n+2,n+3)
  }
  const centro=[cx,0,.115],geo={pos,tri},tiras=[],caras=[],puntos=[]
  const perfil={eye:centro,eyeWidth:1,eyeHeight:alto,mouth:[0,-2,0],
    regions:{eyes:[{side:-1,covered:true},{side:1,center:centro,width:1,height:alto}]}}
  function rejilla(u,v,fn){
    const inicio=puntos.length
    tiras.push({inicio,u,v})
    for(let j=0;j<=v;j++)for(let i=0;i<=u;i++){
      fn(i/u,j/v)
      const k=inicio+j*(u+1)+i
      if(i&&j)caras.push(k-u-2,k-u-1,k,k-u-2,k,k-1)
    }
  }
  const informe=crearParpados(perfil,geo,rejilla,(q,n,c,delta)=>{
    assert(q[0]>0&&n.every(Number.isFinite))
    puntos.push(t=>q.map((x,k)=>x+delta[6][k]*t))
  },q=>q)
  const vista={cx,cols:320,rows:240,top:.6,span:1.6}
  const proyectar=t=>project({pos:puntos.flatMap(p=>p(t)),tri:caras},vista).z
  return {informe,puntos,tiras,proyectar,base:project(geo,vista).z}
}

test('contacto bilateral en la costura, sin solape durante el parpadeo',()=>{
  const {informe,puntos,tiras:[abajo,arriba]}=caso()
  assert.deepEqual(informe.covered,[-1])
  assert.equal(informe.contact.length,1)
  const [m]=informe.contact
  assert.equal(m.side,1)
  assert.equal(m.seamPairs,abajo.u+1)
  assert(m.samples>0&&m.penetrationsBefore>0)
  assert.equal(m.penetrationsAfter,0)
  assert(m.minClearance>0)
  for(let i=1;i<abajo.u;i++){
    const sup=puntos[arriba.inicio+i],inf=puntos[abajo.inicio+abajo.v*(abajo.u+1)+i]
    for(const t of [0,.38,.619,.97,.999])assert(sup(t)[1]>inf(t)[1])
    assert(Math.hypot(...sup(1).map((x,k)=>x-inf(1)[k]))<1e-12)
  }
})

test('la malla proyectada evita la córnea incluso entre muestras del barrido',()=>{
  const {base,proyectar}=caso()
  assert(!proyectar(0).some(Number.isFinite))
  for(const t of [.41,.63,.87,1]){
    const z=proyectar(t)
    let visibles=0
    for(let i=-72;i<=72;i++)for(let j=-46;j<=46;j++){
      if((i/72)**2+(j/46)**2>1)continue
      const k=(120+j)*320+160+i
      if(t<1&&!Number.isFinite(z[k]))continue
      assert(z[k]>base[k],`Penetración en ${i},${j} al ${100*t} %`)
      visibles++
    }
    assert(visibles>0)
    if(t<.64)assert(!Number.isFinite(z[120*320+160]))
  }
})

test('la montura por delante del ojo no arrastra el párpado',()=>{
  const {informe,proyectar,base}=caso(true)
  assert(informe.contact[0].occluded>0)
  const k=84*320+111
  for(const t of [.75,1]){
    const z=proyectar(t)
    assert(Number.isFinite(z[k])&&z[k]<base[k])
  }
})
