// SPDX-License-Identifier: MIT
// Coordenadas anatómicas normalizadas. La anchura entre comisuras equivale
// a 48 unidades internas. Las cuencas usan sus propias medidas independientes.
import {verificar} from './face-glb.js'
import {suave} from './face-voice.js'
import {prepararBoca} from './face-deform.js'

const recortar=(x,a,b)=>Math.max(a,Math.min(x,b))
const mezclar=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
const escala=(a,t)=>a.map(x=>x*t)

// Refinamiento lineal compartido por arista. Una arista partida obliga a
// dividir también el triángulo vecino, incluso fuera de la zona de control.
// Se conservan las costuras de UV y los índices de los vértices de entrada.
export function refinar(datos,indices,regiones){
  const pos=datos.POSITION.a
  const n=pos.length/3, base=n+65536
  const id=(a,b)=>a<b?a*base+b:b*base+a
  const attrs=Object.entries(datos)
  const {JOINTS_0:j,WEIGHTS_0:w}=datos
  const leer=(d,i,k)=>i<n?d.a[d.d*i+k]:d.extra[d.d*(i-n)+k]
  const x=i=>leer(datos.POSITION,i,0), y=i=>leer(datos.POSITION,i,1), z=i=>leer(datos.POSITION,i,2)
  let numero=n
  function medio(a,b){
    verificar(numero<base,'Demasiados vértices en la región facial')
    const pesos=new Map()
    for(const i of [a,b])for(let k=0;k<4;k++){
      const peso=leer(w,i,k),h=leer(j,i,k)
      if(peso>0)pesos.set(h,(pesos.get(h)??0)+peso)
    }
    const lista=[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,4)
    while(lista.length<4)lista.push([0,0])
    const total=lista.reduce((s,p)=>s+p[1],0)
    verificar(total>0&&Number.isFinite(total),'Faltan pesos en la piel facial')
    for(const [h,valor] of lista){j.extra.push(h);w.extra.push(valor/total)}
    for(const [nombre,d] of attrs){
      if(d===j||d===w)continue
      const v=Array.from({length:d.d},(_,k)=>(leer(d,a,k)+leer(d,b,k))/2)
      if(nombre==='NORMAL'){
        const norma=Math.hypot(...v)
        for(let k=0;k<3;k++)v[k]=norma>1e-8?v[k]/norma:leer(d,a,k)
      }
      d.extra.push(...v)
    }
    return numero++
  }
  const activar=(a,b,c)=>{
    const x0=Math.min(x(a),x(b),x(c)),x1=Math.max(x(a),x(b),x(c))
    const y0=Math.min(y(a),y(b),y(c)),y1=Math.max(y(a),y(b),y(c))
    const z0=Math.min(z(a),z(b),z(c)),z1=Math.max(z(a),z(b),z(c))
    let max=Infinity
    for(const [X,Y,Z,rx,ry,rz,l] of regiones){
      if(x0>X+rx||x1<X-rx||y0>Y+ry||y1<Y-ry||z0>Z+rz||z1<Z-rz)continue
      max=Math.min(max,l*l)
    }
    return max
  }
  // Limitar las búsquedas posteriores a los triángulos que ya se acercan
  // a labios o párpados. Los índices finales se enlazan una sola vez.
  const activos=[],fijos=new Uint32Array(indices.length)
  let f=0
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    if(activar(a,b,c)<Infinity)activos.push(a,b,c)
    else {fijos[f++]=a;fijos[f++]=b;fijos[f++]=c}
  }
  let caras=activos
  function partir(lista,mapa,salida){
    for(let i=0;i<lista.length;i+=3){
      const a=lista[i],b=lista[i+1],c=lista[i+2]
      const u=mapa.get(id(a,b)),v=mapa.get(id(b,c)),t=mapa.get(id(c,a))
      if(u&&v&&t)salida.push(a,u,t, u,b,v, v,c,t, u,v,t)
      else if(u&&v)salida.push(a,u,c, u,b,v, c,u,v)
      else if(v&&t)salida.push(b,v,a, v,c,t, a,v,t)
      else if(t&&u)salida.push(c,t,b, t,a,u, b,t,u)
      else if(u)salida.push(a,u,c, u,b,c)
      else if(v)salida.push(b,v,a, v,c,a)
      else if(t)salida.push(c,t,b, t,a,b)
      else salida.push(a,b,c)
    }
  }
  // Una costura de UV repite la misma arista con otros vértices. Se parten todas las copias; si no, al
  // mover la piel se abriría una grieta.
  const compartidas=new Map(),lugares=new Set(),sitios=new Map(),lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v)
  const lugar=i=>{const c=`${x(i)},${y(i)},${z(i)}`;if(!sitios.has(c))sitios.set(c,i);return sitios.get(c)}
  const copia=(a,b)=>lugares.has(id(lugar(a),lugar(b)))
  for(let nivel=0;nivel<6;nivel++){
    const mapa=new Map()
    function marcar(a,b,max){
      if((x(a)-x(b))**2+(y(a)-y(b))**2+(z(a)-z(b))**2<=max)return
      const clave=id(a,b)
      if(!mapa.has(clave)){
        const nuevo=medio(a,b)
        mapa.set(clave,nuevo)
        compartidas.set(clave,nuevo)
      }
    }
    for(let i=0;i<caras.length;i+=3){
      const a=caras[i],b=caras[i+1],c=caras[i+2],max=activar(a,b,c)
      if(max<Infinity){marcar(a,b,max);marcar(b,c,max);marcar(c,a,max)}
    }
    if(!mapa.size)break
    for(const k of mapa.keys()){
      const a=Math.floor(k/base),b=k-a*base
      lugares.add(id(lugar(a),lugar(b)))
      for(const i of [a,b])[x(i),y(i),z(i)].forEach((v,k)=>{lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)})
    }
    for(let i=0;i<caras.length;i++){const a=caras[i],b=caras[i%3===2?i-2:i+1];if(copia(a,b))marcar(a,b,-1)}
    const nueva=[]
    partir(caras,mapa,nueva)
    caras=nueva
  }
  if(numero===n)return indices
  // Los vecinos fuera de los límites activos reciben la misma división
  // del borde compartido. Esos bordes quedan fuera de las máscaras de gesto.
  const borde=[]
  const partida=(a,b)=>{
    const clave=id(a,b)
    if(!compartidas.has(clave)&&copia(a,b))compartidas.set(clave,medio(a,b))
    return compartidas.has(clave)
  }
  const tocada=(a,b,c)=>[x,y,z].every((f,k)=>Math.max(f(a),f(b),f(c))>=lo[k]&&Math.min(f(a),f(b),f(c))<=hi[k])&&
    [partida(a,b),partida(b,c),partida(c,a)].some(Boolean)
  function cerrarBorde(a,b,c,nivel){
    if(nivel===6||!tocada(a,b,c)){
      borde.push(a,b,c);return
    }
    const sub=[]
    partir([a,b,c],compartidas,sub)
    for(let i=0;i<sub.length;i+=3)cerrarBorde(sub[i],sub[i+1],sub[i+2],nivel+1)
  }
  let libre=0
  for(let i=0;i<f;i+=3){
    const a=fijos[i],b=fijos[i+1],c=fijos[i+2]
    if(tocada(a,b,c)){
      cerrarBorde(a,b,c,0)
    }else{fijos[libre++]=a;fijos[libre++]=b;fijos[libre++]=c}
  }
  const salida=new Uint32Array(libre+borde.length+caras.length)
  salida.set(fijos.subarray(0,libre));salida.set(borde,libre);salida.set(caras,libre+borde.length)
  for(const [,d] of attrs){
    if(Array.isArray(d.a)){
      for(const x of d.extra)d.a.push(x)
    }else{
      const val=new d.a.constructor(d.a.length+d.extra.length)
      val.set(d.a);val.set(d.extra,d.a.length)
      d.a=val
    }
    d.extra=[]
  }
  return salida
}

