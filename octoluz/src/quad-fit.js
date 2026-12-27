// SPDX-License-Identifier: MIT
// Secciones de malla y estimación de un cuadrúpedo plantígrado o digitígrado de pie.
import {Vector3,Matrix3,Matrix4,BufferAttribute,BufferGeometry} from 'three'
import {prepareInput} from './body-input.js'
import {abrirGLB} from './face-glb.js'
import {check,makeWriter} from './motion-glb.js'

const acotar=(x,a,b)=>Math.max(a,Math.min(x,b))
const suavizar=(a,b,x)=>{const u=acotar((x-a)/(b-a),0,1);return u*u*(3-2*u)}
const promedio=(a,b)=>(a+b)*.5
const distancia=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const mezclar=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
function extremos(lista){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(const p of lista)for(let k=0;k<3;k++){
    min[k]=Math.min(min[k],p[k])
    max[k]=Math.max(max[k],p[k])
  }
  return {min,max,centro:mezclar(min,max,.5)}
}
function cargar(bytes){
  const io=abrirGLB(bytes),{doc,leer}=io
  const p=doc.meshes?.[0]?.primitives?.[0],attr=p?.attributes
  const bin=Buffer.from(bytes.subarray(28+bytes.readUInt32LE(12)))
  // La vía general exige 1000 vértices. Para una única primitiva pequeña
  // indexada se conserva la topología, sin dividir triángulos artificialmente.
  function compacto(){
    check(doc.meshes.length===1&&doc.meshes[0].primitives.length===1&&doc.nodes?.length===1&&
      doc.nodes[0].mesh===0&&doc.scenes?.length===1&&doc.scenes[0].nodes?.[0]===0&&
      !['matrix','translation','scale','rotation','skin'].some(k=>k in doc.nodes[0])&&
      !doc.animations?.length&&!doc.skins?.length&&!p.targets&&(p.mode??4)===4,
      'Se necesita una primitiva estática sin transformación')
    const inicio=bytes.byteOffset+28+bytes.readUInt32LE(12)
    const atributo=(id,tipo,formatos)=>{
      const datos=leer(id,tipo,formatos),a=doc.accessors[id]
      check(datos.every(Number.isFinite),'Atributo no finito')
      return {a,count:a.count,start:datos.byteOffset-inicio,stride:datos.byteLength/a.count}
    }

    const pos=atributo(attr.POSITION,'VEC3'),nor=atributo(attr.NORMAL,'VEC3'),tri=atributo(p.indices,'SCALAR',[5121,5123,5125])
    const uv=attr.TEXCOORD_0!==undefined?atributo(attr.TEXCOORD_0,'VEC2'):null
    check(pos.count>=48&&nor.count===pos.count&&(!uv||uv.count===pos.count)&&tri.count%3===0&&tri.count<=6000000&&
      leer(p.indices,'SCALAR',[5121,5123,5125]).every(i=>i<pos.count),'Índices o normales no válidos')
    return {gltf:doc,raw:bin,pos,nor,tri,uv,matrix:new Matrix4(),planar:[],conversion:{compacto:true}}
  }
  const {gltf,raw,pos,nor,tri,uv,matrix,planar,conversion}=doc.accessors?.[attr?.POSITION]?.count<1000?compacto():prepareInput(doc,bin)
  const P=[],v=new Vector3()
  for(let i=0;i<pos.count;i++){
    const j=pos.start+i*pos.stride
    v.set(raw.readFloatLE(j),raw.readFloatLE(j+4),raw.readFloatLE(j+8)).applyMatrix4(matrix)
    check(Number.isFinite(v.lengthSq()),'Vértice no finito')
    P.push(v.toArray())
  }
  const {min,max,centro}=extremos(P),h=max[1]-min[1]
  const ancho=(max[0]-min[0])/h,fondo=(max[2]-min[2])/h
  check(h>0&&fondo>.55&&fondo<4.5&&ancho>.03&&ancho<1.6,'Proporciones de cuadrúpedo fuera de rango')
  centro[1]=min[1]
  for(const p of P)for(let k=0;k<3;k++)p[k]=(p[k]-centro[k])/h
  const indices=new Uint32Array(tri.count)
  for(let i=0;i<tri.count;i++)indices[i]=raw.readUIntLE(tri.start+i*tri.stride,tri.stride)
  return {P,indices,gltf,raw,pos,nor,uv,matrix,planar,conversion,centro,h}
}

