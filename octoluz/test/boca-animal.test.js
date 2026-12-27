import test from 'node:test'
import assert from 'node:assert/strict'
import {abrirHocico} from '../src/boca-animal.js'
import {trazarHocico} from '../src/hocico-trazo.js'
import {refinar} from '../src/face-anatomy.js'
import {project} from '../src/face-view.js'

// Cabeza de juguete: un hocico alargado con la nariz delante y un surco que rodea el morro hasta los lados.
const ojos=[{center:[-.5,.42,.35]},{center:[.5,.42,.35]}]
function cabeza({surco=.05,largo=1.35,alto=-.12}={}){
  const F=190,C=300,pos=[],uv=[],tri=[]
  for(let j=0;j<=F;j++)for(let i=0;i<=C;i++){
    const e=Math.PI*(j/F-.5),g=2*Math.PI*(i%C)/C,d=[Math.cos(e)*Math.sin(g),Math.sin(e),Math.cos(e)*Math.cos(g)]
    let r=1/Math.hypot(d[0]/.56,d[1]/.6,d[2]/(d[2]>0?largo:.8))
    const y=r*d[1],lado=Math.abs(Math.atan2(d[0],d[2]))
    // Surco a media altura, de comisura a comisura
    r-=surco*Math.exp(-(((y-alto)/.022)**2))/(1+Math.exp((lado-1.15)/.03))
    // Trufa
    r+=.08*Math.exp(-(((d[0]/.16)**2)+(((y-.2)/.1)**2)))*(d[2]>0)
    pos.push(r*d[0],r*d[1],r*d[2]);uv.push(i/C,j/F)
  }
  for(let j=0;j<F;j++)for(let i=0;i<C;i++){const a=j*(C+1)+i,b=a+C+1;tri.push(a,a+1,b,a+1,b+1,b)}
  const n=pos.length/3
  return {tri,datos:{POSITION:{a:pos,d:3},TEXCOORD_0:{a:uv,d:2},JOINTS_0:{a:Array(4*n).fill(0),d:4},WEIGHTS_0:{a:Array.from({length:4*n},(_,i)=>+(i%4===0)),d:4}}}
}
function abrir(op){
  const {tri,datos}=cabeza(op),h=abrirHocico(datos,tri,{ojos,boca:{center:[0,op?.alto??-.12,1.2]}})
  if(!h)return null
  const interior={xyz:[],tri:[],color:[],pesos:[],juntas:[],norm:[],delta:Array.from({length:4},()=>new Map())}
  return {h,datos,interior,conexiones:h.interior(interior,{iA:0,iR:1,arco:2,lengua:3})}
}
const punto=(a,i)=>a.slice(3*i,3*i+3),suma=(a,b=[0,0,0])=>a.map((v,k)=>v+b[k])

