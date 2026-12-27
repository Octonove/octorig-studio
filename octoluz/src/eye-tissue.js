// SPDX-License-Identifier: MIT
// Órbita en la cámara local de cada ojo. Se separa la córnea de la
// piel en la misma malla. El borde exterior del tejido nuevo comparte índices,
// textura y pesos con la incisión. El frente del globo conserva el iris original.
import {coserUV} from './eye-seams.js'
import {project} from './face-view.js'
import {orbita} from './face-reconstruct.js'
import {suave} from './face-voice.js'
import {apoyoOrbital} from './eye-support.js'
import {epidermis} from './eye-skin.js'
import {medirLente,cerrarLente,ejeDeApoyo} from './eye-panel.js'
import {recorteSuperior,globoIrregular} from './eye-layers.js'

const tau=Math.PI*2
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
const mezclar=(a,b,t)=>a+(b-a)*t
const interp=(a,b,t)=>a.map((v,k)=>mezclar(v,b[k],t))
const punto=(p,i)=>p.slice(3*i,3*i+3)
const normalizar=n=>{const l=Math.hypot(...n);return l>1e-8?n.map(x=>x/l):[0,0,1]}
const capas=16

// Solo se transforman los datos de trabajo del recorte. A la malla original
// vuelven exclusivamente los vértices nuevos y sus desplazamientos, sin volver
// a redondear las coordenadas del cuerpo ni mover sus globos independientes.
function marco(yaw,inclinacion=0){
  const c=Math.cos(yaw*Math.PI/180),s=Math.sin(yaw*Math.PI/180)
  const a=Math.cos(inclinacion*Math.PI/180),b=Math.sin(inclinacion*Math.PI/180)
  const local=([x,y,z])=>[c*x-s*z,a*y+b*(s*x+c*z),a*(s*x+c*z)-b*y]
  const global=([x,y,z])=>[c*x+s*(a*z+b*y),a*y-b*z,-s*x+c*(a*z+b*y)]
  function rotar(v,d){
    const r=v.slice()
    for(let i=0;i<v.length;i+=d){
      r[i]=c*v[i]-s*v[i+2]
      r[i+1]=a*v[i+1]+b*(s*v[i]+c*v[i+2])
      r[i+2]=a*(s*v[i]+c*v[i+2])-b*v[i+1]
    }
    return r
  }
  function preparar(datos){
    if(!yaw&&!inclinacion)return {datos,finalizar:()=>{}}
    const copia={...datos},inicio=datos.POSITION.a.length/3,claves=[]
    for(const k of ['POSITION','NORMAL','TANGENT'])if(datos[k]){
      claves.push(k)
      const {a,d}=datos[k]
      copia[k]={d,a:rotar(a,d)}
    }
    function finalizar({mov,arco},posterior){
      for(const k of claves){
        const {a,d}=copia[k],v=datos[k].a
        for(let i=inicio*d;i<a.length;i+=d){
          v.push(...global([a[i],a[i+1],a[i+2]]))
          if(d===4)v.push(a[i+3])
        }
      }
      // Al inclinar la órbita, dos redondeos locales dejan que se
      // crucen los márgenes de una sutura que comparte posición final.
      // Cuantizar una sola vez en el espacio global, igual que glTF.
      for(const [id,d] of mov){
        if(!inclinacion){mov.set(id,global(d));continue}
        const p=punto(copia.POSITION.a,id)
        const fin=global(p.map((x,k)=>x+d[k]))
        mov.set(id,fin.map((x,k)=>Math.fround(x)-Math.fround(datos.POSITION.a[3*id+k])))
      }
      for(const [id,d] of arco)arco.set(id,global(d))
      if(posterior)posterior.pole=global(posterior.pole)
    }
    return {datos:copia,finalizar}
  }
  return {yaw,inclinacion,local,global,rotar,preparar}
}

// Las piezas independientes (esclera, pupila, brillos) permanecen rígidas.
// Una isla UV no es por sí sola evidencia de un globo completo.
function componentes(pos,tri,datos){
  const n=pos.length/3,grupo=Int32Array.from({length:n},(_,i)=>i)
  function raiz(i){while(i!==grupo[i]){grupo[i]=grupo[grupo[i]];i=grupo[i]}return i}
  for(let i=0;i<tri.length;i+=3){
    const a=raiz(tri[i]);grupo[raiz(tri[i+1])]=a;grupo[raiz(tri[i+2])]=a
  }
  coserUV(pos,tri,datos.TEXCOORD_0?.a,datos.NORMAL?.a,grupo)
  const cajas=new Map()
  for(let i=0;i<n;i++){
    // La compresión de caminos salta un eslabón por iteración. El padre
    // intermedio puede no ser el representante usado para indexar la caja.
    const id=grupo[i]=raiz(i)
    if(!cajas.has(id))cajas.set(id,[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity,0])
    const c=cajas.get(id)
    for(let k=0;k<3;k++){
      c[k]=Math.min(c[k],pos[i*3+k]);c[3+k]=Math.max(c[3+k],pos[i*3+k])
    }
    c[6]++
  }
  return {cajas,grupo}
}