// Los cortes se obtienen sobre aristas. La densidad de vértices de las
// pezuñas no debe tener más peso que la de una pata con pocas caras.
function corte(P,indices,y,denso=false){
  const puntos=[]
  for(let i=0;i<indices.length;i+=3){
    const n=puntos.length
    for(let k=0;k<3;k++){
      const p=P[indices[i+k]],q=P[indices[i+(k+1)%3]]
      if((p[1]<y)===(q[1]<y))continue
      puntos.push(mezclar(p,q,(y-p[1])/(q[1]-p[1])))
    }
    if(denso&&puntos.length===n+2){
      const a=puntos[n],b=puntos[n+1],m=Math.min(120,Math.ceil(distancia(a,b)/.008))
      for(let j=1;j<m;j++)puntos.push(mezclar(a,b,j/m))
      check(puntos.length<=2000000,'Sección de patas demasiado compleja')
    }
  }
  return puntos
}
function separar(lista,eje,minimo){
  const filas=lista.slice().sort((a,b)=>a[eje]-b[eje])
  const grupos=[]
  for(const p of filas){
    if(!grupos.length||p[eje]-grupos.at(-1).at(-1)[eje]>minimo)grupos.push([])
    grupos.at(-1).push(p)
  }
  return grupos
}
// SPDX-License-Identifier: MIT
// Alternativa cuando las patas de un mismo par ocupan planos Z distintos.
// Se exigen cuatro componentes de contacto coherentes en varias alturas.
function alternados(P,indices){
  const candidatos=[]
  for(const y of [.04,.074,.105,.148]){
    const puntos=corte(P,indices,y,true)
    const celdas=new Map(),unicos=new Map(),margen=.012
    for(const p of puntos){
      const x=Math.floor(p[0]/margen),z=Math.floor(p[2]/margen),k=x+','+z
      if(!celdas.has(k))celdas.set(k,[])
      celdas.get(k).push(p)
      unicos.set(k,[x,z])
    }
    const grupos=[]
    for(const k of celdas.keys()){
      if(!unicos.has(k))continue
      const cola=[k],g=[]
      for(let j=0;j<cola.length;j++){
        const id=cola[j],p=unicos.get(id)
        if(!p)continue
        unicos.delete(id)
        for(const v of celdas.get(id))g.push(v)
        for(let l=-1;l<=1;l++)for(let m=-1;m<=1;m++){
          const vecino=(p[0]+l)+','+(p[1]+m)
          if(unicos.has(vecino))cola.push(vecino)
        }
      }
      if(g.length<5)continue
      const e=extremos(g)
      if(e.max[0]-e.min[0]>.008&&e.max[2]-e.min[2]>.01)grupos.push(e)
    }
    if(grupos.length!==4)continue
    grupos.sort((a,b)=>a.centro[2]-b.centro[2])
    const orden=l=>l.slice().sort((a,b)=>b.centro[0]-a.centro[0])
    const [ti,td]=orden(grupos.slice(0,2)),[fi,fd]=orden(grupos.slice(2))
    const dz=grupos[2].centro[2]-grupos[1].centro[2]
    const ancho=(a,b)=>a.centro[0]-b.centro[0]
    const da=ancho(ti,td),db=ancho(fi,fd)
    if(dz<.16||Math.min(da,db)<.042||Math.max(da,db)>.61||
       Math.max(da,db)>2.35*Math.min(da,db)||Math.max(Math.abs(ancho(ti,fi)),Math.abs(ancho(td,fd)))>.13)continue
    candidatos.push({huellas:[ti,fi,td,fd],y,nota:dz*.19-y*.37-Math.abs(da-db)})
  }
  for(const a of candidatos){
    a.respaldo=candidatos.filter(b=>a.huellas.every(({centro:p},j)=>Math.hypot(p[0]-b.huellas[j].centro[0],p[2]-b.huellas[j].centro[2])<.095)).length
    a.nota+=a.respaldo*.23
  }
  const r=candidatos.sort((a,b)=>b.nota-a.nota)[0]
  check(r?.respaldo>=2,'Cuatro huellas sin continuidad vertical')
  return r
}

