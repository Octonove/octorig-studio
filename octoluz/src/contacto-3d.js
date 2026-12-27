// SPDX-License-Identifier: MIT
// Cruces transversales de superficies trianguladas, en mm. Perfil orco de OctoRig.
// Un borde apoyado, un vértice común o una cara coplanaria no indican penetración.
// No se intenta certificar contacto continuo ni el volumen de sólidos cerrados.
import {abrirGLB,verificar} from './face-glb.js'
import {createHash} from 'node:crypto'
export {limites,arbol,actualizar,choque,sparse}

const epsilon=.0001
const maxF=3000
const grupos=['labioSuperior','labioInferior','defensaI','defensaD','lengua',...Array.from({length:6},(_,i)=>'corona'+(i+1))]
const labio=i=>i<2,defensa=i=>i===2||i===3,corona=i=>i>4
const tipo=(i,j)=>labio(i)?(labio(j)?'labios':defensa(j)?'labioDefensa':corona(j)?'labioDiente':'labioLengua'):
 defensa(i)?(defensa(j)?'defensas':corona(j)?'defensaDiente':'defensaLengua'):corona(i)?'entreDientes':'lenguaDiente'

// Intersección de las dos secciones por los planos opuestos. La longitud de la
// intersección no es una profundidad de penetración. Los dos planos tienen que
// atravesar el interior del triángulo contrario, con tolerancia en mm.
function plano(t){
 const {a,b,c}=t,p=b.x-a.x,q=b.y-a.y,r=b.z-a.z,u=c.x-a.x,v=c.y-a.y,w=c.z-a.z
 let x=q*w-r*v,y=r*u-p*w,z=p*v-q*u
 const l=Math.sqrt(x*x+y*y+z*z)
 t.nx=x/l;t.ny=y/l;t.nz=z/l
 return l>1e-10
}
function seccion(t,f){
 const {a,b,c}=t,{nx:x,ny:y,nz:z,a:o}=f
 const d=(a.x-o.x)*x+(a.y-o.y)*y+(a.z-o.z)*z
 const e=(b.x-o.x)*x+(b.y-o.y)*y+(b.z-o.z)*z
 const h=(c.x-o.x)*x+(c.y-o.y)*y+(c.z-o.z)*z
 if(Math.min(d,e,h)>=-epsilon||Math.max(d,e,h)<=epsilon)return false
 t.d=d;t.e=e;t.h=h
 return true
}
function intervalo(t,x,y,z){
 const {a,b,c,d,e,h}=t,p=a.x*x+a.y*y+a.z*z,q=b.x*x+b.y*y+b.z*z,r=c.x*x+c.y*y+c.z*z
 const ab=p+(q-p)*d/(d-e),bc=q+(r-q)*e/(e-h),ca=r+(p-r)*h/(h-d)
 const i=(d<0)!==(e<0)?ab:ca,j=(e<0)!==(h<0)?bc:ca
 t.menor=Math.min(i,j);t.mayor=Math.max(i,j)
}
function cruce(a,b){
 if(!plano(a)||!seccion(b,a)||!plano(b)||!seccion(a,b))return 0
 const x=a.ny*b.nz-b.ny*a.nz,y=a.nz*b.nx-b.nz*a.nx,z=a.nx*b.ny-b.nx*a.ny
 const l=Math.sqrt(x*x+y*y+z*z)
 if(l<1e-10)return 0
 intervalo(a,x,y,z);intervalo(b,x,y,z)
 const longitud=(Math.min(a.mayor,b.mayor)-Math.max(a.menor,b.menor))/l
 return longitud>epsilon?longitud:0
}
export function segmentoCruce3D(a,b){
 function triangulo(t){
  verificar(Array.isArray(t)&&t.length===3&&t.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)),'Se requieren tres puntos 3D por triángulo')
  const [a,b,c]=t.map(([x,y,z])=>({x,y,z}))
  return {a,b,c}
 }
 return cruce(triangulo(a),triangulo(b))
}