function medir(o,{cajas,grupo}){
  const [x,y,z]=o.center
  let w=o.width,h=o.height
  // El detector puede delimitar sólo el iris de un globo independiente.
  // Ajustar el diámetro de trabajo sin desplazar el centro ni convertir
  // una caja en un ojo. Exigir un volumen casi esférico, centrado y en
  // primer plano. La comprobación de la superficie va después, por rayos.
  let esfera
  if(['iris','sclera','globe'].includes(o.evidence?.semantic))for(const [id,c] of cajas){
    const a=c[3]-c[0],b=c[4]-c[1],d=c[5]-c[2]
    if(c[6]<65||a<.87*w||b<.87*h||a>2.2*w||b>2.2*h||
      Math.max(a,b,d)>1.12*Math.min(a,b,d))continue
    const error=Math.hypot((c[0]+a/2-x)/a,(c[1]+b/2-y)/b,(c[5]-z)/d)
    if(error<.032&&(!esfera||error<esfera.error))esfera={id,error,a,b}
  }
  if(esfera){w=esfera.a;h=esfera.b}
  // Con el ojo visible ya medido, una pieza bastante mayor es la cuenca o la ceja.
  const tope=o.evidence?.completo?1.3:1.52
  const piezas=new Set()
  let dx=w,dy=h,separado=false,globo
  for(const [id,c] of cajas){
    const a=c[3]-c[0],b=c[4]-c[1],d=c[5]-c[2]
    if(c[6]<8||a>w*tope||b>h*1.56||d>w*1.5||Math.abs(c[5]-z)>.45*w||
       Math.abs(c[0]+a/2-x)>w*.49||Math.abs(c[1]+b/2-y)>h*.49)continue
    piezas.add(id)
    if(a>w*.58&&b>h*.58&&d>w*.11){
      separado=true;dx=Math.max(dx,a);dy=Math.max(dy,b)
      // Un anillo grueso puede tener mayor caja que la córnea. Dar prioridad
      // a la pieza cuyo polo anterior coincide con la superficie medida.
      const ajuste=a*b*d/(1+8*Math.abs(c[5]-z)/w)
      if(!globo||ajuste>globo.ajuste)globo={id,ajuste,
        center:[c[0]+a/2,c[1]+b/2,c[2]+d/2],radii:[a/2,b/2,d/2],vertices:c[6]}
    }
  }
  let rx=Math.max(.65*w,.563*dx),ry=Math.max(.65*h,.563*dy)
  // En una cabeza compuesta hay a menudo varios estratos detrás de una
  // pupila. Elegir el apoyo continuo más cercano que rodea su perímetro.
  let host=null,dist=Infinity
  if(separado)for(const [id,c] of cajas){
    if(piezas.has(id))continue
    const ancho=Math.min(x-c[0],c[3]-x),alto=Math.min(y-c[1],c[4]-y)
    if(ancho<.61*w||alto<.61*h||c[6]<65||z-c[5]>1.1*w)continue
    const d=Math.abs(z-c[5])
    if(d<dist){dist=d;host=id}
  }
  if(host!==null){
    const c=cajas.get(host)
    piezas.delete(host)
    rx=Math.min(rx,.917*Math.min(x-c[0],c[3]-x))
    ry=Math.min(ry,.917*Math.min(y-c[1],c[4]-y))
  }
  const preserved=globo?{center:globo.center,radii:globo.radii,vertices:globo.vertices,parts:piezas.size}:undefined
  return {x,y,z,w,h,rx,ry,separado,preserved,esfera:esfera&&globo?.id===esfera.id?i=>grupo[i]===esfera.id:null,
    componente:i=>grupo[i],aislado:i=>separado&&piezas.has(grupo[i]),
    soporte:i=>host===null?!separado||!piezas.has(grupo[i]):grupo[i]===host}
}

// En la superficie visible se busca un único ciclo estrellado. Ante huecos,
// capas ambiguas o pliegues se conserva el original. Nada se corta todavía.
function perimetro(pos,tri,base,{x,y,z,w,rx,ry,soporte}){
  const n=pos.length/3,r=new Float64Array(n).fill(Infinity)
  for(let i=0;i<base;i++)if(soporte(i)&&Math.abs(pos[3*i+2]-z)<w*1.15)
    r[i]=Math.hypot((pos[3*i]-x)/rx,(pos[3*i+1]-y)/ry)-1
  const bordes=[],cortes=new Map()
  function corte(a,b){
    if(a>b)[a,b]=[b,a]
    const key=a*n+b
    if(cortes.has(key))return cortes.get(key)
    const t=limitar(r[a]/(r[a]-r[b]),.001,.999)
    const p=interp(punto(pos,a),punto(pos,b),t)
    const u=(p[0]-x)/rx,v=(p[1]-y)/ry
    const nodo={a,b,t,p,angulo:Math.atan2(v,u),radio:Math.hypot(u,v)}
    cortes.set(key,nodo)
    return nodo
  }
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(Math.min(r[a],r[b],r[c])>=0||Math.max(r[a],r[b],r[c])<0||
       !Number.isFinite(r[a]+r[b]+r[c]))continue
    const det=(pos[3*b]-pos[3*a])*(pos[3*c+1]-pos[3*a+1])-
              (pos[3*c]-pos[3*a])*(pos[3*b+1]-pos[3*a+1])
    if(det<=0)continue
    const ids=[a,b,c],pol=[[],[]]
    let inicio,fin
    for(let j=0;j<3;j++){
      const s=ids[j],e=ids[(j+1)%3],exterior=r[s]>=0
      pol[exterior?0:1].push(s)
      if(exterior===(r[e]>=0))continue
      const q=corte(s,e)
      if(exterior)fin=q
      else inicio=q
      pol[0].push(q);pol[1].push(q)
    }
    const largo=(fin.angulo-inicio.angulo+tau)%tau
    if(!(largo>1e-9&&largo<.54&&inicio.radio>.964&&fin.radio>.964))return null
    bordes.push({i,inicio,fin,largo,pol})
    if(bordes.length>1200)return null
  }
  if(bordes.length<12)return null
  bordes.sort((a,b)=>a.inicio.angulo-b.inicio.angulo)
  for(let i=0;i<bordes.length;i++){
    const a=bordes[i],b=bordes[(i+1)%bordes.length]
    if(a.fin!==b.inicio&&Math.hypot(...a.fin.p.map((p,j)=>p-b.inicio.p[j]))>w*1e-5)return null
  }
  if(Math.abs(bordes.reduce((s,b)=>s+b.largo,0)-tau)>1e-4)return null
  return {bordes,cortes}
}

