// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {hocico} from '../src/semantic-muzzle.js'

// Relieve continuo en una sola malla. La mancha derecha conserva el
// mismo albedo que el ojo incluso en los casos en que sólo está pintada.
function superficie({globo=true,cuenca=false,sombra=false,cavidad=true,pendiente=0}={}){
  const pos=[],tri=[],uv=[],n=228,w=512,pixels=Buffer.alloc(3*w*w)
  function muestra(x,y){
    let z=.15+pendiente*(.5-y),rgb=[168,151,108]
    for(const u of [.31,.69]){
      const r=Math.hypot(x-u,y-.34)/.059
      if(r>=1)continue
      rgb=[32,28,21]
      if(cuenca&&r<.31)rgb=[72,63,51]
      if(u>.5||!globo)continue
      z+=cuenca ? .059*(.14*Math.exp(-((r/.24)**2))+.28*Math.exp(-(((r-.7)/.2)**2))) : .029*(1-r*r)
    }
    const a=cuenca ? .092 : .17,t=(x-.5)/a
    const borde=.578-.009*t*t,abajo=y-borde
    if(cuenca)z+=.15*Math.exp(-(((x-.5)/.19)**2+((y-.58)/.127)**2))
    if(t*t<1&&abajo>=0&&abajo<(cuenca ? .18 : .035)*Math.sqrt(1-t*t)){
      rgb=sombra?[13,16,19]:[183,65,84]
      if(cavidad)z+=cuenca?-.105+.39*abajo:-.061
    }
    return {rgb,z}
  }
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    pixels.set(muestra((i+.5)/w,(j+.5)/w).rgb,3*(j*w+i))
  }
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const x=i/n,y=j/n,k=j*(n+1)+i
    pos.push(2+1.6*x,1-1.6*y,.5+1.6*muestra(x,y).z)
    uv.push(x,y)
    if(i&&j)tri.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  return {pos,tri,uv,map:{w,h:w,pixels}}
}

test('Una cúpula oscura y una mancha plana simétrica sólo justifican un ojo',()=>{
  const r=hocico(superficie())
  assert.equal(r.eyes.length,1)
  assert.equal(r.mouths.length,1)
  const [o]=r.eyes,[m]=r.mouths
  assert.ok(Math.abs(o.center[0]-(2+1.6*.31))<.012)
  assert.ok(Math.abs(o.width-1.6*.118)<.015)
  assert.equal(o.evidence.semantic,'darkGlobe')
  assert.equal(m.kind,'lips')
  assert.ok(m.gap>.03&&m.evidence.sections>=8&&m.evidence.recess>.1)
  assert.ok(r.confidence>=.5)
})

test('Un interior oscuro exige un segundo margen por detrás de la abertura',()=>{
  const r=hocico(superficie({sombra:true}))
  assert.equal(r.eyes.length,1)
  assert.equal(r.mouths[0].evidence.interior,'shadow')
  assert.ok(r.mouths[0].evidence.returnSlope>.04)
})

test('El contorno de pelo no se usa como diámetro del ojo ni la punta de lengua como boca',()=>{
  const r=hocico(superficie({cuenca:true}))
  assert.equal(r.eyes.length,1)
  assert.equal(r.eyes[0].evidence.semantic,'furSocket')
  assert.ok(r.eyes[0].width<1.6*.08)
  const [m]=r.mouths
  assert.equal(m.kind,'jaw')
  assert.equal(m.evidence.estimatedGap,true)
  assert.ok(Math.abs(m.center[1]-(1-1.6*.58))<.08)
  assert.ok(m.gap<.08)
})

test('Las superficies planas, la sombra sin depresión y una pendiente uniforme se rechazan',()=>{
  assert.equal(hocico(superficie({globo:false})),null)
  assert.equal(hocico(superficie({sombra:true,cavidad:false})),null)
  assert.equal(hocico(superficie({cavidad:false,pendiente:1.28})),null)
})