function limites(t){
 const {a,b,c}=t
 t.x0=Math.min(a.x,b.x,c.x);t.x1=Math.max(a.x,b.x,c.x)
 t.y0=Math.min(a.y,b.y,c.y);t.y1=Math.max(a.y,b.y,c.y)
 t.z0=Math.min(a.z,b.z,c.z);t.z1=Math.max(a.z,b.z,c.z)
}
function arbol(lista,orden){
 if(lista.length===1)return lista[0]
 const extension=k=>{
  const valores=lista.map(t=>t.a[k]+t.b[k]+t.c[k])
  return Math.max(...valores)-Math.min(...valores)
 }
 const eje=['x','y','z'].sort((a,b)=>extension(b)-extension(a))[0]
 const centro=t=>t.a[eje]+t.b[eje]+t.c[eje]
 lista.sort((a,b)=>centro(a)-centro(b))
 const n=lista.length>>1
 const t={iz:arbol(lista.slice(0,n),orden),de:arbol(lista.slice(n),orden),n:lista.length}
 orden.push(t)
 return t
}
function actualizar(t){
 const {iz:a,de:b}=t
 t.x0=Math.min(a.x0,b.x0);t.x1=Math.max(a.x1,b.x1)
 t.y0=Math.min(a.y0,b.y0);t.y1=Math.max(a.y1,b.y1)
 t.z0=Math.min(a.z0,b.z0);t.z1=Math.max(a.z1,b.z1)
}
function choque(a,b,hallazgo){
 if(a.x0>b.x1||b.x0>a.x1||a.y0>b.y1||b.y0>a.y1||a.z0>b.z1||b.z0>a.z1)return
 if(a.iz&&(!b.iz||a.n>=b.n)){
  choque(a.iz,b,hallazgo);choque(a.de,b,hallazgo)
 }else if(b.iz){
  choque(a,b.iz,hallazgo);choque(a,b.de,hallazgo)
 }else{
  const longitud=cruce(a,b)
  if(longitud)hallazgo(a,b,longitud)
 }
}

function sparse(bytes,doc,id,total){
 const a=doc.accessors[id],r=a?.sparse
 verificar(a?.type==='VEC3'&&a.componentType===5126&&a.count===total&&a.bufferView===undefined,'Se necesita un morph disperso del perfil')
 if(!r)return
 function datos(x,T,n){
  const v=doc.bufferViews[x.bufferView],offset=x.byteOffset??0,inicio=v?.byteOffset??0
  verificar(v?.buffer===0&&!v.byteStride&&!v.extensions&&[inicio,offset,n,v.byteLength].every(z=>Number.isSafeInteger(z)&&z>=0)&&
    offset+n*4<=v.byteLength&&inicio+v.byteLength<=doc.buffers[0].byteLength,'Vista de morph inválida')
  return new T(bytes.buffer,bytes.byteOffset+28+bytes.readUInt32LE(12)+inicio+offset,n)
 }
 verificar(r.indices?.componentType===5125&&r.count>0&&r.count<=total,'Índices de morph inválidos')
 return [datos(r.indices,Uint32Array,r.count),datos(r.values,Float32Array,r.count*3)]
}