function insertar(datos,a,b,t,xyz,norm,tinte=1){
  const i=datos.POSITION.a.length/3
  let piel
  if(datos.JOINTS_0){
    const pesos=new Map()
    for(const [id,f] of [[a,1-t],[b,t]])for(let k=0;k<4;k++){
      const j=datos.JOINTS_0.a[4*id+k]
      pesos.set(j,(pesos.get(j)??0)+f*datos.WEIGHTS_0.a[4*id+k])
    }
    const mas=[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,4)
    while(mas.length<4)mas.push([0,0])
    const total=mas.reduce((s,v)=>s+v[1],0)
    piel={JOINTS_0:mas.map(v=>v[0]),WEIGHTS_0:mas.map(v=>v[1]/total)}
  }
  for(const [k,{a:v,d}] of Object.entries(datos)){
    let q=piel?.[k]??interp(v.slice(a*d,a*d+d),v.slice(b*d,b*d+d),t)
    if(k==='POSITION')q=xyz
    if(k==='NORMAL')q=norm??normalizar(q)
    if(k==='TANGENT')q=[...normalizar(q.slice(0,3)),q[3]>=0?1:-1]
    if(k==='COLOR_0')q=q.map((c,j)=>j<3?c*tinte:c)
    v.push(...q)
  }
  return i
}

// Reponer las caras atravesadas por la incisión. Quedan dos bucles:
// esclerótica y epidermis, con UV coincidentes en el borde y sin soldar
// sus normales. Completar la parte oculta con una semielipsoide posterior.
function incidir(datos,tri,{bordes,cortes},{x,y,z,w,rx,ry,separado}){
  const caras=[],p=datos.POSITION.a
  const mapa=new Map(bordes.map(b=>[b.i,b]))
  for(const q of cortes.values()){
    q.piel=insertar(datos,q.a,q.b,q.t,q.p)
    q.globo=insertar(datos,q.a,q.b,q.t,q.p)
  }
  for(let i=0;i<tri.length;i+=3){
    const b=mapa.get(i)
    if(!b){caras.push(tri[i],tri[i+1],tri[i+2]);continue}
    for(const [j,g] of b.pol.entries()){
      const ids=g.map(k=>typeof k==='number'?k:j?k.globo:k.piel)
      for(let a=2;a<ids.length;a++)caras.push(ids[0],ids[a-1],ids[a])
    }
  }
  // La isla ocular ya tiene volumen. Añadir otra semiesfera desde la cara
  // interna de la piel atravesaría el globo que se pretende preservar.
  if(separado)return {caras,posterior:null}
  const fondo=Math.min(...bordes.map(b=>b.inicio.p[2]))-.48*Math.max(rx,ry)
  const primero=p.length/3,q=bordes[0].inicio
  const polo=insertar(datos,q.a,q.b,q.t,[x,y,fondo],[0,0,-1])
  for(const q of cortes.values()){
    q.anillos=[q.globo]
    for(let j=1;j<7;j++){
      const lat=Math.PI*j/14,c=Math.cos(lat),s=Math.sin(lat)
      const [u,v,d]=q.p,xyz=[mezclar(x,u,c),mezclar(y,v,c),mezclar(d,fondo,s)]
      const normal=normalizar([(u-x)*c/rx,(v-y)*c/ry,-s])
      q.anillos.push(insertar(datos,q.a,q.b,q.t,xyz,normal))
    }
  }
  for(const {inicio:a,fin:b} of bordes){
    const u=a.anillos,v=b.anillos
    for(let j=0;j<6;j++)caras.push(u[j],u[j+1],v[j],v[j],u[j+1],v[j+1])
    caras.push(u[6],polo,v[6])
  }
  return {caras,posterior:{first:primero,count:p.length/3-primero,pole:[x,y,fondo],radii:[rx,ry,(z-fondo)/2]}}
}

