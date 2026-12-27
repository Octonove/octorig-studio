// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {transferirPeso} from '../src/motion-apoyos.js'
import {paseo} from '../src/quad-cycle.js'

const pisada=(accion='caminar',lado=0,long=1,n=10)=>({
  accion,long,fps:24,planes:Array.from({length:n+1},(_,k)=>({
    root:[0,0,k/n],feet:[0,1].map(i=>{
      const t=i===lado?k/n:0
      return {p:[i*.1,accion==='escaleras'?long*.21*t:0,long*.83*t],
        plantado:t===0||t===1,yaw:3,pitch:0}
    })
  }))
})

test('El recorrido vertical se adapta a la pierna y conserva ambos apoyos',()=>{
  for(const accion of ['caminar','girar','correr','escaleras']){
    for(const lado of [0,1]){
      const plan=pisada(accion,lado),copia=structuredClone(plan)
      const medio=pisada(accion,lado,.5)
      const resultado=transferirPeso(plan)
      transferirPeso(medio)
      assert.equal(resultado.vuelos,1)
      assert.equal(resultado.traspasos,1)
      assert.equal(Math.sign(plan.planes[0].transferencia),lado?1:-1)
      for(const [k,m] of plan.planes.entries()){
        const p=m.feet[lado],antes=copia.planes[k].feet[lado]
        assert.equal(p.p[1],2*medio.planes[k].feet[lado].p[1])
        assert.deepEqual(m.feet[1-lado],copia.planes[k].feet[1-lado])
        assert.equal(p.plantado,antes.plantado)
        assert.equal(p.yaw,antes.yaw)
        if(p.plantado)assert.deepEqual(p,antes)
        else assert.ok(p.p[1]>0)
        if(accion!=='escaleras')assert.equal(p.p[2],antes.p[2])
      }
    }
  }
})

test('La elevación precede al avance en escaleras, sin retrocesos ni deslizamiento',()=>{
  for(const n of [6,12,24,60]){
    const plan=pisada('escaleras',0,1,n)
    transferirPeso(plan)
    const pies=plan.planes.map(m=>m.feet[0].p)
    assert.ok(pies[n/2][1]>.105&&pies[n/2][2]<.415)
    assert.ok(pies.every((p,i)=>!i||p[2]>=pies[i-1][2]))
    assert.ok(plan.planes.every(m=>m.root[1]<0))
    assert.ok(pies[1][1]<=1.6/(n*n))
  }
})

test('Los planes de salto y de interacción conservan su propio reparto',()=>{
  for(const a of ['saltar','llevar','sentarse','apoyar','agacharse']){
    const plan=pisada(a),antes=structuredClone(plan)
    assert.equal(transferirPeso(plan),undefined)
    assert.deepEqual(plan,antes)
  }
})

test('Cuatro patas mantienen todas las ventanas de contacto y frenan en las anclas',()=>{
  const rig={h:1,todos:[{rest:new Vector3(0,.63,-.26)},{rest:new Vector3(0,.66,0)}],
    patas:[1,1,-1,-1].map((s,i)=>({
      label:'p'+i,ancho:.05,largoZ:.07,suelo:0,
      cadena:[.62,.42,.18,.05].map(y=>({rest:new Vector3(s*.08,y,i%2?.33:-.33)}))
    }))}
  for(const accion of ['caminar','girar','correr']){
    const op={fps:24,frames:139,inicioVoz:48,finVoz:91,accion,ritmo:true}
    const base=paseo(rig,op),nuevo=paseo(rig,{...op,rescate:true})
    // El rescate usa la ventana completa de marcha. La ruta original
    // puede reservar unos cuadros al principio y al final del plano.
    const {fase,n,aire,ciclos}=nuevo.direccion.ciclo
    assert.equal(nuevo.apoyos.length,4*(2*n+1))
    for(const [k,m] of nuevo.planes.entries()){
      const faseActual=ciclos*(k<91?Math.min(k,47):k-91)/47
      for(const [j,obj] of m.objetivos.entries()){
        const u=faseActual-fase[j]
        assert.equal(obj.vuelo,u>0&&u<n&&u%1>0&&u%1<aire-1e-8)
      }
    }
    assert.ok(nuevo.paso>base.paso)
    assert.ok(nuevo.planes.some(m=>m.reserva>0))
    for(const {inicio,fin,lado,ancla} of nuevo.apoyos){
      for(const m of nuevo.planes.slice(inicio,fin)){
        const o=m.objetivos[Number(lado.slice(1))]
        assert.ok(!o.vuelo)
        // El cambio de arco puede redondear una coordenada al interpolar.
        assert.ok(o.p.distanceTo(new Vector3(...ancla))<8*Number.EPSILON)
      }
    }
    assert.ok(nuevo.planes.slice(48,91).every(m=>!m.reserva))
    assert.deepEqual(nuevo,paseo(rig,{...op,rescate:true}))
  }
})