function preparar(bytes,clip){
 const io=abrirGLB(bytes),{doc,leer}=io
 const nodos=doc.nodes.filter(o=>o.mesh===0)
 const m=doc.meshes?.[0],f=m?.extras?.octorig
 verificar(f?.perfil==='orco'&&f.primero===298916&&f.labios===86&&f.segmentos===33&&
  f.interior===6159&&f.altura===2.1&&f.boca?.length===3&&f.boca.every(Number.isFinite)&&m.primitives.length===2&&nodos.length===1,'Solo se admite el perfil de orco con incisión y seis coronas')
 const skin=doc.skins?.[nodos[0].skin]
 const cabeza=skin?.joints.findIndex(id=>doc.nodes[id]?.name==='Head')
 const clips=doc.animations?.filter(a=>a.name===clip)
 verificar(cabeza>=0&&clips?.length===1,'Falta la cabeza o el clip único')
 const a=clips[0],canales=a.channels.filter(c=>c.target.path==='weights'&&doc.nodes[c.target.node]===nodos[0])
 const s=a.samplers[canales[0]?.sampler]
 verificar(canales.length===1&&(s.interpolation??'LINEAR')==='LINEAR','Se exige una sola pista facial lineal')
 const N=m.extras.targetNames.length,t=leer(s.input,'SCALAR'),v=leer(s.output,'SCALAR')
 verificar(N>=17&&N<=128&&t.length>=2&&t.length<=maxF&&v.length===N*t.length&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=8)&&
  t.every((x,i)=>Number.isFinite(x)&&x>=0&&(!i||x>t[i-1])),'Pista o duración incompatible')
 // Ninguna transformación no rígida en la cadena de la cabeza. Todas las
 // posiciones de la región han de pesar uno en Head y cero en los demás huesos.
 const inv=leer(skin.inverseBindMatrices,'MAT4').subarray(cabeza*16,cabeza*16+16)
 verificar(inv.length===16&&inv.every((v,i)=>Number.isFinite(v)&&(i>=12&&i<=14||v===Number(i%5===0))),
  'La cabeza requiere la matriz de enlace traslacional del orco')
 const padres=new Set([skin.joints[cabeza]])
 for(const i of padres)for(const [k,o] of doc.nodes.entries())if(o.children?.includes(i))padres.add(k)
 for(const i of padres){
  const o=doc.nodes[i]
  verificar(!o.matrix&&(!o.scale||o.scale.every(x=>x===1)),'Escala de cabeza incompatible')
 }
 verificar(!a.channels.some(c=>padres.has(c.target.node)&&c.target.path==='scale'),'Escala de cabeza animada incompatible')
 const vertices=[],listas=grupos.map(()=>[]),orden=[],pared=14*f.segmentos,tamano=19*11
 const base=pared+tamano*6
 let original
 for(const [k,p] of m.primitives.entries()){
  const attr=p.attributes,pos=leer(attr.POSITION,'VEC3'),total=pos.length/3,idx=leer(p.indices,'SCALAR',[5125,5123])
  const w=leer(attr.WEIGHTS_0,'VEC4'),j=leer(attr.JOINTS_0,'VEC4',[5121,5123])
  verificar((p.mode??4)===4&&p.targets.length===N&&idx.length%3===0&&idx.length<=1600000&&
   total===(k?f.interior:f.primero+f.labios)&&w.length===4*total&&j.length===w.length&&!attr.WEIGHTS_1,'Topología o pesos ajenos al perfil')
  if(k)original=pos
  const mapa=new Map()
  function punto(i){
   if(mapa.has(i))return mapa.get(i)
   const x=(pos[i*3]-f.boca[0])*1000,y=(pos[i*3+1]-f.boca[1])*1000,z=(pos[i*3+2]-f.boca[2])*1000
   verificar(Number.isFinite(x+y+z),'Posición inválida')
   const q={x,y,z,x0:x,y0:y,z0:z,d:[]}
   let h=0
   for(let r=4*i;r<4*i+4;r++){
    verificar(w[r]===0||j[r]===cabeza,'El recinto bucal no está fijado a Head')
    h+=w[r]
   }
   verificar(h===1,'Peso de cabeza no unitario')
   mapa.set(i,q);vertices.push(q)
   return q
  }
  for(let n=0;n<idx.length;n+=3){
   const u=idx[n],r=idx[n+1],l=idx[n+2]
   let g
   if(k){
    if(u<pared||u>=base+tamano)continue
    const id=Math.floor((u-pared)/tamano)
    verificar([r,l].every(i=>Math.floor((i-pared)/tamano)===id),'Interior ajeno al orco')
    g=id===6?4:id+5
   }else{
    // Núcleo de cada defensa y bandas labiales en la identidad de reposo.
    // La malla de piel y marfil es continua y no trae etiquetas de material.
    const x=(pos[u*3]+pos[r*3]+pos[l*3]-3*f.boca[0])*1000/3
    const y=(pos[u*3+1]+pos[r*3+1]+pos[l*3+1]-3*f.boca[1])*1000/3
    const z=(pos[u*3+2]+pos[r*3+2]+pos[l*3+2]-3*f.boca[2])*1000/3
    const ax=Math.abs(x)
    if(ax>=29&&ax<46&&z>=-24&&z< -6&&y>=-4&&y<28)g=x<0?2:3
    else if(ax<29&&Math.abs(y)<23&&z> -15){
     const costura=u>=f.primero?u:r>=f.primero?r:l>=f.primero?l:-1
     g=costura>=0?(costura-f.primero)%2:Number(y<0)
    }else continue
   }
   listas[g].push({a:punto(u),b:punto(r),c:punto(l),id:n/3})
  }
  for(let h=0;h<N;h++){
   const datos=sparse(bytes,doc,p.targets[h].POSITION,total)
   if(!datos)continue
   const [ids,d]=datos
   for(let u=0;u<ids.length;u++){
    const i=ids[u]
    verificar(i<total&&(!u||i>ids[u-1]),'Índices dispersos fuera de orden')
    const q=mapa.get(i)
    if(!q)continue
    const x=d[3*u]*1000,y=d[3*u+1]*1000,z=d[3*u+2]*1000
    verificar(Number.isFinite(x+y+z),'Desplazamiento no finito')
    q.d.push({h,x,y,z})
   }
  }
 }
 verificar(listas.every((l,i)=>i<4?l.length>10&&l.length<5000:l.length===360),'Faltan regiones bucales')
 const triangulos=Object.fromEntries(grupos.map((g,i)=>[g,listas[i].length]))
 const arboles=listas.map(l=>arbol(l,orden)),caras=listas.flat()
 const piezas=listas.slice(4).map(l=>Array.from(new Set(l.flatMap(t=>[t.a,t.b,t.c]))))
 const w=new Float64Array(N)
 function pose(f){
  const k=Math.floor(f),p=f-k
  for(let i=0;i<N;i++)w[i]=p?(1-p)*v[k*N+i]+p*v[(k+1)*N+i]:v[k*N+i]
  for(const q of vertices){
   let {x0:x,y0:y,z0:z}=q
   for(const a of q.d){
    const c=w[a.h]
    x+=a.x*c;y+=a.y*c;z+=a.z*c
   }
   q.x=x;q.y=y;q.z=z
  }
  for(const o of caras)limites(o)
  for(const o of orden)actualizar(o)
 }
 return {bytes,io,pose,arboles,t,triangulos,piezas,original,base,tamano,vertices:vertices.length}
}