// Campo de obstáculos en la dirección +Z. Un casquete ajustado al relieve
// aporta curvatura donde falta señal. Las cotas del mapa tienen prioridad.
function envolvente(pos,tri,{x,y,z,w,h,rx,ry,shell,apoyo}){
  const span=2.4*Math.max(rx,ry),n=192
  const v=project({pos,tri},{cx:x,top:y+span/2,span,cols:n,rows:n})
  const indice=(a,b)=>Math.round(n/2+a*w*v.px)+n*Math.round(n/2-b*w*v.px)
  const altura=(a,b)=>(v.z[indice(a,b)]-z)/w
  const ajuste=orbita((a,b)=>altura(a,b*h/w),h,w)
  // Envolvente suavizada por dilatación parabólica separable, en unidades
  // del propio ojo. Un muestreo al vecino más próximo imprimiría escalones
  // de la proyección en la superficie curva al abrir y cerrar.
  const crudo=Float64Array.from(v.z,d=>(d-z)/w),px=v.px*w
  const costo=9/(px*px)
  let d=crudo
  for(const salto of [1,n]){
    const q=d.slice()
    for(let i=n*14;i<d.length-14*n;i++)for(let k=1;k<=13;k++)
      q[i]=Math.max(q[i],Math.max(d[i-salto*k],d[i+salto*k])-costo*k*k)
    d=q
  }
  for(let i=0;i<d.length;i++){
    const a=(i%n-n/2)/px,b=(n/2-Math.floor(i/n))/px,c=ajuste.evaluar(a,b*w/h)
    d[i]=Number.isFinite(d[i])?Math.max(d[i],Math.min(c,d[i]+.095)):c
  }
  for(let j=0;j<4;j++)for(const salto of [1,n]){
    const q=d.slice()
    for(let i=n*2;i<d.length-2*n;i++)q[i]=(d[i-salto*2]+2*d[i-salto]+3*d[i]+2*d[i+salto]+d[i+salto*2])/9
    d=q
  }
  function leer(datos,a,b){
    const x=n/2+a*px,y=n/2-b*px,k=Math.floor(x)+n*Math.floor(y)
    const c=x-Math.floor(x),s=y-Math.floor(y)
    return mezclar(mezclar(datos[k],datos[k+1],c),mezclar(datos[k+n],datos[k+n+1],c),s)
  }
  // En discos oculares delgados el salto entre córnea y piel puede
  // quedar entre dos filas. Usar también el plano ajustado a la córnea
  // como cota en la zona de transición hasta la piel.
  const reserva=shell&&apoyo&&!apoyo.envolvente&&ajuste.datos.confianza>.60
  const superficie=(a,b)=>{
    const plano=leer(d,a,b)
    if(!reserva)return plano
    return Math.max(plano,ajuste.evaluar(a,b*w/h))
  }
  const obstaculo=(a,b)=>{
    const p=leer(crudo,a,b)
    const piso=Number.isFinite(p)?p:-Infinity
    return reserva?Math.max(piso,ajuste.evaluar(a,b*w/h)):piso
  }
  return {obstaculo,superficie,fit:ajuste.datos}
}

// Red regular de meridianos por delante del recorte irregular. Emparejar
// abscisas evita que el borde de un párpado pase entre dos del contrario.
// En la raíz, coser ambos contornos en orden angular sin añadir una lámina.
function unir(caras,bordes,columna){
  const costura=bordes.findIndex((b,i)=>b.inicio!==bordes[(i+bordes.length-1)%bordes.length].fin)
  if(costura>0)bordes.push(...bordes.splice(0,costura))
  const N=120,paso=tau/N
  const costuras=[]
  for(let i=0;i<bordes.length;i++){
    const b=bordes[i]
    if(!i||b.inicio!==bordes[i-1].fin)costuras.push(-b.inicio.angulo)
  }
  for(let i=0;i<bordes.length;){
    let fin=i+1
    while(fin<bordes.length&&bordes[fin-1].fin===bordes[fin].inicio)fin++
    const grupo=bordes.slice(i,fin)
    const inicio=grupo[0].inicio.angulo,cerrado=grupo.at(-1).fin===grupo[0].inicio
    const vueltas=[inicio]
    for(const b of grupo)vueltas.push(vueltas.at(-1)+b.largo)
    const angulos=[inicio]
    for(let k=Math.ceil(inicio/paso);k*paso<vueltas.at(-1)-.0002;k++)
      if(k*paso>inicio+.0002)angulos.push(k*paso)
    for(let theta of costuras){
      while(theta<inicio)theta+=tau
      if(theta<vueltas.at(-1)-.0002&&angulos.every(a=>Math.abs(a-theta)>.0002))angulos.push(theta)
    }
    angulos.sort((a,b)=>a-b)
    angulos.push(vueltas.at(-1))
    const filas=[]
    let j=0
    for(const theta of angulos){
      while(j+1<grupo.length&&vueltas[j+1]<theta)j++
      if(cerrado&&theta===angulos.at(-1))filas.push(filas[0])
      else filas.push(columna(grupo[j],theta,(theta-vueltas[j])/grupo[j].largo))
    }
    let a=0,b=0
    const ancla=q=>q.collar??q.piel
    const anclas=grupo.map(b=>ancla(b.inicio)).concat(ancla(grupo.at(-1).fin))
    while(a<anclas.length-1||b<filas.length-1){
      const exterior=b===filas.length-1||a<anclas.length-1&&vueltas[a]+vueltas[a+1]<angulos[b]+angulos[b+1]
      if(exterior){caras.push(anclas[a],anclas[a+1],filas[b][0]);a++}
      else{caras.push(anclas[a],filas[b+1][0],filas[b][0]);b++}
    }
    for(let k=1;k<filas.length;k++){
      const u=filas[k-1],v=filas[k]
      for(let j=1;j<capas;j++)caras.push(u[j-1],v[j-1],u[j],u[j],v[j-1],v[j])
    }
    i=fin
  }
}