function pies(P,indices){
  const opciones=[]
  for(const y of [.04,.074,.105,.148]){
    const puntos=corte(P,indices,y,true)
    if(puntos.length<12)continue
    const {centro:[cx]}=extremos(puntos)
    const parejas=[]
    for(const nivel of separar(puntos,2,.034)){
      let lateral=separar(nivel,0,.009)
      if(lateral.length===1)lateral=[nivel.filter(p=>p[0]<cx),nivel.filter(p=>p[0]>=cx)]
      const grupos=lateral.filter(g=>g.length>=4).map(extremos).filter(({min,max})=>max[0]-min[0]>.009&&max[2]-min[2]>.01)
      if(grupos.length>16)continue
      for(let i=0;i<grupos.length;i++)for(let j=i+1;j<grupos.length;j++){
        const a=grupos[i],b=grupos[j]
        const d=b.centro[0]-a.centro[0]
        if(d<.047||d>.74||Math.abs(a.centro[2]-b.centro[2])>.19)continue
        parejas.push({a,b,d,c:mezclar(a.centro,b.centro,.5),ancho:Math.max(a.max[0]-a.min[0],b.max[0]-b.min[0])})
      }
    }
    if(parejas.length>24)continue
    for(const atras of parejas)for(const frente of parejas){
      const dz=frente.c[2]-atras.c[2]
      const dx=Math.abs(frente.c[0]-atras.c[0])
      if(dz<.205||dx>.18||dz<.72*Math.min(atras.d,frente.d))continue
      const huellas=[atras.b,frente.b,atras.a,frente.a]
      const nota=dz*.24-1.6*dx-.77*Math.abs(atras.d-frente.d)-y*.18
        -.51*Math.abs(atras.ancho-frente.ancho)-huellas.reduce((s,a)=>s+Math.max(0,a.max[2]-a.min[2]-.27),0)
      opciones.push({huellas,nota,y})
    }
  }
  if(!opciones.length)return alternados(P,indices)
  // La coincidencia entre alturas distintas evita interpretar una punta
  // de la cola que roce el suelo como un segundo par de patas.
  const compat=(a,b)=>a.huellas.every(({centro:[x,,z]},i)=>{
    const p=b.huellas[i].centro
    return Math.hypot(p[0]-x,p[2]-z)<.10
  })
  for(const a of opciones){
    const vecinos=opciones.filter(b=>compat(a,b))
    a.respaldo=new Set(vecinos.map(b=>b.y)).size
    a.nota+=a.respaldo*.21
  }
  const ganador=opciones.sort((a,b)=>b.nota-a.nota)[0]
  if(ganador.respaldo<2)return alternados(P,indices)
  return ganador
}
export function esCuadrupedo(bytes){
  try{
    const {P,indices}=cargar(bytes)
    pies(P,indices)
    return true
  }catch{return false}
}

