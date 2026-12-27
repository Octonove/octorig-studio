import test from 'node:test'
import assert from 'node:assert/strict'
import {hierarchy} from '../src/ray-geometry.js'
import {cinema} from '../src/cinema.js'
import {fresh,change} from '../src/scene.js'
import {run} from '../src/octo.js'
import {voicePath} from '../src/files.js'

test('El BVH conserva cada triángulo y actualiza las cajas sin reordenar una pose nueva',()=>{
  const n=137,pos=new Float32Array(12*n),faces=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    const x=i%7,y=i%5,z=i%3
    pos.set([x,y,z,0,x+1,y,z,0,x,y+1,z,0],12*i)
    faces.set([3*i,3*i+1,3*i+2,i],4*i)
  }
  const {tree,triangles,used,refit}=hierarchy(pos,faces,n)
  const order=triangles.slice()
  function verify(){
    const seen=new Set()
    for(let i=0;i<used;i++){
      const k=8*i,a=tree[k+3],end=tree[k+7]
      if(a<0){
        assert(i+1< -a&&-a<end&&end<=used)
        for(const sub of [i+1,-a])for(let d=0;d<3;d++){
          assert(tree[k+d]<=tree[8*sub+d])
          assert(tree[k+4+d]>=tree[8*sub+4+d])
        }
      }else for(let t=a-1;t<end;t++){
        const id=triangles[4*t+3]
        assert(!seen.has(id));seen.add(id)
        for(let v=0;v<3;v++)for(let d=0;d<3;d++){
          const p=pos[triangles[4*t+v]*4+d]
          assert(p>=tree[k+d]&&p<=tree[k+4+d])
        }
      }
    }
    assert.equal(seen.size,n)
  }
  verify()
  pos[0]=-20;pos[11*12+1]=33
  refit();verify()
  assert.deepEqual(order,triangles)
  assert(tree[0]<-19.99&&tree[5]>32.99)
  assert.throws(()=>hierarchy(pos,faces,0))
})
test('El render rechaza parámetros inválidos antes de abrir el navegador',async()=>{
  for(const param of [{samples:0},{bounces:13},{frame:2,end:1},{frame:0,end:800},{width:121},{voice:'../voz.wav'},{voice:'otro.wav'}]){
    await assert.rejects(cinema(fresh(),param))
  }
})
test('La voz solo admite nombres locales y se puede retirar por una operación de escena',()=>{
  const s=change(fresh(),[{op:'voice',file:'voz.wav'}])
  assert.equal(s.voice,'voz.wav')
  assert.equal(change(s,[{op:'voice',file:null}]).voice,undefined)
  for(const file of ['../voz.wav','D:/voz.wav','a.glb','x.m3u8']){
    assert.throws(()=>change(s,[{op:'voice',file}]))
    assert.throws(()=>voicePath(file))
  }
})
test('Los comandos de cuerpo, render y animación no se pueden delegar en una CLI externa',async()=>{
  for(const op of ['doctor','infer','prepare','animate','retarget','face','render','otro']){
    await assert.rejects(run([op]),/no permitida/)
  }
})