function tejer(datos,caras,bordes,o,campo){
  const {x,y,z,w,h,rx,ry}=o,p=datos.POSITION.a
  const inicial=p.length/3,mov=new Map(),arco=new Map()
  let pendiente=0,alturaMax=0
  // Extensión armónica del color de piel desde el perímetro. Evaluarla en
  // el destino cerrado evita alargar una mancha de un solo vértice hasta
  // la línea central. Los UV originales siguen en su isla correspondiente.
  const color=datos.COLOR_0,muestras=[]
  if(color){
    for(const {inicio:q,largo} of bordes)muestras.push({
      x:Math.cos(q.angulo),y:Math.sin(q.angulo),largo,id:q.piel*color.d})
  }
  // Una misma circunferencia de muestreo puede alternar entre el borde
  // orbital y el fondo de la cara. Preservar el color exacto en la raíz y
  // amortiguar la discontinuidad de material hacia la sutura.
  const dominante=color&&o.apoyo?[0,1,2].map(k=>muestras.map(m=>color.a[m.id+k])
    .sort((a,b)=>a-b)[Math.floor(muestras.length/2)]):null
  function matizar(id,u,v,r,tinte){
    const a=color.a,i=id*color.d
    let suma=0,R=0,G=0,B=0
    for(const m of muestras){
      const peso=m.largo/Math.max(.00001,(u-m.x)**2+(v-m.y)**2)
      suma+=peso
      R+=a[m.id]*peso;G+=a[m.id+1]*peso;B+=a[m.id+2]*peso
    }
    const f=.84*suave(.03,.94,r)
    a[i]=mezclar(a[i],tinte*R/suma,f)
    a[i+1]=mezclar(a[i+1],tinte*G/suma,f)
    a[i+2]=mezclar(a[i+2],tinte*B/suma,f)
    if(dominante)for(let k=0;k<3;k++)a[i+k]=mezclar(a[i+k],tinte*dominante[k],.95*suave(0,.35,r))
  }
  // En globos separados la pared de la cuenca puede ascender casi en
  // vertical bajo la primera banda. Respetar su pendiente antes de entrar
  // hacia el iris. Cada segmento sigue usando los dos índices de piel del
  // corte, incluso cuando el atlas tiene una discontinuidad de UV.
  let espesorMax=0
  const alturas=bordes.map(b=>b.inicio.p[2])
  // Una incisión oblicua tiene el mismo problema que una pared de cuenca
  // vertical. Reservar un reborde solidario antes de girar hacia el iris.
  const oblicua=Math.max(...alturas)-Math.min(...alturas)>.6*w
  const resguardo=o.frontal?.031:oblicua&&!o.separado?.018:0
  if(!o.apoyo?.envolvente&&(o.separado||oblicua)){
    function collar(q){
      if(q.collar!==undefined)return q.collar
      const [a,b,d]=q.p,u=(a-x)/w,v=(b-y)/w
      const altura=o.separado?Math.max(d+.022*w,z+w*(campo.superficie(u,v)+.026)):d+.022*w
      espesorMax=Math.max(espesorMax,(altura-d)/w)
      q.collar=insertar(datos,q.piel,q.piel,0,[a,b,altura])
      return q.collar
    }
    for(const {inicio:a,fin:b} of bordes){
      const i=collar(a),j=collar(b)
      caras.push(a.piel,b.piel,i,i,b.piel,j)
    }
  }
  // Una curva cuadrática en profundidad permite resbalar sobre la córnea
  // sin comprimir el iris. Resolver la menor corrección positiva por nodo.
  function columna(b,theta,fraccion){
    const {inicio:a,fin:f}=b,t=limitar(fraccion,0,1)
    const fila=[],c=Math.cos(theta),s=Math.sin(theta)
    const ancla=mezclar(a.p[2],f.p[2],t),margen=(ancla-z)/w
    for(let j=1;j<=capas;j++){
      const r=(j-1)/(capas-1),radio=.952-(o.apoyo?(o.apoyo.envolvente?.044:o.apoyo.compacto?.084:.132):.193)*r
      const u=c*rx*radio/w,v=s*ry*radio/w
      const sutura=-.087*h/w*(1-c*c)
      const dy=(sutura-v)*r,base=.6+.4*suave(0,.24,r)
      const grosor=(o.separado?.036:.023)+.019*Math.sin(r*Math.PI)**2+.014*Math.exp(-(((r-.92)/.065)**2))
      const nivel=d=>{
        const piel=mezclar(margen,campo.superficie(u,d)+grosor,base)
        const piso=campo.obstaculo(u,d)+.018
        // En escorzo, el margen en Z se proyecta en una distancia normal
        // menor. Evitar que una cuerda pase por detrás de la cara inclinada.
        return Math.max(piso,piel)+resguardo
      }
      const z0=nivel(v),z1=nivel(v+dy)
      let elevacion=-.25*campo.fit.coeficientes[4]*(dy*w/h)**2
      for(let k=1;k<16;k++){
        const a=k/16,q=campo.obstaculo(u,v+dy*a)+.017+resguardo
        elevacion=Math.max(elevacion,(q-mezclar(z0,z1,a))/(4*a*(1-a)))
      }
      if(elevacion>.37){pendiente++;elevacion=.37}
      alturaMax=Math.max(alturaMax,elevacion)
      const xyz=[x+u*w,y+v*w,z+z0*w],e=.012
      const norm=normalizar([campo.superficie(u-e,v)-campo.superficie(u+e,v),
        campo.superficie(u,v-e)-campo.superficie(u,v+e),2*e])
      const tinte=1-.56*suave(.88,1,r)
      const id=insertar(datos,a.piel,f.piel,t,xyz,norm,tinte)
      if(color)matizar(id,u*w/rx,(v+dy)*w/ry,r,tinte)
      // Transportar una banda estrecha de textura local con continuidad
      // exacta en la raíz y sin extrapolar UV a otro islote del atlas.
      if(datos.TEXCOORD_0&&!o.apoyo&&!o.material){
        const v=datos.TEXCOORD_0.a
        for(let k=0;k<2;k++){
          const grad=q=>{
            const radio=i=>Math.hypot((p[i*3]-x)/rx,(p[i*3+1]-y)/ry)
            const otro=radio(q.a)>radio(q.b)?q.a:q.b
            const g=v[otro*2+k]-v[q.piel*2+k]
            return limitar(g,-.002,.002)
          }
          v[2*id+k]+=r*mezclar(grad(a),grad(f),t)
        }
      }
      fila.push(id)
      // Restar después del redondeo de la posición, como hará el lector
      // de glTF. Así la sutura coincide también en cabezas trasladadas.
      const destinoY=r===1?y+sutura*w:y+(v+dy)*w
      mov.set(id,[0,Math.fround(destinoY)-Math.fround(xyz[1]),Math.fround(z+z1*w)-Math.fround(xyz[2])])
      if(elevacion>0)arco.set(id,[0,0,w*elevacion])
    }
    return fila
  }
  unir(caras,bordes,columna)
  o.apoyo?.extender(insertar,caras)
  const primero=o.apoyo?inicial-bordes.length:inicial
  return {mov,arco,info:{first:primero,count:p.length/3-primero,layers:capas,collarHeightRatio:espesorMax,
    maxArc:alturaMax*w,unresolved:pendiente,anchors:bordes.length}}
}