function estimar(P,indices){
  const {huellas,respaldo,y}=pies(P,indices)
  const apoyos=huellas.map(a=>a.centro)
  const tras=mezclar(apoyos[0],apoyos[2],.5),del=mezclar(apoyos[1],apoyos[3],.5)
  const l=del[2]-tras[2],cx=promedio(tras[0],del[0]),cz=promedio(tras[2],del[2])
  const caja=extremos(P)
  const vientre=P.filter(p=>Math.abs(p[2]-cz)<l*.19&&p[1]>.11)
  const torax=vientre.length>=4?extremos(vientre):{min:[0,.31,0],max:[0,.67,0]}
  const bajo=acotar(torax.min[1],.13,.53),alto=acotar(torax.max[1],bajo+.15,.87)
  const altura=bajo+.6*(alto-bajo)
  const inicio=tras[2]+l*.056,fin=del[2]-l*.022
  const pelvis=[cx,altura,inicio],pecho=[cx,altura,fin]
  const punta=caja.max[2],largo=punta-fin
  const rasgos=P.filter(p=>p[2]>fin+.64*largo&&p[1]>bajo)
  const nariz=rasgos.length?extremos(rasgos):{centro:[cx,.73,punta],min:[cx,altura,punta]}
  const baseZ=fin+acotar(.38*largo,.04,.235)
  const frontal=P.filter(p=>p[2]>fin+.18*largo&&p[1]>altura-.13)
  const perfil=frontal.length?extremos(frontal):nariz
  const nuca=[cx,acotar(.58*nariz.centro[1]+.42*(perfil.max?.[1]??1),altura+.025,.88),baseZ]
  const baseY=acotar(Math.min(nariz.min[1]-.018,nuca[1]-.13),bajo-.06,.75)
  const media=acotar(((perfil.max?.[0]??.22)-(perfil.min?.[0]??-.22))*.57,.13,.43)
  const cabeza={min:[cx-media,baseY,Math.min(baseZ-.055,fin+.17*largo)],max:[cx+media,perfil.max?.[1]??1,punta],
    centro:[cx,acotar(promedio(nariz.centro[1],nuca[1]),baseY+.02,.94),promedio(baseZ,punta)]}

  const joints=[]

  function hueso(name,parent,position){
    const i=joints.push({name,parent,position})-1

    return i
  }
  hueso('Hips',null,pelvis)
  hueso('Spine','Hips',mezclar(pelvis,pecho,.49))
  hueso('Chest','Spine',pecho)
  hueso('Neck','Chest',mezclar(pecho,nuca,.37))
  hueso('Head','Neck',nuca)
  const patas=huellas.map(({centro:p,min,max},i)=>{
    const delante=i%2===1,signo=delante?-1:1
    const label=(i<2?'Left':'Right')+(delante?'Front':'Hind')
    const ancla=delante?pecho:pelvis
    const largoZ=max[2]-min[2],ancho=max[0]-min[0]
    const cerca=P.filter(q=>Math.abs(q[0]-p[0])<Math.max(.055,.65*ancho)&&Math.abs(q[2]-p[2])<Math.max(.105,.74*largoZ)&&q[1]<=y+.01)
    const suelo=cerca.length?extremos(cerca).min[1]:0
    const pie=[p[0],acotar(altura*.114,.033,.08),p[2]-.075*largoZ]
    const superior=[cx+(p[0]-cx)*.87,altura,ancla[2]+(p[2]-ancla[2])*.27]
    const calcular=(t,desvio)=>{
      const pos=mezclar(superior,pie,t)
      const filas=corte(P,indices,pos[1]).filter(q=>Math.abs(q[2]-p[2])<Math.min(.125,l*.32)
        &&Math.abs(q[0]-p[0])<Math.max(.055,ancho*.77)&&(q[0]-cx)*(p[0]-cx)>0)
      const local=filas.length?extremos(filas).centro:pos
      return [promedio(pos[0],local[0]),pos[1],pos[2]+.43*(local[2]-pos[2])+desvio*(altura-pie[1])]
    }
    const rodilla=calcular(.44,signo*(delante ? .115 : .151))
    const corvejon=calcular(.762,delante ? .012 : -.075)
    const huesos=[],puntos=[superior,rodilla,corvejon,pie]
    let padre=delante?'Chest':'Hips'
    for(const [k,sufijo] of ['Upper','Lower','Cannon','Foot'].entries()){
      const nombre=label+sufijo
      huesos.push(hueso(nombre,padre,puntos[k]))
      padre=nombre
    }
    return {label,huesos,puntos,suelo,ancho,largoZ,signo}
  })
  // Recorrer la prolongación caudal por distancia a la grupa. La regla
  // exige longitud y continuidad para no crear una cola sobre la pelvis.
  const raizCola=[cx,alto-.064,tras[2]-.11]
  const extension=tras[2]-caja.min[2]
  const caudal=P.filter(p=>p[2]<tras[2]-.096&&(
    p[2]<tras[2]-.178||Math.abs(p[0]-cx)<.055||p[1]>altura+.025))
  const cola=[]
  // Un remate ancho y redondeado de la grupa no basta para justificar
  // un apéndice. Se exige esbeltez lateral o una caída vertical clara.
  const puntaPosterior=P.filter(p=>p[2]<tras[2]-.63*extension)
  const extremo=extremos(puntaPosterior)
  const grosor=extremo.max[0]-extremo.min[0],caida=extremo.max[1]-extremo.min[1]
  // Para una cola poblada y descendente el alto del extremo no mide
  // su grosor. Exigir un corredor continuo separado de ambos tobillos.
  const corredor=Array.from({length:10},(_,i)=>caudal.filter(p=>
    Math.abs(tras[2]-p[2]-extension*(.24+.08*i))<.055*extension))
  const larga=extension>.34&&grosor<.81*extension&&corredor.every(n=>n.length>=2)
    &&extremo.centro[1]<alto-.11
  if(extension>.185&&caudal.length>10&&puntaPosterior.length>=4&&
    (larga||extension>1.46*Math.max(grosor,caida)||caida>2.65*grosor)){
    const r=caudal.map(p=>({p,d:distancia(p,raizCola)})).sort((a,b)=>a.d-b.d)
    const alcance=r[Math.floor(.992*(r.length-1))].d
    if(alcance>.126){
      let padre='Hips'
      for(let i=0;i<5;i++){
        const nivel=r.filter(({d})=>Math.abs(d-alcance*i/4)<.143*alcance).map(x=>x.p)
        const centro=i===0?raizCola:nivel.length?extremos(nivel).centro:null
        if(!centro||i&&distancia(centro,cola.at(-1).centro)>.55*alcance)break
        const nombre='Tail'+(i+1)
        cola.push({id:hueso(nombre,padre,centro),centro})
        padre=nombre
      }
    }
  }
  if(cola.length===1){
    // Apéndice corto y aislado. Recuperar la base a partir de la propia
    // prolongación, sin extender la cadena hasta los huesos de la grupa.
    const sector=caudal.filter(p=>p[2]<tras[2]-.56*extension)
    if(sector.length>=6){
      const base=extremos(sector).centro
      base[2]=tras[2]-.51*extension
      const distancia=extremos(sector).min[2]+extension*.14
      const punta=extremos(sector.filter(p=>p[2]<=distancia)).centro
      joints[cola[0].id].position=base
      cola[0].centro=base
      cola.push({id:hueso('Tail2','Tail1',punta),centro:punta})
    }else{
      cola.pop();joints.pop()
    }
  }
  return {joints,cabeza,patas,cola,medidas:{cx,cz,bajo,alto,altura,inicio,fin,l,tras:tras[2],respaldo,nivel:y},caja}
}