function medir(modelo){
 const {t,arboles}=modelo
 const pares={},muestras=2*t.length-1
 let cruces=0,afectadas=0,intermediasAfectadas=0
 for(let k=0;k<muestras;k++){
  modelo.pose(k/2)
  const n=cruces
  for(let i=0;i<arboles.length;i++)for(let j=i+1;j<arboles.length;j++){
   const clave=tipo(i,j)
   const p=pares[clave]??={cruces:0,muestrasAfectadas:0,mayorSegmentoMm:0}
   const inicio=p.cruces
   choque(arboles[i],arboles[j],(a,b,longitud)=>{
    p.cruces++;cruces++
    if(longitud>p.mayorSegmentoMm){
     p.mayorSegmentoMm=longitud
     p.ejemplo={clave:k/2,superficies:[grupos[i],grupos[j]],triangulos:[a.id,b.id]}
    }
   })
   if(p.cruces!==inicio){
    if(p.ultima!==k){p.muestrasAfectadas++;p.ultima=k}
   }
  }
  if(n!==cruces){afectadas++;if(k%2)intermediasAfectadas++}
 }
 for(const p of Object.values(pares))delete p.ultima
 return {muestras,claves:t.length,intermedias:t.length-1,cruces,afectadas,clavesAfectadas:afectadas-intermediasAfectadas,intermediasAfectadas,pares}
}
export function auditoriaTemporal(bytes,clip='taberna'){
 const modelo=preparar(bytes,clip)
 return {...medir(modelo),triangulos:modelo.triangulos,vertices:modelo.vertices}
}