export function reconstruirOjos(datos,indices,eyes,mouths,limite,mapa=null,retrato=false,{radioOcular=1,margenOcular=0,rescate=false}={}){
  const oclusores=new Set()
  const pos=datos.POSITION.a,base=pos.length/3
  const grupos=new Map()
  const ojos=eyes.map(o=>{
    const angulo=o.evidence?.lateral&&Number.isFinite(o.evidence.yaw)?limitar(o.evidence.yaw,-90,90):
      ['contraste lateral','órbita en varias vistas'].includes(o.evidence?.semantic)?ejeDeApoyo(pos,indices,o,marco):0
    // Segundo encuadre si un pliegue o cornamenta sesga la normal.
    // Reorientar únicamente ante exposición de superficie. Un gesto dudoso
    // sin exposición puede seguir el marco frontal de la piel.
    const estrecho=retrato&&o.evidence?.semantic==='iris'&&radioOcular>1&&margenOcular>.01&&!!recorteSuperior(pos,indices,base,{x:o.center[0],y:o.center[1],z:o.center[2],w:o.width,h:o.height})
    const yaw=estrecho?Math.sign(o.center[0])*15:radioOcular!==1&&Math.abs(angulo)>42?angulo*(radioOcular<1?.70:.82):angulo
    const inclinacion=estrecho?(radioOcular<1.17?24:32):0
    const eje=marco(yaw,inclinacion)
    if(!grupos.has(yaw))grupos.set(yaw,componentes(yaw?eje.rotar(pos,3):pos,indices,datos))
    const esfera=medir({...o,center:eje.local(o.center)},grupos.get(yaw))
    if(esfera.preserved)esfera.preserved.center=eje.global(esfera.preserved.center)
    return {...esfera,eje,center:o.center,semantic:o.evidence?.semantic,shell:o.evidence?.shell,completo:o.evidence?.completo,
      frontal:!!o.evidence?.frontalFit,fijo:o.covered||o.evidence?.semantic==='closed'}
  })
  // Dos órbitas próximas pueden compartir piel sin compartir tejido móvil.
  // Reducir el margen lateral, nunca el tamaño medido del iris.
  for(let i=0;i<ojos.length;i++)for(let j=i+1;j<ojos.length;j++){
    const a=ojos[i],b=ojos[j],d=Math.abs(a.x-b.x)
    if(a.fijo||b.fijo||a.eje.yaw!==b.eje.yaw)continue
    if(Math.abs(a.y-b.y)>a.ry+b.ry||d>=a.rx+b.rx||d<.59*(a.w+b.w))continue
    const s=.986*d/(a.rx+b.rx)
    a.rx=Math.max(.56*a.w,a.rx*s)
    b.rx=Math.max(.56*b.w,b.rx*s)
  }
  // Reservar márgenes comunes también para pares diagonales. Si ni la
  // elipse ajustada cabe, se conserva el rechazo de órbitas superpuestas.
  for(let i=0;i<ojos.length;i++)for(let j=i+1;j<ojos.length;j++){
    const a=ojos[i],b=ojos[j]
    if(a.fijo||b.fijo||a.eje.yaw!==b.eje.yaw||Math.abs(a.z-b.z)>=.55*(a.w+b.w))continue
    const d=Math.hypot((a.x-b.x)/(a.rx+b.rx),(a.y-b.y)/(a.ry+b.ry))
    if(d>=.998)continue
    for(const o of [a,b]){
      o.rx=Math.max(.578*o.w,o.rx*d*.984)
      o.ry=Math.max(.578*o.h,o.ry*d*.984)
      o.ajustado=true
    }
  }
  const salidas=[]
  let tri=indices
  for(const [i,o] of ojos.entries()){
    const {x,y,z,w,rx,ry}=o
    const {yaw,local}=o.eje
    const fallo=reason=>salidas.push({info:{mode:'unresolved',yaw,reason},mov:new Map(),arco:new Map()})
    if(o.fijo){fallo(o.semantic==='closed'?'Ojo cerrado en origen, se conserva su trazo':'Ojo cubierto en origen');continue}
    if(o.h>w*2||o.h<w*.08){fallo('Proporciones orbitales ambiguas');continue}
    if(ojos.some((v,j)=>{
      if(i===j)return false
      const [u,t,d]=local(v.center)
      return Math.hypot((x-u)/(rx+v.rx),(y-t)/(ry+v.ry))<.998&&Math.abs(z-d)<.55*(w+v.w)
    })){
      fallo('Órbitas superpuestas');continue
    }
    if(mouths.some(m=>{
      const [u,t,d]=local(m.center)
      return Math.hypot(Math.max(0,Math.abs(u-x)-.5*m.width)/rx,
        (Math.abs(t-y)-Math.abs(m.curve||0))/ry)<1.02&&Math.abs(d-z)<.84*w
    })){
      fallo('Conflicto entre órbita y costura oral');continue
    }
    const {datos:zona,finalizar}=o.eje.preparar(datos)
    const diagnostico=[]
    const lente=medirLente(zona.POSITION.a,tri,base,grupos.get(yaw),o)
    const intentarPanel=lente=>{
      if(!lente||pos.length/3+2500>limite||ojos.some((v,j)=>{
      if(i===j)return false
      const [u,t,d]=local(v.center)
      return Math.hypot((lente.x-u)/(lente.rx+v.rx),(lente.y-t)/(lente.ry+v.ry))<1&&Math.abs(z-d)<.55*(lente.w+v.w)
      }))return false
      if(zona.TEXCOORD_0&&!zona.COLOR_0){
        datos.COLOR_0=zona.COLOR_0={a:Array(pos.length).fill(1),d:3,tipo:'VEC3',Clase:Float32Array}
      }
      if(radioOcular!==1&&!lente.recorte){
        // Una córnea separada no debe arrastrar piel de la mejilla al cambiar
        // de escala. Estirar primero los márgenes superior e inferior.
        const lateral=lente.preserved&&radioOcular>1?Math.sqrt(radioOcular):radioOcular
        lente={...lente,w:lente.w*lateral,h:lente.h*radioOcular}
      }
      // Un oclusor superior limita el crecimiento vertical. Extender
      // sólo por debajo de la pupila y conservar los rayos del borde.
      const inferior=lente.recorte&&radioOcular>1.17?.86:.585
      const panel=cerrarLente(zona,tri,base,{...lente,inferior,inclinacion:o.eje.inclinacion,margenOcular,alivio:rescate&&!!lente.continua&&!lente.recorte,rescate:rescate&&(!!lente.preserved||lente.continua&&!lente.recorte)&&pos.length/3+2700<=limite,envolvente:Math.abs(yaw)>40&&margenOcular>=.024,diagnostico},mapa,insertar)
      if(panel){
        const {caras,anclados,...tejido}=panel
        Object.assign(o,lente,{apoyo:{anclados}})
        if(tejido.info.union?.fijados){
          for(const k of tejido.info.union.fijados)oclusores.add(k)
          tejido.info.union.fijados=tejido.info.union.fijados.length
        }
        if(rescate&&lente.continua&&lente.irregular&&lente.aislado&&tejido.info.union?.completa){
          // Las islas irregulares conservan su forma. Si solo se protege
          // el borde y se flexiona la pupila se pierde volumen al parpadear.
          let fijos=0
          for(let k=0;k<base;k++)if(lente.aislado(k)){oclusores.add(k);anclados.add(k);fijos++}
          tejido.info.union.rigidos=fijos
        }
        finalizar(tejido)
        if(tejido.info.preserved)tejido.info.preserved.center=o.eje.global(tejido.info.preserved.center)
        tejido.info.yaw=yaw
        if(o.eje.inclinacion)tejido.info.inclinacion=o.eje.inclinacion
        if(diagnostico.length)tejido.info.intentos=diagnostico
        salidas.push(tejido)
        tri=caras
        return true
      }
      return false
    }
    if(intentarPanel(lente))continue
    if(retrato&&o.semantic==='órbita en varias vistas'){
      const volumen=globoIrregular(zona.POSITION.a,tri,base,grupos.get(yaw),o)
      if(!volumen)diagnostico.push({motivo:'sin soporte volumétrico'})
      if(intentarPanel(volumen))continue
      // Si una isla no sostiene un párpado separado, usar sus dimensiones
      // para el intento de piel continua. Exigir área y profundidad reales
      // en todos los puntos y conservar la prueba de esclerótica completa.
      if(volumen){
        const piel={...volumen,continua:true,preserved:undefined}
        if([1,.96,.91].some(s=>intentarPanel({...piel,w:piel.w*s,h:piel.h*s})))continue
      }
    }
    if(retrato&&o.separado&&o.semantic==='órbita en varias vistas'&&!lente&&intentarPanel({...o,rx:.55*o.w,ry:.562*o.h,
      pendiente:0,continua:true,preserved:undefined}))continue
    if(retrato&&!o.separado&&intentarPanel({...o,rx:.608*o.w,ry:.625*o.h,
      pendiente:0,continua:true,adaptada:true,preserved:undefined}))continue
    if(retrato&&!o.separado&&o.semantic==='iris'){
      const recorte=recorteSuperior(zona.POSITION.a,tri,base,o)
      if(recorte){
        for(const k of recorte.superpuestos)oclusores.add(k)
        const q={...o,rx:.61*o.w,ry:.63*o.h,pendiente:0,continua:true,preserved:undefined,recorte}
        if(intentarPanel({...q,adaptada:true})||intentarPanel(q))continue
      }
    }
    const especial=o.esfera&&apoyoOrbital(zona,tri,base,o,true)
    const corte=!especial&&!o.ajustado&&perimetro(zona.POSITION.a,tri,base,o)
    if(!corte){
      const apoyo=especial||apoyoOrbital(zona,tri,base,o)
      if(!apoyo){
        // Una sola superficie texturizada puede tener muy pocos polígonos
        // para incidir. Exigir soporte por meridianos, donante y profundidad.
        if(o.semantic!=='closed'&&intentarPanel({...o,rx:.55*o.w,ry:.562*o.h,
          pendiente:0,continua:true,preserved:undefined}))continue
          // Si el arco inicial queda sin apoyo, comprueba meridianos más estrechos
          // con exactamente las mismas pruebas de profundidad y de intersección.
          if(retrato&&!o.separado&&[.94,.88,.82].some(s=>intentarPanel({...o,w:o.w*s,h:o.h*s,rx:.608*o.w*s,ry:.625*o.h*s,
             pendiente:0,continua:true,adaptada:true,preserved:undefined})))continue
          fallo('Falta una única frontera orbital continua y no hay apoyo suficiente por rayos')
        continue
      }
      Object.assign(o,{apoyo,rx:apoyo.rx,ry:apoyo.ry,separado:true})
    }
    const reserva=o.apoyo?.info.rays>120?4400:o.apoyo?.envolvente?3500:3000
    if(pos.length/3+72*(corte?corte.cortes.size:0)+reserva>limite){fallo('Presupuesto de vértices orbitales');continue}
    const campo=envolvente(zona.POSITION.a,tri,o)
    if(campo.fit.muestras<32){fallo('Globo sin profundidad medible');continue}
    const donante=o.apoyo||o.semantic==='orbitaContextual'||o.semantic==='órbita en varias vistas'
    if(donante&&zona.TEXCOORD_0&&!zona.COLOR_0){
      datos.COLOR_0=zona.COLOR_0={a:Array(pos.length).fill(1),d:3,tipo:'VEC3',Clase:Float32Array}
    }
    if(donante||zona.COLOR_0&&!mapa&&['sclera','iris'].includes(o.semantic))
      o.material=epidermis(zona,tri,base,o,mapa)
    const {caras,posterior}=corte?incidir(zona,tri,corte,o):{caras:Array.from(tri),posterior:null}
    const bordes=corte?corte.bordes:o.apoyo.fijar(insertar)
    if(o.material){
      if(o.apoyo){
        Object.assign(o.apoyo.info,{material:o.material.info})
        if(o.material.info.anchor)o.apoyo.info.uv='exterior-anchor'
      }
      for(const q of new Set(bordes.flatMap(b=>[b.inicio,b.fin]))){
        // El donante no debe cruzar el atlas en una cara del original.
        // Mantener los UV de la incisión y duplicar sólo su lado móvil.
        if(!o.apoyo&&o.material.info.anchor)q.piel=insertar(zona,q.piel,q.piel,0,q.p)
        o.material.aplicar(q.piel,q.angulo)
      }
    }
    const tejido=tejer(zona,caras,bordes,o,campo)
    finalizar(tejido,posterior)
    const mode=o.apoyo?'projected-tissue':o.separado?'rigid-parts':o.semantic==='drawn'?'drawn-cornea':'native-cornea'
    Object.assign(tejido.info,{mode,yaw,preserved:o.preserved,posterior,fit:campo.fit,support:o.apoyo?.info,
      material:o.material?.info})
    salidas.push(tejido)
    if(diagnostico.length)tejido.info.intentos=diagnostico
    tri=caras
  }
  function libertad(i,v,boca){
    if(i>=base)return 0
    let k=1
    for(const [j,o] of ojos.entries()){
      if(!salidas[j].mov.size)continue
      if(o.aislado(i)||o.apoyo?.anclados?.has(i))return 0
      const t=o.eje.yaw?o.eje.local(v):v
      if(Math.abs(t[2]-o.z)>o.w*1.15)continue
      // Una apertura radial grande puede empujar la piel desde fuera de
      // la órbita hasta atravesar la raíz. Dimensionar la banda de frenado
      // según el recorrido máximo, también en la cara lateral de la cabeza.
      const radio=Math.hypot((t[0]-o.x)/o.rx,(t[1]-o.y)/o.ry)
      const margen=boca?.kind==='radial'?Math.max(.26,.57*boca.width/Math.min(o.rx,o.ry)):.26
      const raiz=o.apoyo?.compacto?1.69:1.02
      k=Math.min(k,suave(raiz,raiz+margen,radio))
    }
    return k
  }
  return {tri,salidas,libertad,oclusores}
}