// Difusión por aristas en axilas, rodilla y corvejón. No cruza el espacio
// entre patas próximas ni cambia el cráneo o los puntos de contacto.
// Índices con posición idéntica (costuras UV) comparten el mismo resultado.
export function unificarPliegues(P,vecinos,ids,pesos){
  const vistos=new Set()
  for(const [a,lista] of vecinos){
    if(vistos.has(a)||!lista.some(b=>distancia(P[a],P[b])<.0016))continue
    const grupo=[a],w=new Map()
    vistos.add(a)
    for(const i of grupo){
      for(const b of vecinos.get(i)??[]){
        if(vistos.has(b)||distancia(P[i],P[b])>=.0016||distancia(P[a],P[b])>.0035)continue
        vistos.add(b);grupo.push(b)
      }
      for(let k=i*4;k<i*4+4;k++)if(pesos[k])w.set(ids[k],(w.get(ids[k])??0)+pesos[k])
    }
    if(grupo.length<2)continue
    const pares=[...w].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const total=pares.reduce((s,p)=>s+p[1],0)
    for(const i of grupo)for(let k=0;k<4;k++){
      const [id,v]=pares[k]??[0,0]
      ids[4*i+k]=id;pesos[4*i+k]=v/total
    }
  }
}

function difundir(P,T,ids,pesos,m,suspendidos=0){
  const indices=new Map(),alias=new Uint32Array(P.length),vecinos=new Map()
  for(let i=0;i<P.length;i++){
    const [x,y,z]=P[i]
    if(y<.115||y>m.altura+.04||z<m.tras-.24||z>m.fin+.245)continue
    const k=x+','+y+','+z
    if(!indices.has(k))indices.set(k,i)
    alias[i]=indices.get(k)+1
  }
  for(let i=0;i<T.length;i+=3)for(let k=0;k<3;k++){
    const a=alias[T[i+k]]-1,b=alias[T[i+(k+1)%3]]-1
    if(a<0||b<0||a===b||distancia(P[a],P[b])>.077)continue
    if(!vecinos.has(a))vecinos.set(a,[])
    if(!vecinos.has(b))vecinos.set(b,[])
    vecinos.get(a).push(b);vecinos.get(b).push(a)
  }
  let cambios=0
  // Regularizar con más iteraciones únicamente en la unión de muslo y
  // vientre. Los lados cercanos en el aire no comparten información.
  const pliegue=([x,y,z])=>Math.abs(x-m.cx)<.11 && y>m.bajo-.13 && y<m.altura+.02 && z<m.tras+.15
  // Con un apéndice suspendido, regularizar la transición del vientre
  // hacia los miembros por el grafo soldado sin propagar pesos a las suelas.
  const transicion=([,y])=>suspendidos>0&&y<m.bajo+.14&&y<m.altura*.58
  for(let r=0;r<(suspendidos?22:6);r++){
    const j0=ids.slice(),w0=pesos.slice()
    for(const [a,lista] of vecinos){
      const baja=transicion(P[a])
      if(r>=2&&!baja&&(r>=6||!pliegue(P[a])))continue
      if(lista.every(b=>j0[4*b]===j0[4*a]&&w0[4*b]===1)&&w0[4*a]===1)continue
      const w=new Map()
      function sumar(i,t){
        for(let k=i*4;k<i*4+4;k++)if(w0[k])w.set(j0[k],(w.get(j0[k])??0)+w0[k]*t)
      }
      if(baja||pliegue(P[a])){
        const conductancia=lista.map(b=>1/Math.max(.003,distancia(P[a],P[b])))
        const total=conductancia.reduce((s,f)=>s+f,0)
        sumar(a,.43)
        lista.forEach((b,k)=>sumar(b,.57*conductancia[k]/total))
      }else{
        sumar(a,.64)
        for(const b of lista)sumar(b,.36/lista.length)
      }
      const pares=[...w].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const total=pares.reduce((s,p)=>s+p[1],0)
      for(let j=0;j<4;j++){
        const [id,v]=pares[j]??[0,0]
        ids[4*a+j]=id;pesos[4*a+j]=v/total
      }
      if(!r)cambios++
    }
  }
  // Una costura con aristas diminutas puede estirarse aunque el movimiento
  // de ambos extremos difiera apenas un milímetro. Compartir la mezcla solo
  // en grupos conexos por la superficie, sin unir lados opuestos de la piel.
  unificarPliegues(P,vecinos,ids,pesos)
  for(let i=0;i<P.length;i++)if(alias[i]&&alias[i]!==i+1){
    const j=4*(alias[i]-1)
    ids.copyWithin(4*i,j,j+4);pesos.copyWithin(4*i,j,j+4)
  }
  return cambios
}
// En las zonas bajas separamos componentes de superficie por aristas
// soldadas, evitando que la cola obtenga influencia de un talón cercano.
// Exigir una extensión distal independiente de las huellas en la misma isla.
export function apendice(P,T,m,patas,cola){
  const franja=new Float32Array(P.length)
  if(cola.length<3)return franja
  const zona=new Map(),padres=new Int32Array(P.length).fill(-1)
  const raiz=i=>{while(padres[i]!==i)i=padres[i]=padres[padres[i]];return i}
  const unir=(a,b)=>{if(padres[a]>=0&&padres[b]>=0)padres[raiz(a)]=raiz(b)}
  for(const [i,p] of P.entries()){
    if(p[2]>m.tras+.15||p[1]>.61*m.altura)continue
    padres[i]=i
    const k=p.join(',')
    if(zona.has(k))unir(i,zona.get(k))
    else zona.set(k,i)
  }
  for(let k=0;k<T.length;k+=3)for(let l=0;l<3;l++)unir(T[k+l],T[k+(l+1)%3])
  const islas=new Map()
  for(let i=0;i<P.length;i++)if(padres[i]>=0){
    const a=raiz(i)
    if(!islas.has(a))islas.set(a,[])
    islas.get(a).push(i)
  }
  const apoyo=patas.map(p=>p.puntos.at(-1))
  for(const ids of islas.values()){
    if(ids.length<6)continue
    // Una isla que alcanza el suelo junto a un único apoyo pertenece a la pata.
    // Una crin que pase cerca sin tocar el suelo no recibe esta etiqueta.
    const huellas=apoyo.map((q,id)=>({q,id})).filter(({q})=>
      ids.some(i=>P[i][1]<q[1]*.70&&Math.hypot(P[i][0]-q[0],P[i][2]-q[2])<.054))
    if(huellas.length===1){
      for(const i of ids)franja[i]=-1-huellas[0].id
      continue
    }
    if(!ids.some(i=>P[i][2]<m.tras-.21))continue
    if(ids.some(i=>apoyo.some(q=>distancia(q,P[i])<.084)))continue
    for(const i of ids)franja[i]=1-suavizar(.38*m.altura,.61*m.altura,P[i][1])
  }
  return franja
}
// El corte bajo el pecho puede contener más de cuatro ramas. Una punta
// colgante entre ambas manos no debe alternar de carpo al cruzar el eje.
// Se estudia la conectividad de la superficie hasta el vientre, uniendo
// únicamente las costuras de posición coincidente.
export function colgantes(P,T,m,patas){
  const candidatos=new Uint8Array(P.length),zona=new Map()
  const padres=new Int32Array(P.length).fill(-1)
  const raiz=i=>{while(padres[i]!==i)i=padres[i]=padres[padres[i]];return i}
  const unir=(a,b)=>{if(padres[a]>=0&&padres[b]>=0)padres[raiz(a)]=raiz(b)}
  const frente=[patas[1],patas[3]].map(p=>p.puntos.at(-1))
  const zFrente=Math.min(...frente.map(p=>p[2]))
  const centro=(frente[0][0]+frente[1][0])*.5
  const entre=Math.abs(frente[0][0]-frente[1][0])*.5
  const alturaSuela=Math.min(...frente.map(p=>p[1]))*.58
  for(const [i,p] of P.entries()){
    if(p[1]>m.bajo||p[2]<m.cz)continue
    padres[i]=i
    const k=p.join(',')
    if(zona.has(k))unir(i,zona.get(k))
    else zona.set(k,i)
  }
  for(let k=0;k<T.length;k+=3)for(let l=0;l<3;l++)unir(T[k+l],T[k+(l+1)%3])
  const islas=new Map()
  for(let i=0;i<P.length;i++)if(padres[i]>=0){
    const a=raiz(i)
    if(!islas.has(a))islas.set(a,[])
    islas.get(a).push(i)
  }
  for(const rama of islas.values()){
    if(rama.length<4||rama.some(i=>P[i][1]<=alturaSuela))continue
    if(!rama.some(i=>P[i][2]>zFrente&&Math.abs(P[i][0]-centro)<entre*.5))continue
    for(const i of rama)candidatos[i]=1
  }
  return candidatos
}
function pintar(P,T,{medidas:m,patas,cola,joints,cabeza},rescate){
  const independiente=apendice(P,T,m,patas,cola)
  const suspendido=rescate?colgantes(P,T,m,patas):null
  const ids=new Uint8Array(P.length*4),pesos=new Float32Array(ids.length)
  const hist=Object.fromEntries(joints.map(j=>[j.name,0]))
  const {bajo,altura,cx,cz,l,inicio,fin,tras}=m
  const nuca=joints[4].position
  let sumaMax=0
  for(const [i,p] of P.entries()){
    const [x,y,z]=p
    const w=[]
    function par(a,b,u,s){
      if(u<1&&s>0)w.push([a,s*(1-u)])
      if(u>0&&s>0)w.push([b,s*u])
    }
    // A partir del pecho la nuca interpola al cráneo, que permanece rígido
    // en la zona de ojos y hocico para no dispersar los canales faciales.
    const avance=(z-inicio)/(fin-inicio)
    const cabezaF=suavizar(nuca[2]-.092,nuca[2]+.047,z)*suavizar(cabeza.min[1]-.1,cabeza.min[1]+.018,y)
    const cuello=suavizar(-.05,.125,z-fin+.62*(y-altura))*suavizar(bajo,altura,y)
    const cuerpo=1-cabezaF
    if(avance<.5)par(0,1,suavizar(.08,.47,avance),cuerpo*(1-cuello))
    else par(1,2,suavizar(.5,.94,avance),cuerpo*(1-cuello))
    if(cuello>0)w.push([3,cuello*cuerpo])
    if(cabezaF>0)w.push([4,cabezaF])
    const anclaje=independiente[i]<0?1-suavizar(.44*altura,.61*altura,y):0
    const pata=patas[anclaje>=.999?-1-independiente[i]:(x>=cx?0:2)+(z>cz?1:0)]
    const {puntos:v,huesos:q}=pata
    const cerca=Math.abs(z-v[0][2])
    const d=Math.min(l*.32,.175)
    const ancho=1-suavizar(d*.72,d*1.38,cerca)
    const inferior=1-suavizar(bajo-.025,altura+.05,y)
    const lateral=suavizar(.002,Math.max(.015,Math.abs(v[0][0]-cx)*.83),Math.abs(x-cx))
    const fuera=tras-z-Math.max(.09,...v.map(p=>tras-p[2]))
    const pierna=suspendido?.[i]?0:anclaje+(1-anclaje)*(1-suavizar(.035,.12,fuera))*inferior*(1-suavizar(bajo-.095,bajo-.01,y)*(1-ancho*lateral))
    let cauda=0
    if(cola.length>=2&&(z<tras-.025||independiente[i]>0)){
      let mejor=Infinity,punto=0,t=0
      for(let k=0;k<cola.length-1;k++){
        const a=cola[k].centro,b=cola[k+1].centro
        let up=0,down=0
        for(let j=0;j<3;j++){up+=(p[j]-a[j])*(b[j]-a[j]);down+=(b[j]-a[j])**2}
        const u=acotar(up/Math.max(1e-8,down),0,1)
        const r=distancia(p,mezclar(a,b,u))
        if(r<mejor){mejor=r;punto=k;t=u}
      }
      cauda=suavizar(.074,.155,tras-z)*(1-suavizar(.066,.14,mejor))
      if(tras-z>.20)cauda=Math.max(cauda,suavizar(.20,.24,tras-z))
      if(cola.length===2)cauda*=suavizar(.012,.065,cola[0].centro[2]-z)
      // En una unión sin corte, penalizar los saltos de una pata a otra
      // cuando ambos pies quedan lejos de la línea media de la cola.
      const atras=suavizar(.025,.099,tras-z)
      const eje=1-suavizar(.28,.85,Math.abs(x-cx)/Math.max(.025,Math.abs(v[3][0]-cx)))
      const cercaCaudal=1-suavizar(.11,.18,mejor)
      cauda=(1-anclaje)*Math.max(cauda,independiente[i],atras*eje*cercaCaudal)
      for(const a of w)a[1]*=1-cauda
      par(cola[punto].id,cola[punto+1].id,t,cauda)
    }
    const libre=1-cauda
    for(const a of w)if(a[0]<5)a[1]*=1-pierna
    const pie=1-suavizar(v[3][1]*.83,v[3][1]+.037,y)
    const baja=1-suavizar(v[2][1]-.038,v[2][1]+.038,y)
    const media=1-suavizar(v[1][1]-.064,v[1][1]+.064,y)
    par(q[0],q[1],media,pierna*libre*(1-baja)*(1-pie))
    par(q[2],q[3],pie,pierna*libre*(baja*(1-pie)+pie))
    w.sort((a,b)=>b[1]-a[1])
    const z4=w.slice(0,4),total=z4.reduce((s,[,f])=>s+f,0)
    check(total>.0001,'Vértice sin asociación')
    let suma=0
    for(const [j,[id,f]] of z4.entries())if(f>0){
      ids[4*i+j]=id;pesos[4*i+j]=f/total;suma+=pesos[4*i+j]
    }

    sumaMax=Math.max(sumaMax,Math.abs(suma-1))
  }
  const suspendidos=suspendido?.reduce((a,b)=>a+b,0)
  const difundidos=difundir(P,T,ids,pesos,m,suspendidos)
  for(let k=0;k<ids.length;k+=4){
    hist[joints[ids[k]].name]++
    sumaMax=Math.max(sumaMax,Math.abs(1-pesos[k]-pesos[k+1]-pesos[k+2]-pesos[k+3]))
  }
  return {ids,pesos,hist,sumaMax,difundidos,suspendidos}
}

