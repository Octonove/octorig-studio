// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {separarPaso,inclinarPies} from '../src/body-base31.js'
import {ajustarAsiento} from '../src/motion-apoyos.js'

function bipedestacion(h,puente=false){
 const p=[],t=[],segmentos=20
 for(const s of [-1,1]){
   const base=p.length/3
   for(let j=0;j<12;j++)for(let i=0;i<segmentos;i++){
     const y=.031*j
     p.push(h*s*(.039+(.044-.022*j/11)*Math.cos(i*2*Math.PI/segmentos)),y*h,
       h*(s*.064+(.08-.015*j/11)*Math.sin(i*2*Math.PI/segmentos)))
     const k=base+segmentos*j+i
     if(j&&i)t.push(k,k-segmentos,k-1,k-1,k-segmentos,k-segmentos-1)
   }
 }
 if(puente)t.push(0,12*segmentos,1)
 const raw=Buffer.from(new Uint16Array(t).buffer)
 return {p,n:p.map((_,k)=>Number(k%3===0)),model:{raw,tri:{count:t.length,start:0,size:2,stride:2}}}
}

test('El talón que cruza el plano central conserva el lado de su pierna al separar las suelas',()=>{
 for(const h of [.72,1.78,2.4]){
   const {p,n,model}=bipedestacion(h),original=p.slice()
   const r=separarPaso(p,h,n,model)
   assert.equal(r.ajustes.length,2)
   for(let k=0;k<p.length;k+=3){
     assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<1e-8)
     if(p[k+1]<h*.057){
       assert.ok((k<p.length/2?-1:1)*p[k]>=.0259*h)
       assert.ok(Math.abs(p[k+2])<=h*.08001)
     }
     if(p[k+1]>.33*h)assert.deepEqual(p.slice(k,k+3),original.slice(k,k+3))
   }
   const ya=p.slice()
   assert.equal(separarPaso(p,h,n,model),undefined)
   assert.deepEqual(p,ya)
 }
})
test('Una cara que une las suelas impide el ajuste por componentes',()=>{
 const {p,n,model}=bipedestacion(1,true),original=p.slice()
 assert.equal(separarPaso(p,1,n,model),undefined)
 assert.deepEqual(p,original)
})

test('Un calzado escaso de puntos con plano inclinado gana base y no arrastra el tronco',()=>{
 for(const h of [1,2.1]){
   const p=[]
   for(const s of [1,-1])for(let i=0;i<12;i++)for(const x of [.052,.099]){
     p.push(s*x*h,.0024*i*h,(.04+i*.012)*h)
   }
   for(let i=0;i<46;i++)p.push(0,h*.55,h*(i%2?.052:-.052))
   const copia=p.slice(),n=p.map((_,i)=>Number(i%3===1))
   const ajustes=inclinarPies(p,h,n)
   assert.equal(ajustes.length,2)
   assert.ok(ajustes.every(q=>q.profundidad<0&&q.muestras===24))
   assert.deepEqual(p.slice(144),copia.slice(144))
   assert.ok(p.slice(0,144).every((v,k)=>k%3!==1||v>=0&&v<.001*h))
   assert.ok(n.every(Number.isFinite))
   const ya=p.slice()
   assert.deepEqual(inclinarPies(p,h,n),[])
   assert.deepEqual(p,ya)
 }
})

test('Poca evidencia transversal deja intacta la suela',()=>{
 const p=[]
 for(let i=0;i<16;i++)p.push(.05,.002*i,.01*i)
 const antes=p.slice()
 assert.deepEqual(inclinarPies(p,1),[])
 assert.deepEqual(p,antes)
})

test('La transferencia al asiento requiere tiempo material suficiente y conserva las pausas largas',()=>{
 const planes=Array.from({length:119},()=>({torso:[0,0,0],sentado:0}))
 const datos={planes,A:48,B:71,fps:24,long:1}
 assert.equal(ajustarAsiento({...datos,B:55}),undefined)
 const a=ajustarAsiento(datos)
 assert.ok(a.cuadros>=3&&a.tiempo>.68)
 assert.equal(planes[0].sentado,0)
 assert.equal(planes.at(-1).sentado,0)
 // El intervalo se extiende 0,31 s antes y 0,41 s después de la voz.
 const centro=Math.round((datos.A+datos.B+.10*datos.fps)/2)
 assert.equal(planes[centro].sentado,1)
 assert.ok(planes.filter(p=>p.sentado===1).length>=3)
 const copia=structuredClone(planes)
 assert.equal(ajustarAsiento(datos),undefined)
 assert.deepEqual(planes,copia)
})