// Para cada intervalo se busca un plano n·x = c que deje todos los puntos
// de la lengua y de una corona en lados opuestos EN LOS DOS EXTREMOS. En
// pesos lineales y con piel rígida común, la desigualdad sigue siendo cierta
// entre claves. Es una cota conservadora y solo cubre lengua contra dientes.
const ejes=[]
for(const x of [-1,-.5,-.25,0,.25,.5,1])for(const y of [-1,-.5,-.25,0,.25,.5,1])
 ejes.push({x,y,norma:Math.hypot(x,y,1)})
const margen=.1,limite=4
function holgura(modelo){
 const {piezas,t}=modelo
 let anterior=null,necesario=-Infinity
 let actual=new Float64Array(7*ejes.length)
 for(let k=0;k<t.length;k++){
  modelo.pose(k)
  let j=0
  for(const {x,y} of ejes){
   let alto=-Infinity
   for(const p of piezas[0])alto=Math.max(alto,p.x*x+p.y*y+p.z)
   actual[j++]=alto
   for(let i=1;i<7;i++){
    let bajo=Infinity
    for(const p of piezas[i])bajo=Math.min(bajo,p.x*x+p.y*y+p.z)
    actual[j++]=bajo
   }
  }
  if(anterior){
   for(let i=1;i<7;i++){
    let minimo=Infinity
    for(let d=0;d<ejes.length;d++){
     const a=d*7,b=a+i
     const avance=Math.max(actual[a],anterior[a])-Math.min(actual[b],anterior[b])+margen*ejes[d].norma
     minimo=Math.min(minimo,avance)
    }
    necesario=Math.max(necesario,minimo)
   }
  }
  const tmp=anterior
  anterior=actual
  actual=tmp??new Float64Array(anterior.length)
 }
 return necesario
}

const firma=valores=>createHash('sha256').update(valores).digest('hex')
function trasladar(io,original,base,tamano,mm){
 const posiciones=original.slice()
 for(let i=base-6*tamano;i<base;i++)posiciones[3*i+2]+=mm/1000
 const p=io.doc.meshes[0].primitives[1]
 p.attributes.POSITION=io.atributo(posiciones,'VEC3',{rango:true,target:34962})
 return io.cerrar({conservarVistas:true})
}
function avanzar(modelo,mm,clip){
 const {io,original,base,tamano}=modelo
 return preparar(trasladar(io,original,base,tamano,mm),clip)
}

// Trasladar a la identidad sin voz el mismo ajuste comprobado en las actuaciones.
// Los dos hashes pertenecen al atributo POSITION de la primitiva interior.
export function aplicarIdentidad(bytes,informe){
 verificar(informe?.perfil==='orco'&&Array.isArray(informe.correcciones),'Informe de contacto no válido')
 if(!informe.correcciones.length)return bytes
 const io=abrirGLB(bytes),m=io.doc.meshes?.[0],f=m?.extras?.octorig
 const [x,y,mm]=informe.correcciones[0].traslacionMm
 verificar(f?.perfil==='orco'&&f.segmentos===33&&f.interior===6159&&m.primitives.length===2&&
  informe.correcciones.length===1&&x===0&&y===0&&Number.isFinite(mm)&&mm>0&&mm<=limite,'Identidad o traslación no compatible')
 const posiciones=r=>r.leer(r.doc.meshes[0].primitives[1].attributes.POSITION,'VEC3')
 const original=posiciones(io),huella=firma(original)
 if(huella===informe.interiorFinal)return bytes
 verificar(huella===informe.interiorInicial,'El interior de la identidad no coincide con el de la actuación')
 const tamano=19*11
 const salida=trasladar(io,original,14*f.segmentos+6*tamano,tamano,mm)
 verificar(firma(posiciones(abrirGLB(salida)))===informe.interiorFinal,'No coincide la corrección del interior')
 return salida
}

