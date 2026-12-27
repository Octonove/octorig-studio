// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {rigBody} from '../src/body.js'
import {recuperarCentros} from '../src/body-centros.js'
import {acondicionarPlantas} from '../src/body-sole.js'
import {interpretarCuerpo,seleccionarReferencia} from '../src/motion.js'
import {prepararVoz} from '../src/performance.js'
import ref from '../src/ciclos-cmu.json' with {type:'json'}

test('0.25.1 · Sin cortes válidos el ajuste deja intacta la pose',()=>{
  const ajuste={pose:'A',palms:true,regions:{Left:{shoulderY:.79},Right:{shoulderY:.77}}}
  const copia=structuredClone(ajuste)
  assert.equal(recuperarCentros([],1,{tri:{count:0}},ajuste),undefined)
  assert.deepEqual(ajuste,copia)
})

test('0.25.1 · Una punta estrecha exige una segunda zona de apoyo ancha y baja',()=>{
  const p=[],n=[]
  for(const s of [-1,1]){
    for(let i=0;i<14;i++){
      p.push(s*(.08+i*.004),i*.0002,.095-i*.002)
      n.push(0,-.8,.6)
    }
    for(let i=0;i<8;i++){
      p.push(s*(.08+i*.004),.010,-.03)
      n.push(0,-.8,.6)
    }
    p.push(s*.1,.05,-.03)
    n.push(0,-.8,.6)
  }
  const q=p.slice()
  for(let k=0;k<q.length;k+=3)if(q[k+2]<0)q[k+1]=.02
  const antes=q.slice()
  acondicionarPlantas(q,1)
  assert.deepEqual(q,antes)
  const estado=acondicionarPlantas(p,1,n)
  assert.ok(estado.every(a=>a.despues>=22&&a.maximo<.015))
  assert.equal(p.at(-2),.05)
  for(let k=0;k<n.length;k+=3)assert.ok(Math.abs(Math.hypot(...n.slice(k,k+3))-1)<1e-6)
})

const trabajo=new URL('../../../../work/',import.meta.url)
const local=n=>new URL(n,trabajo)
const json=f=>JSON.parse(readFileSync(f))
for(const id of [1,2]){
  const fuente=local('ciego25/'+id+'.glb')
  const clave=local('ciego25/articulaciones.json')
  test('0.25.1 · Regresión abierta de 13 centros en 25/'+id,
    {skip:!existsSync(fuente)||!existsSync(clave)},async t=>{
    const f=readFileSync(fuente),original=Buffer.from(f)
    const {report:r}=await rigBody(f,{height:1.78,tejidos:true,up:'+Y',front:'+Z'})
    assert.deepEqual(f,original)
    const {origin,scale}=r.transform
    const {centros}=json(clave).find(a=>a.id===id)
    const valores=Object.entries(centros).map(([name,p])=>{
      const j=r.joints.find(z=>z.name===name)
      const d=j.position.map((x,k)=>x-(p[k]-origin[k])*scale)
      const xy=Math.hypot(...d.slice(0,2))/r.height
      const mm=Math.hypot(...d)*1000
      assert.ok(xy<=.04,name+' XY '+xy)
      assert.ok(mm<=.04*r.height*1000,name+' 3D '+mm)
      return mm
    })
    assert.equal(valores.length,13)
    assert.equal(r.anatomia.piernasMedidas,2)
    assert.ok(!r.anatomia.volumen.fuera.includes('Head'))
    assert.ok(!r.anatomia.volumen.indeterminados.includes('Head'))
    if(id===2){
      const ajuste=r.anatomia.centros.find(c=>c.hueso==='Head')
      assert.equal(ajuste.metodo,'transición cervical')
      const head=r.joints.find(j=>j.name==='Head')
      assert.ok(Math.hypot(...head.position.map((v,k)=>v-ajuste.anterior[k]))<r.height*.04)
    }
    t.diagnostic('Error 3D medio en mm = '+valores.reduce((a,b)=>a+b)/valores.length)
  })
}

for(const [idioma,carpeta] of [['pase','voces'],['ingles','english']]){
  const archivos=['ciego25/1.glb','v25/'+idioma+'/datos/1.json','v25/'+carpeta+'/1.wav','v25/'+carpeta+'/1.json'].map(local)
  test('0.25.1 · Transferencia con peso y apoyo completo en 25/1 · '+idioma,
    {skip:!archivos.every(f=>existsSync(f))},async()=>{
    const [fuente,datos,audio,marcas]=archivos
    const {bytes}=await rigBody(readFileSync(fuente),{height:1.78,tejidos:true,up:'+Y',front:'+Z'})
    const {tiempo,cues}=prepararVoz(readFileSync(audio),json(marcas))
    const {opciones}=json(datos)
    const {report:m}=interpretarCuerpo(bytes,{...tiempo,energia:cues.energy,dinamico:true,...opciones,
      referencia:seleccionarReferencia(ref,opciones)})
    assert.ok(m.fisica.masaKg>0)
    assert.ok(m.fisica.viable)
    assert.equal(m.fisica.sinReparto,0)
    assert.equal(m.medicion.equilibrio.voz.fuera,0)
    assert.ok(m.deslizamientoMax<.005)
  })
}
