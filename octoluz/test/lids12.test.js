// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {project} from '../src/face-view.js'
import {integrarParpados,libertadOrbital,revisarOrientacion} from '../src/lid-skin.js'
import {campo} from '../src/musculos.js'

// Superficie curva con dos islas UV contiguas. La detección aproximada
// incluye parte del pómulo. Solo hay una hendidura visible y está inclinada.
function caso({conIris=true,escala=1}={}){
  const pos=[],tri=[],color=[],duplicados=[]
  const skin=[.57,.31,.16]
  for(let parte=0;parte<=1;parte++){
    const inicio=pos.length/3
    for(let j=0;j<=96;j++)for(let i=0;i<=48;i++){
      const x=(i+parte*48-48)/60,y=(j-48)/60,t=y-.083*x
      const radio=Math.hypot(x/.37,t/.126)
      const z=.087*Math.max(0,1-(x/.58)**2-(t/.49)**2)
      pos.push((x+1)*escala,y*escala,z*escala)
      color.push(...(!conIris||radio>=1?skin:Math.abs(x)<.14?[.012,.011,.04]:[.85,.88,.84]))
      const k=inicio+j*49+i
      if(i&&j)tri.push(k-50,k-49,k,k-50,k,k-1)
      if(parte&&i===0)duplicados.push([j*49+48,k])
    }
  }
  const geo={pos,tri,color,stride:3}
  const cam={cx:escala,top:escala,span:escala*2,rows:256,cols:256}
  const vista=project(geo,cam),mapa=new Uint8Array(vista.z.length).fill(1)
  const ojos=[{side:-1,covered:true},{side:1,width:escala,center:[escala,-.146*escala,.08*escala],skin}]
  const perfil={eye:[escala,0,.087*escala],regions:{eyes:ojos}}
  const morfos=Array.from({length:11},()=>new Map()),claves=new Float32Array(33)
  claves[17]=1
  for(const k of [8,19,30])claves[k]=.8
  const informe=integrarParpados(perfil,{vista,mapa},pos,tri,morfos,claves)
  const evaluar=t=>{
    const p=pos.slice()
    for(const [i,d] of morfos[6])for(let k=0;k<3;k++)p[3*i+k]+=t*d[k]
    return p
  }
  return {geo,duplicados,evaluar,morfos,claves,informe,cam}
}

test('cierre por la propia piel, conserva las dos islas UV y la movilidad de la ceja',()=>{
  const {informe,geo,duplicados,evaluar,morfos,claves}=caso()
  assert.equal(informe.method,'piel-uv')
  assert.deepEqual(informe.covered,[-1])
  assert.equal(informe.vertices,morfos[6].size)
  const [ojo]=informe.eyes
  assert(Math.abs(ojo.y)<.04&&ojo.height<.37&&ojo.inclinacion>0)
  assert(ojo.restricciones>0&&ojo.relieve>.005&&ojo.relieve<.14)
  assert.equal(ojo.pendientes,0)
  assert.equal(claves[19],0)
  assert.equal(claves[8],claves[30])
  assert(claves[8]>.75)
  for(const [a,b] of duplicados)assert.deepEqual(morfos[6].get(a),morfos[6].get(b))
  assert.deepEqual(evaluar(0),geo.pos)
  for(const t of [.18,.52,.79,1,.62,.125,0]){
    const p=evaluar(t)
    for(let i=0;i<geo.tri.length;i+=3){
      const [a,b,c]=geo.tri.slice(i,i+3).map(k=>k*3)
      assert((p[b]-p[a])*(p[c+1]-p[a+1])>(p[c]-p[a])*(p[b+1]-p[a+1]))
    }
  }
  const fila=y=>duplicados[48+y][0]*3
  const inicio=geo.pos[fila(6)+1]-geo.pos[fila(-6)+1],fin=evaluar(1)
  const hueco=fin[fila(6)+1]-fin[fila(-6)+1]
  assert(hueco>0&&hueco<inicio*.06)
  assert.equal(libertadOrbital(informe,geo.pos,fila(0)/3),0)
  assert.equal(libertadOrbital(informe,geo.pos,fila(35)/3),1)
})

test('la proyección del iris decrece y se recupera sin otra malla ni deriva de la textura',()=>{
  const {geo,evaluar,cam}=caso({escala:.032})
  const area=t=>{
    const {rgb}=project({...geo,pos:evaluar(t)},cam)
    let n=0
    for(let i=0;i<rgb.length;i+=3)if(rgb[i]>0&&rgb[i]<76)n++
    return n
  }
  const a=area(0),b=area(.5),c=area(1)
  assert(a>300&&b>a*.35&&b<a*.65&&c<a*.075)
  assert.equal(area(0),a)
})

test('sin contraste local suficiente se conserva intacta la entrada para la vía alternativa',()=>{
  const {informe,morfos,claves}=caso({conIris:false})
  assert.equal(informe,null)
  assert.equal(morfos[6].size,0)
  assert.equal(claves[19],claves[8])
})

test('la piel y el iris comparten el campo muscular cuando el cierre está integrado',()=>{
  const fibra={zona:'ocular',base:[0,0,0],radio:[1,1,1],viaje:[0,1,.2]}
  const gesto=(id,libre)=>campo(fibra,[0,0,0],id,1,false,libre)
  assert.equal(gesto(3),null)
  assert.deepEqual(gesto(3,.5),gesto(1,.5))
  assert.deepEqual(gesto(1,0),[0,0,0])
})

test('la combinación de canales puede girar una cara entre claves con extremos positivos',()=>{
  const pos=[0,0,0,1,0,0,0,1,0],tri=[0,1,2],formas=Array.from({length:8},()=>Array(9).fill(0))
  formas[6][7]=-1.5
  formas[7][3]=-3
  const inicio=Array(8).fill(0),fin=[0,0,0,0,0,0,1,1]
  const r=revisarOrientacion({pos,tri,formas},[inicio,fin,inicio])
  assert.equal(r.giros,2)
  assert.equal(r.fraccionMaxima,1)
  assert.equal(r.peorTramo,0)
})
