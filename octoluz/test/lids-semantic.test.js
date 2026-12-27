// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {crearParpados} from '../src/face-lids.js'
import {project} from '../src/face-view.js'

// Ojo desplazado y oblicuo, con maquillaje turquesa y un iris convexo.
const skin=[.65,.29,.12],center=[-.044,.071,.003],width=.032,height=.018
const borde=(u,signo)=>center[1]+height*(.26*u+signo*.5*Math.sqrt(Math.max(0,1-4*u*u)))
const curva=signo=>Array.from({length:17},(_,i)=>borde(i/16-.5,signo))
const visible={side:-1,center,width,height,skin,upper:curva(1),lower:curva(-1)}
const perfil={eye:[.031,.066,0],mouth:[0,0,0],eyeWidth:.025,eyeHeight:.021,
  regions:{eyes:[{side:1,covered:true},visible]}}

function rostro(){
  const pos=[],color=[],tri=[]
  for(let j=0;j<=96;j++)for(let i=0;i<=96;i++){
    const u=i/48-1,x=center[0]+width*u,y=center[1]+(j-48)*height/48
    const r=(2*u)**2+4*((y-center[1])/height-.26*u)**2
    const v=(y-borde(u,1))/height
    pos.push(x,y,.003*Math.max(0,1-r))
    color.push(...(r<.6?[.01,.01,.01]:r<1?[1,1,1]:
      Math.abs(u)<.49&&v<.18&&v>=0?(v<.055?[.015,.01,.03]:[.02,.47,.58]):skin))
    const k=j*97+i
    if(i&&j)tri.push(k-98,k-97,k,k-98,k,k-1)
  }
  return {pos,color,tri,stride:3}
}

test('el ojo cubierto queda intacto y el visible sigue sus dos curvas y conserva una sola línea de pestañas',()=>{
  const geo=rostro(),tri=[],abierto=[],cerrado=[],color=[]
  function rejilla(u,v,fn){
    const base=abierto.length/3
    for(let j=0;j<=v;j++)for(let i=0;i<=u;i++){
      fn(i/u,j/v)
      const k=base+j*(u+1)+i
      if(i&&j)tri.push(k-u-2,k-u-1,k,k-u-2,k,k-1)
    }
  }
  const informe=crearParpados(perfil,geo,rejilla,(q,n,c,delta)=>{
    assert(q[0]<0)
    assert(n.every(Number.isFinite))
    abierto.push(...q)
    cerrado.push(...q.map((v,k)=>v+delta[6][k]))
    color.push(...c)
  },q=>q)
  assert.deepEqual(informe.covered,[1])
  assert.equal(informe.eyes.length,1)
  assert.equal(informe.eyes[0].x,center[0])
  assert.equal(informe.eyes[0].y,center[1])
  assert.equal(informe.vertices,abierto.length/3)
  assert.equal(informe.triangles,tri.length/3)
  const cuadro={cols:200,rows:200,cx:center[0],top:center[1]+width,span:2*width}
  const proyectar=peso=>project({pos:abierto.map((c,i)=>c+peso*(cerrado[i]-c)),tri,color,stride:3},cuadro)
  const final=proyectar(1),medio=proyectar(.55),base=project(geo,cuadro)
  assert(!proyectar(0).z.some(Number.isFinite))
  assert(!Number.isFinite(medio.z[20100]))
  for(let i=55;i<=145;i++){
    const u=(i-100)/100
    for(let j=60;j<=140;j++){
      const y=cuadro.top-j/final.px
      if(y<borde(u,-1)||y>borde(u,1))continue
      assert(final.z[j*200+i]>base.z[j*200+i],`Córnea expuesta en ${i},${j}`)
    }
  }
  // En el centro del ojo a medio cerrar la pestaña se desplaza junto con
  // la sombra turquesa. El pliegue inferior conserva el color de la piel.
  const muestras=Array.from({length:80},(_,i)=>Array.from(medio.rgb.subarray((12100+200*i)*3,(12100+200*i)*3+3)))
  assert(muestras.slice(0,40).some(([r,g,b])=>b>r&&g>r))
  assert(muestras.slice(0,40).some(([r],i)=>Number.isFinite(medio.z[12100+200*i])&&r<100))
  for(let i=40;i<80;i++)if(Number.isFinite(medio.z[12100+200*i]))assert(muestras[i][0]>170)
})

test('dos órbitas cubiertas no generan geometría',()=>{
  const p={...perfil,regions:{eyes:[1,-1].map(side=>({side,covered:true}))}}
  const vacio=crearParpados(p,rostro(),()=>assert.fail('Se dibujó sobre la máscara'))
  assert.deepEqual(vacio.covered,[-1,1])
  assert.deepEqual(vacio.eyes,[])
  assert.equal(vacio.vertices,0)
  assert.equal(vacio.triangles,0)
})