export function rigCuadrupedo(entrada,{height=1.15,up='+Y',front='+Z',rescate=false}={}){
  check(Number.isFinite(height)&&height>=.1&&height<=100,'Altura no válida')
  check(['auto','+Y'].includes(up)&&['auto','+Z'].includes(front),'Los cuadrúpedos entran de pie en +Y y miran hacia +Z')
  const m=cargar(entrada),{P,gltf,raw,conversion,pos,nor,uv,planar,centro,h}=m
  const ajuste=estimar(P,m.indices)
  const {ids,pesos,hist,sumaMax,difundidos,suspendidos}=pintar(P,m.indices,ajuste,rescate)
  const mat=new Matrix3().getNormalMatrix(m.matrix),n=new Vector3(),{min,max}=ajuste.caja
  const escalar=p=>p.map(x=>x*height)
  for(let i=0;i<P.length;i++){
    const a=pos.start+i*pos.stride,b=nor.start+i*nor.stride
    n.set(raw.readFloatLE(b),raw.readFloatLE(b+4),raw.readFloatLE(b+8)).applyNormalMatrix(mat)
    check(n.lengthSq()>.9,'Normal degenerada')
    for(let j=0;j<3;j++){
      raw.writeFloatLE(P[i][j]*height,a+j*4)
      raw.writeFloatLE(n.getComponent(j),b+j*4)
    }
  }
  for(const [a,b] of planar)for(let i=a;i<b;i++){
    raw.writeFloatLE((P[i][0]-min[0])/(max[0]-min[0]),uv.start+i*uv.stride)
    raw.writeFloatLE(1-P[i][1],uv.start+i*uv.stride+4)
  }
  pos.a.min=escalar(min).map(Math.fround);pos.a.max=escalar(max).map(Math.fround)
  delete nor.a.min;delete nor.a.max
  const doc=gltf
  for(const k of ['rotation','translation','scale','matrix'])delete doc.nodes[0][k]
  const joints=ajuste.joints.map(j=>({...j,position:escalar(j.position)}))
  const porNombre=new Map(),huesos=[],inversas=new Float32Array(16*joints.length)
  for(const [i,{name,parent,position}] of joints.entries()){
    const padre=porNombre.get(parent),translation=position.map((x,k)=>x-(padre?.position[k]??0))
    const id=doc.nodes.push({name,translation})-1
    if(padre)(doc.nodes[padre.id].children??=[]).push(id)
    else doc.scenes[0].nodes.push(id)
    porNombre.set(name,{id,position})
    huesos.push(id)
    new Matrix4().makeTranslation(...position.map(v=>-v)).toArray(inversas,16*i)
  }
  const patas=ajuste.patas.map(({label,huesos,signo,suelo,ancho,largoZ})=>({label,huesos,signo,suelo:suelo*height,ancho:ancho*height,largoZ:largoZ*height}))
  const cabeza=Object.fromEntries(Object.entries(ajuste.cabeza).map(([k,p])=>[k,escalar(p)]))
  const io=abrirGLB(makeWriter({doc,bin:raw}).finish())
  const attrs=io.doc.meshes[0].primitives[0].attributes
  // Con mapas de normales, generar la base tangente en el espacio ya
  // normalizado. En costuras UV degeneradas se conserva la ortogonalidad.
  if(attrs.TEXCOORD_0!==undefined&&attrs.TANGENT===undefined&&io.doc.materials?.some(m=>m.normalTexture)){
    const geo=new BufferGeometry()
    geo.setIndex(new BufferAttribute(m.indices,1))
    geo.setAttribute('position',new BufferAttribute(io.leer(attrs.POSITION,'VEC3'),3))
    geo.setAttribute('normal',new BufferAttribute(io.leer(attrs.NORMAL,'VEC3'),3))
    geo.setAttribute('uv',new BufferAttribute(io.leer(attrs.TEXCOORD_0,'VEC2'),2))
    geo.computeTangents()
    const ta=geo.getAttribute('tangent'),t=new Vector3()
    for(let i=0;i<ta.count;i++){
      t.fromBufferAttribute(ta,i)
      if(!(t.lengthSq()>.9)){
        n.fromBufferAttribute(geo.getAttribute('normal'),i)
        const eje=Math.abs(n.x)<.85?new Vector3(1,0,0):new Vector3(0,0,1)
        t.crossVectors(n,eje).normalize()
        ta.setXYZW(i,t.x,t.y,t.z,1)
      }
    }
    attrs.TANGENT=io.atributo(ta.array,'VEC4',{target:34962})
    geo.dispose()
  }
  attrs.JOINTS_0=io.atributo(ids,'VEC4',{target:34962})
  attrs.WEIGHTS_0=io.atributo(pesos,'VEC4',{target:34962})
  io.doc.skins=[{name:'OctoLuz Q',skeleton:huesos[0],joints:huesos,inverseBindMatrices:io.atributo(inversas,'MAT4'),
    extras:{octoluzQ:{patas,height,cola:ajuste.cola.map(q=>q.id)}}}]
  io.doc.nodes[0].skin=0
  const bytes=io.cerrar()
  const transform={origin:centro,scale:height/h,turnY:0,up:'+Y',front:'+Z',sourceUp:'+Y',sourceFront:'+Z'}
  return {bytes,report:{height,transform,joints,bones:joints.length,vertices:P.length,triangles:m.indices.length/3,pose:'Q',
    cabeza,patas,medidasRelativas:ajuste.medidas,cola:ajuste.cola.length,weights:{hist,sumaMax,difundidos,...(rescate?{suspendidos}:{})},input:conversion,bytes:bytes.length,
    method:'Perfiles horizontales, cuatro apoyos, columna longitudinal y apéndice caudal'}}
}