export function anatomia(perfil,datos,original){
  const {mouth,eye,mouthWidth,eyeWidth,eyeHeight,eyeDepth,eyes='preserve'}=perfil
  verificar([mouthWidth,eyeWidth,eyeHeight].every(v=>Number.isFinite(v)&&v>0)&&
    (eyeDepth===undefined||Number.isFinite(eyeDepth))&&['preserve','procedural'].includes(eyes),
    'Se requieren anchura de boca, anchura y altura del ojo, y un modo ocular válido')
  const unidad=mouthWidth/48
  const [ox,oy,oz]=eye.map((v,k)=>(v-mouth[k])/unidad)
  const ew=eyeWidth/unidad,eh=eyeHeight/unidad
  verificar(ew>2&&ew<160&&eh>1&&eh<ew*2&&ox>.36*ew&&oy>10&&oy<500,
    'Proporciones faciales fuera de rango. Revisa las medidas')
  const grosor=recortar(oy/67,.63,1.4)
  // En ojos altos, la ceja y la línea de pestañas pintadas a veces solo
  // distan unos píxeles. Reservar más resolución para ese intervalo.
  const boca=prepararBoca(perfil,unidad,oy)
  const lids=perfil.lids===true&&eyes==='preserve'&&!boca.eyeClosed
  const alto=eyes==='preserve'&&!boca.eyeClosed?suave(.48,.69,eh/ew):0
  const zonas=[[...mouth,33*unidad,Math.max(18*grosor,.7*boca.altura)*unidad,24*unidad,2.85*unidad]]
  for(const s of [-1,1]){
    const centro=mouth[0]+s*ox*unidad
    zonas.push([centro,eye[1]+eyeHeight*.18,eye[2],
      eyeWidth*.71,eyeHeight*1.15,eyeWidth*.45,Math.min(.073*eyeWidth,.12*eyeHeight)])
    if(alto>.1)zonas.push([centro,eye[1]+eyeHeight*.41,eye[2],
      eyeWidth*.53,eyeHeight*.32,eyeWidth*.39,eyeWidth*(.068-.045*alto)])
  }
  const indices=refinar(datos,original,zonas)
  const pos=datos.POSITION.a
  // Evitar partir tres veces un mismo vértice sobre el plano de contacto.
  // El desplazamiento elegido es inferior a una milésima del ancho labial.
  const curva=(perfil.curve??0)/unidad
  verificar(Number.isFinite(curva)&&Math.abs(curva)<=18,'El desnivel entre labio y comisuras es excesivo')
  const trazoLabial=perfil.regions?.mouth.contact
  const nivel=x=>{
    if(!trazoLabial)return curva*Math.min(1,(x/24)**2)
    const s=recortar(12+x/2,0,24),i=Math.min(23,Math.floor(s))
    return (trazoLabial[i]+(trazoLabial[i+1]-trazoLabial[i])*(s-i)-mouth[1])/unidad
  }
  const cortes=[]
  for(let i=0;i<pos.length;i+=3)if(Math.abs(pos[i]-mouth[0])<32*unidad&&Math.abs(pos[i+2]-mouth[2])<24*unidad){
    const delta=(pos[i+1]-mouth[1])/unidad-nivel((pos[i]-mouth[0])/unidad)
    if(Math.abs(delta)<.05)cortes.push(delta)
  }
  let offset=0
  for(let k=0;k<41;k++){
    const candidato=(k%2?1:-1)*.002*Math.ceil(k/2)
    if(!cortes.some(y=>Math.abs(y-candidato)<.0008)){offset=candidato;break}
  }
  const plano=x=>mouth[1]+(offset+nivel((x-mouth[0])/unidad))*unidad
  const maxY=oy+2.7*eh+ew
  const maxX=Math.max(96,ox+ew*1.4)
  const cerca=(x,y,z)=>Math.abs(x)<maxX&&y>-110&&y<maxY&&z>Math.min(-106,oz-ew)
  // Las dos capas de la boca se reencuentran en las comisuras. El mentón
  // rota sobre una bisagra posterior, sin arrastrar la nariz ni las orejas.
  const mandibula=recortar(oy/70,.68,1.25)
  function deformar([x,y,z],signo,ancho){
    const a=Math.abs(x),superior=signo===1
    const vertical=y
    y-=nivel(x)+offset
    const piel=suave(65,32,a)*suave(-69,-25,z)*suave(-1.03*oy,-.42*oy,y)
    const comisura=suave(ancho+8,ancho*.6,a)
    const labio=comisura*suave(17,4,Math.abs(y/grosor))*suave(-23,-10,z)
    const presion=suave(0,5,Math.abs(y/grosor))
    const abertura=Math.max(0,1-(a/ancho)**2)**.78
    const borde=.44+(superior?-.44:.56)*abertura
    const u=suave(0,16,Math.abs(y/grosor))
    const giro=(borde*(1-u)+(superior?0:1)*u)*piel
    const ang=.142*mandibula*(perfil.regions?.mouth.excursion??1)
    const bisagraY=20*grosor,bisagraZ=96
    const rotY=(Math.cos(ang)-1)*(y-bisagraY)-Math.sin(ang)*(z+bisagraZ)
    const rotZ=(y-bisagraY)*Math.sin(ang)+(Math.cos(ang)-1)*(z+bisagraZ)
    const region=perfil.regions?.eyes[x<0?0:1]
    const dy=region?(vertical*unidad+mouth[1]-region.center[1])/region.height:(vertical-oy)/eh
    const dx=region?(a*unidad-Math.abs(region.center[0]-mouth[0]))/region.width:(a-ox)/ew
    const zonaOcular=boca.mode==='mask'||boca.mode==='open'?suave(.56,.82,vertical/oy):1
    const cuenca=region?.covered?0:suave(-.64,-.24,(z-oz)/ew)*suave(.35,.19,(z-oz)/ew)*zonaOcular
    const orbita=suave(.67,.45,Math.abs(dx))*cuenca
    const altoFrente=recortar(.46*ew/eh,.7,1.52)
    const ceja=orbita*suave(.84*altoFrente,.13,Math.abs(dy-altoFrente))*(lids?suave(.38,.72,dy):1)
    // Comprimir la textura ocular hacia una línea arqueada. La transición
    // superior es más corta para dejar fija la ceja próxima al párpado.
    // En ojos altos, llevar la mejilla hacia el arco de las pestañas evita
    // estirar la textura de la ceja sobre el globo ocular al parpadear.
    const trazo=-.12+.15*dx+.39*dx*dx+suave(.61,.96,alto)*(.56+.25*dx-1.64*dx*dx)
    const arriba=.54+.27*dx-.20*dx*dx+alto*(-.02+.34*dx-.65*dx*dx)
    const abajo=-.57+.29*dx*dx
    const parpado=cuenca*suave(-.56,-.44,dx)*suave(.72,.53,dx)*
      suave(arriba+.28-.153*alto,arriba,dy)*suave(abajo-.29,abajo,dy)
    const mirada=eyes==='preserve'?orbita*suave(lids?.5:.77,.21,Math.abs(dy))*suave(.56,.09,Math.abs(dx))*(boca.eyeClosed?.017:lids?.067:.091)*ew:0
    const d=[
      [0,rotY*giro+(superior?2.45*abertura*labio:0),rotZ*giro+labio*(.285+(superior?.135:-.135)*abertura)],
      [0,labio*presion*(superior?-1.35:1.55),labio*1.7],
      [-x*labio*.28,labio*presion*(superior?.83:-.83),labio*6.3],
      [x*labio*.18,labio*suave(2,18,a)*2.8,-1.2*labio],
      [0,superior?0:labio*1.4*presion,superior?0:-labio*2.7*presion],null,
      lids?null:[0,parpado*(trazo-dy)*.995*eh,parpado*(-.044*eh)],
      [0,ceja*recortar(.41*eh,1,5),ceja*.05*eh],
      [mirada,0,0],[-mirada,0,0],
      [0,ceja*(x>0?.38:-.22)*Math.min(eh,12),0]
    ]
    boca.deformar(d,{x,y,z,superior,rotY,rotZ,labio,abertura})
    // Los ojos pintados como una línea ya están cerrados. Reforzar el
    // gesto elevando el pómulo, sin inventar un nuevo iris en esa línea.
    if(boca.eyeClosed){
      const mejilla=orbita*suave(1.34,.27,Math.abs(dy+.21))
      d[6]=[0,mejilla*.24*eh,mejilla*.082*eh]
    }
    return d.map(v=>v&&escala(v,unidad))
  }
  const adelanto=eyeDepth===undefined?.065*ew:eyeDepth/unidad
  verificar(adelanto>=0&&adelanto<ew*.5,'La profundidad del ojo está fuera de rango')
  // Proyección sobre la superficie de la cuenca para encajar la córnea.
  // El muestreo se restringe a las caras cercanas y a la profundidad detectada.
  function crearOjos(rejilla,anadir){
    if(eyes!=='procedural')return
    const caras=[]
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
      if(Math.abs(Math.abs((pos[a]-mouth[0])/unidad)-ox)>ew||
        Math.abs((pos[a+1]-mouth[1])/unidad-oy)>1.4*eh)continue
      const punto=k=>[(pos[k]-mouth[0])/unidad,(pos[k+1]-mouth[1])/unidad,(pos[k+2]-mouth[2])/unidad]
      const [x,y,z]=punto(a),B=punto(b),C=punto(c)
      const u=B[0]-x,v=B[1]-y,r=C[0]-x,s=C[1]-y
      const det=u*s-v*r
      if(Math.abs(det)<1e-10)continue
      caras.push({x,y,z,u:u/det,v:v/det,r:r/det,s:s/det,uz:B[2]-z,rz:C[2]-z})
    }
    function superficie(X,Y){
      let frente=-Infinity
      for(const q of caras){
        const x=X-q.x,y=Y-q.y,i=x*q.s-y*q.r,j=y*q.u-x*q.v
        if(i< -1e-6||j< -1e-6||i+j>1.000001)continue
        const z=q.z+i*q.uz+j*q.rz
        if(Math.abs(z-oz)<ew*.49)frente=Math.max(z,frente)
      }
      return Number.isFinite(frente)?frente:oz
    }
    for(const lado of [-1,1]){
      const radio=Math.min(.57*eh,.26*ew)
      rejilla(48,22,(u,v)=>{
        const t=u*2-1,contorno=Math.pow(Math.max(0,1-t*t),.75)
        const x=t*.5*ew,y=(v-.5)*eh*contorno
        const X=lado*ox+x,Y=oy+y,z=superficie(X,Y)
        const borde=contorno*4*v*(1-v)
        const punto=[X,Y,z+adelanto*borde+(.03*borde-.004)*ew]
        const r=Math.hypot(x+lado*.032*ew,y-.06*eh)/radio
        const iris=mezclar([.23,.113,.053],[.035,.013,.008],suave(.49,1,r))
        let color=mezclar(iris,[.55,.47,.38],suave(.98,1.07,r))
        color=mezclar(color,[.005,.003,.002],suave(.47,.35,r))
        color=escala(color,(.31+.69*suave(1,.55,v))*(.4+.6*suave(0,.15,v)))
        const luz=suave(.25,.05,Math.hypot(x/radio+.3,y/radio-.43))
        color=mezclar(color,[1,.968,.825],luz)
        const d=[]
        d[6]=escala([0,-y-.1*eh,-(adelanto+.33*ew)],unidad)
        d[8]=escala([.074*ew*borde*borde,0,0],unidad)
        d[9]=escala([-.074*ew*borde*borde,0,0],unidad)
        anadir(punto,[t*.85+lado*.19,y/eh,1],color,d)
      })
    }
  }
  return {unidad,indices,plano,cerca,deformar,mandibula,eyes,crearOjos,boca,lids}
}