// Se aplica la misma traslación a todos los idiomas. No se toca el archivo de
// entrada, el reloj, las claves de voz, los gestos, la piel ni los otros morphs.
export function resolverContactos(entradas,clip='taberna',{corregir=true}={}){
 verificar(Array.isArray(entradas)&&entradas.length>=1&&entradas.length<=4,'Se necesitan entre uno y cuatro GLB')
 const modelos=entradas.map(b=>preparar(b,clip))
 verificar(modelos.every(m=>m.original.every((x,i)=>x===modelos[0].original[i])),'Los interiores bucales de la serie difieren')
 const antes=modelos.map(medir)
 const cotas=modelos.map(holgura)
 let despues=antes,final=modelos,cotasFinales=cotas,motivo=null
 const correcciones=[]
 if(corregir&&antes.some(i=>i.pares.lenguaDiente.cruces)){
  // Redondear hacia fuera y reservar 0,001 mm para serialización float32.
  const mm=Math.ceil(Math.max(...cotas)*1000+1)/1000
  if(mm>0&&mm<=limite){
   const candidatos=modelos.map(m=>avanzar(m,mm,clip))
   const comprobacion=candidatos.map(medir)
   const certificado=candidatos.map(holgura)
   if(comprobacion.every((r,i)=>certificado[i]<=0&&['lenguaDiente','labioDiente','defensaDiente','entreDientes'].every(k=>r.pares[k].cruces===0)&&
      Object.keys(r.pares).every(k=>r.pares[k].cruces<=antes[i].pares[k].cruces))){
    final=candidatos;despues=comprobacion;cotasFinales=certificado
    correcciones.push({pieza:'seis coronas superiores',traslacionMm:[0,0,mm],vertices:6*modelos[0].tamano})
   }else motivo='Descartado el ajuste por cruce residual, regresión o falta de holgura'
  }else motivo='El desplazamiento común excede el límite conservador de 4 mm'
 }
 return final.map((m,i)=>{
  const seguro=cotasFinales[i]<=0
  return {bytes:m.bytes,informe:{
   clip,estado:despues[i].cruces?'cruces_pendientes':correcciones.length?'corregido':'sin_cruces_muestreados',
   metodo:'BVH y cortes de triángulos 3D tras morphs en marco rígido común Head',
   perfil:'orco',toleranciaMm:epsilon,vertices:m.vertices,triangulos:m.triangulos,
   interiorInicial:firma(modelos[i].original),interiorFinal:firma(m.original),
   antes:antes[i],despues:despues[i],correcciones,motivo,
   garantiaLenguaDientes:{margenMm:margen,intervalos:m.t.length-1,antes:cotas[i]<=0,despues:seguro,
    metodo:'plano separador común a los extremos lineales por intervalo y corona',direcciones:ejes.length},
   limites:['Sin incisivos inferiores independientes. Dos regiones de defensas unidas a la piel.',
    'Otras parejas solo en claves y puntos medios. No se certifican tangencias, coplanaridad ni contención.',
    'Las bandas labiales y las defensas se estiman en reposo. No se auditan el fondo de la cavidad ni el resto de la cara.']
  }}
 })
}
export function resolverContacto(bytes,clip='taberna',opciones){
 return resolverContactos([bytes],clip,opciones)[0]
}