test('El hocico se abre por su surco y cerrado queda igual',()=>{
  const antes=cabeza().datos.POSITION.a,{h,datos}=abrir(),P=datos.POSITION.a,n=antes.length
  assert.equal(h.info.metodo,'hocico/1')
  assert.deepEqual(P.slice(0,n),antes)
  // La comisura queda donde termina el surco, a los dos lados
  assert.ok(Math.abs(h.info.ancho-1.02)<.12,`ancho ${h.info.ancho}`)
  const sitios=new Set(Array.from({length:n/3},(_,i)=>punto(P,i).join()))
  for(let i=n/3;i<P.length/3;i++)assert.ok(sitios.has(punto(P,i).join()))
  // Barbilla abajo, nariz quieta
  let nariz=0,menton=0
  for(let i=0;i<P.length/3;i++)if(Math.abs(P[3*i])<.05&&P[3*i+2]>.9){
    const y=h.mover(i)[0][1]
    if(P[3*i+1]>.1)nariz=Math.max(nariz,Math.abs(y));if(P[3*i+1]<-.2)menton=Math.min(menton,y)
  }
  assert.ok(nariz<.01&&menton<-.25,`nariz ${nariz}, mentón ${menton}`)
})
test('Dientes, encías y lengua se mueven con el labio y no se ven con la boca cerrada',()=>{
  // El segundo hocico tiene la barbilla fina: ahí la lengua y los colmillos no caben a su tamaño
  for(const op of [{},{alto:-.51}]){
  const {h,datos,interior,conexiones}=abrir(op),pos=Float32Array.from(interior.xyz)
  assert.equal(h.info.dientes,32)
  assert.ok(interior.xyz.every(Number.isFinite)&&interior.norm.every(Number.isFinite)&&interior.tri.every(i=>i>=0&&i<pos.length/3))
  const bordes=conexiones.filter(c=>c[2]===1)
  assert.equal(bordes.length,2*h.info.bordes)
  for(const [k,id] of bordes){
    assert.ok(Math.hypot(...suma(punto(interior.xyz,k),punto(datos.POSITION.a,id).map(v=>-v)))<1e-6)
    h.mover(id).slice(0,3).forEach((v,c)=>suma(v,(interior.delta[c].get(k)??[0,0,0]).map(x=>-x)).forEach(e=>assert.ok(Math.abs(e)<1e-9)))
  }
  for(const [g,e] of [[-80,0],[-40,0],[0,0],[40,0],[80,0],[0,-70],[40,-45]]){
    const [cg,sg,ce,se]=[Math.cos(g*Math.PI/180),Math.sin(g*Math.PI/180),Math.cos(e*Math.PI/180),Math.sin(e*Math.PI/180)],op={top:1.7,span:3.4,rows:300,cols:300}
    const gira=a=>{const q=new Float32Array(a.length);for(let i=0;i<a.length;i+=3){const x=cg*a[i]-sg*a[i+2],z=sg*a[i]+cg*a[i+2];q[i]=x;q[i+1]=ce*a[i+1]-se*z;q[i+2]=se*a[i+1]+ce*z}return q}
    const piel=project({pos:gira(datos.POSITION.a),tri:h.tri},op).z,dentro=project({pos:gira(pos),tri:interior.tri},op).z
    let fuera=0;for(let i=0;i<piel.length;i++)if(dentro[i]>piel[i]+.002)fuera++
    assert.ok(fuera<8,`asoman ${fuera} píxeles a ${g} y ${e} grados`)
  }
  }
})
test('Sin surco o sin hocico, la boca sigue el método de siempre',()=>{
  assert.equal(abrir({largo:.62}),null)
  const {tri,datos}=cabeza({surco:0})
  const t=trazarHocico({pos:datos.POSITION.a,tri,uv:datos.TEXCOORD_0.a},{ojos:ojos.map(o=>o.center),boca:[0,-.12,1.2],d:1})
  assert.ok(!t||t.fuerza<.45,`fuerza ${t?.fuerza}`)
})
test('Una arista en costura de textura se parte en sus dos copias',()=>{
  // Dos triángulos con los vértices repetidos en la costura. Solo el primero está en la zona que se afina
  const xyz=[[0,0,0],[1,0,0],[1,1,0],[1,0,0],[2,0,0],[1,1,0]],n=xyz.length
  const datos={POSITION:{a:xyz.flat(),d:3,extra:[]},JOINTS_0:{a:Array(4*n).fill(0),d:4,extra:[]},WEIGHTS_0:{a:Array.from({length:4*n},(_,i)=>+(i%4===0)),d:4,extra:[]}}
  const tri=refinar(datos,[0,1,2,3,4,5],[[0,0,0,.2,.2,.2,.3]]),clave=i=>punto(datos.POSITION.a,i).join(),veces=new Map()
  for(let t=0;t<tri.length;t+=3)for(let j=0;j<3;j++){const k=[clave(tri[t+j]),clave(tri[t+(j+1)%3])].sort().join('|');veces.set(k,(veces.get(k)??0)+1)}
  const costura=[...veces].filter(([k])=>k.split('|').every(p=>p.startsWith('1,')))
  assert.ok(costura.length>1);assert.ok(costura.every(([,v])=>v===2))
})
