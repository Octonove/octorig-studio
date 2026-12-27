// SPDX-License-Identifier: MIT
// Párpados independientes para ojos con iris original. Las coordenadas de
// muestreo se expresan en anchos y altos completos de la órbita.
import {orbita} from './face-reconstruct.js'
import {geometry,project} from './face-view.js'
import {suave} from './face-voice.js'
import {resolverContacto} from './lid-contact.js'

const acotar=(v,a,b)=>Math.max(a,Math.min(v,b))
function mediana(a){
  a.sort((x,y)=>x-y)
  return a[Math.floor(a.length/2)]
}
const lineal=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4

// Buscar el tono dominante de los pómulos y las sienes. Una muestra aislada
// puede caer sobre el blanco del ojo, una pestaña o una prenda.
function colorPiel(muestras){
  const distancia=(a,b)=>a.reduce((s,c,k)=>s+(c-b[k])**2,0)
  let base=[.7,.5,.4],mejor=-1
  for(const a of muestras){
    const max=Math.max(...a),min=Math.min(...a)
    const peso=.28+.72*suave(.04,.18,max-min)
    const votos=muestras.reduce((s,b)=>s+Math.max(0,1-distancia(a,b)/.052),0)
    const calidad=votos*peso*(.08+.92*suave(.1,.55,max))
    if(calidad>mejor){base=a;mejor=calidad}
  }
  const grupo=muestras.filter(a=>distancia(a,base)<.035)
  return base.map((v,k)=>lineal(grupo.length?mediana(grupo.map(a=>a[k])):v))
}

const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
const mezcla=(a,b,t)=>a.map((c,k)=>c+t*(b[k]-c))

function medir(geo,perfil,lado,region){
  const {eye:[x,oy,oz],mouth:[mx],eyeWidth,eyeHeight}=perfil
  const valido=vector(region?.center,3)&&region.width>0&&region.height>0&&
    Number.isFinite(region.width)&&Number.isFinite(region.height)
  const [cx,y,z]=valido?region.center:[mx+lado*(x-mx),oy,oz]
  const w=valido?region.width:eyeWidth,h=valido?region.height:eyeHeight
  const span=2.2*Math.max(w,h)
  const vista=project(geo,{cx,top:y+span/2,span,cols:220,rows:220})
  const pixel=(u,v)=>Math.round(110+u*w*vista.px)+220*Math.round(110-v*h*vista.px)
  const muestras=[]
  function color(u,v){
    const i=pixel(u,v)
    if(!Number.isFinite(vista.z[i]))return null
    return [0,1,2].map(k=>vista.rgb[i*3+k]/255)
  }
  function tomar(u,v){
    const c=color(u,v)
    if(c)muestras.push(c)
  }
  for(let i=-5;i<=5;i++){
    if(perfil.mode!=='mask')for(const v of [-.7,-.8,-.91])tomar(i*.08,v)
    for(const u of [-.68,-.6,.64,.73])tomar(lado*u,i*.08-.09)
  }
  // El relieve central permite conservar cejas y accesorios salientes
  // por delante del cierre. Se suaviza a escala de la órbita, no del mundo.
  function fondo(u,v){
    const d=(vista.z[pixel(u,v)]-z)/w
    return Number.isFinite(d)?d:-1
  }
  // Ambas curvas están muestreadas de izquierda a derecha, incluso en
  // el ojo negativo. El margen desaparece en los dos cantos.
  function limites(u,t){
    const arco=Math.sqrt(Math.max(0,1-Math.abs(t)**2.4))
    function leer(curva,signo){
      if(!valido||!vector(curva,17))return signo*(signo>0?.65:.603)*arco
      const s=acotar((u+.5)*16,0,16),i=Math.min(15,Math.floor(s))
      const altura=(curva[i]+(curva[i+1]-curva[i])*(s-i)-y)/h
      const ajuste=(acotar(altura,-.72,.72)+signo*.084)*suave(1,.86,Math.abs(t))
      return ajuste*.72+signo*.28*.64*arco
    }
    const alto=leer(region?.upper,1),bajo=leer(region?.lower,-1)
    const medio=(alto+bajo)/2,radio=Math.max((alto-bajo)/2,.16*arco)
    return {arco,alto:medio+radio,bajo:medio-radio}
  }
  const piel=vector(region?.skin,3)&&region.skin.every(c=>c>=0&&c<=1)?region.skin:null
  const rx=Math.min(.59*w,.985*Math.abs(cx-mx))||.59*w
  // Profundidad del frente de la malla, en anchos de ojo.
  function superficie(u,v,techo){
    const x=110+u*w*vista.px,y=110-v*h*vista.px
    const a=Math.floor(x),b=Math.floor(y),k=b*220+a
    // El máximo de la celda cubre picos de relieve entre dos nodos de
    // la rejilla, sin elevar el párpado hasta un accesorio saliente.
    const d=vista.z
    let cota=-Infinity,oculta=false
    for(const n of [k,k+1,k+220,k+221]){
      const profundidad=(d[n]-z)/w
      if(profundidad<=techo)cota=Math.max(cota,profundidad)
      else if(Number.isFinite(profundidad))oculta=true
    }
    return cota===-Infinity&&oculta?Infinity:cota
  }
  return {cx,y,z,w,h,rx,fondo,muestras,color,limites,piel,lado,superficie:valido?superficie:null}
}

// Recuperar el delineado y la sombra que lo acompaña. Exigir continuidad
// entre columnas evita extender el color de un iris o un reflejo aislado.
function maquillaje(tiras,color,tono){
  const linea=[],sombra=[]
  const oscuro=Math.max(...tono)*.18
  for(const {u,borde} of tiras){
    if(Math.abs(u)>.4)continue
    const franja=[-.15,-.1,-.05,0,.05,.1,.15].map(d=>color(u,borde+d)?.map(lineal))
    const i=franja.findIndex(c=>c&&Math.max(...c)<oscuro)
    if(i<0)continue
    linea.push(franja[i])
    // Solo trasladar tonos saturados distintos de la piel y situados
    // por encima de la pestaña. La ceja y la esclerótica quedan fuera.
    const pigmento=franja.slice(Math.max(3,i+1)).find(c=>c&&
      Math.max(...c)-Math.min(...c)>.19&&c.some((v,k)=>v>tono[k]+.12)&&
      c.some((v,k)=>v<tono[k]-.12))
    if(pigmento)sombra.push(pigmento)
  }
  const centro=a=>[0,1,2].map(k=>mediana(a.map(c=>c[k])))
  return {
    tinta:linea.length>=9?centro(linea):tono.map(c=>c*.008),
    ancho:linea.length>=9?2.45:1.55,
    sombra:sombra.length>=6?centro(sombra):null
  }
}

export function crearParpados(perfil,origen,rejilla,anadir,local){
  const regiones=Array.isArray(perfil.regions?.eyes)?perfil.regions.eyes:[]
  const lados=[-1,1].map(lado=>({lado,region:regiones.find(o=>o?.side===lado)}))
  const covered=lados.filter(o=>o.region?.covered===true).map(o=>o.lado)
  const informe={method:'rejilla',integrated:false,width:0,height:0,vertices:0,triangles:0,eyes:[],covered}
  if(regiones.length)informe.contact=[]
  if(covered.length===2)return informe
  const geo=Buffer.isBuffer(origen)?geometry(origen):origen
  const ojos=lados.filter(o=>!covered.includes(o.lado)).map(o=>medir(geo,perfil,o.lado,o.region))
  const piel=colorPiel(ojos.flatMap(o=>o.muestras))
  const factor=geo.doc?.materials?.[geo.p?.material]?.pbrMetallicRoughness?.baseColorFactor
  const material=rgb=>rgb.map((c,k)=>c*(factor?.[k]??1))
  const columnas=48,filas=16
  for(const {cx,y,z,w,h,rx,fondo,color,limites,piel:localPiel,lado,superficie} of ojos){
    const tono=localPiel??(geo.map||geo.color?piel:[1,1,1])
    informe.width=Math.max(informe.width,2*rx)
    informe.vertices+=2*(columnas+1)*(filas+1)
    informe.triangles+=4*columnas*filas
    const centro=[]
    for(let i=0;i<=columnas;i++){
      const u=(2*i/columnas-1)*rx/w,prof=[]
      for(let j=-2;j<=2;j++)for(const v of [-.21,-.15,-.09,-.03,.03])prof.push(fondo(u+j*.017,v))
      centro.push(mediana(prof))
    }
    // Extrapolar la pendiente lateral. En la sien el contorno del globo
    // puede terminar antes de que termine el pliegue de piel.
    for(const dir of [-1,1]){
      for(let i=columnas/2+dir;i>=0&&i<=columnas;i+=dir){
        const vecino=centro[i-dir]
        centro[i]=acotar(centro[i],vecino-.045,vecino+.039)
      }
    }
    const central=i=>centro[acotar(i,0,columnas)]
    const eje=centro.map((p,i)=>(central(i-3)+2*central(i-2)+3*central(i-1)+4*p+3*central(i+1)+2*central(i+2)+central(i+3))/16)
    const ajuste=orbita(fondo,h,w)
    informe.eyes.push({x:cx,y,z:z+eje[columnas/2]*w,orbita:ajuste.datos})
    const pares=[]
    for(const signo of [-1,1]){
      const tiras=eje.map((base,i)=>{
        const t=2*i/columnas-1,u=t*rx/w
        const {arco,alto,bajo}=limites(u,t)
        informe.height=Math.max(informe.height,(alto-bajo)*h)
        const union=acotar(-.19+.23*t*t,bajo+.16*(alto-bajo),alto-.16*(alto-bajo))
        const borde=signo>0?alto:bajo
        // La malla entera se pliega sobre una curva de área cero al abrir.
        // Durante el viaje debe franquear también la convexidad de la córnea.
        function relieve(v){
          const alturas=[]
          for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)alturas.push(fondo(u+j*.015,v+k*.018))
          alturas.sort((a,b)=>a-b)
          // Mantener la cota superior por encima de los reflejos en relieve
          // sin seguir salientes abruptos (monturas, cejas o viseras).
          const dato=alturas[18]
          const d=dato+ajuste.datos.confianza*acotar(ajuste.evaluar(u,v)-dato,-.018,.032)
          return acotar(d,base-.58*v*v-.006,base+.065+.23*Math.abs(v))
        }
        let origen=relieve(borde)+.006
        if(!superficie){
          const contacto=relieve(union)+.054
          for(const a of [.22,.48,.72]){
            const v=borde+a*(union-borde)
            origen=Math.max(origen,(relieve(v)+.02-contacto*a)/(1-a))
          }
        }
        const datos=[]
        for(let j=0;j<=filas;j++){
          const r=j/filas
          const v=union+(borde-union)*r-signo*.006*arco*(1-r)
          const margen=.058*(1-.55*t**4)*(1-.76*r*r)
          const d=superficie?relieve(v)+.012*(1-.56*r*r):
            relieve(v)+margen+(signo>0?.006:0)*(1-r)**3
          // Volumen del borde libre y pliegue tarsal. Ambos se
          // atenúan en los cantos y conservan la unión central.
          const bordeLibre=.014*Math.exp(-((r-.089)**2)/.011)
          const tarso=(signo>0?.012:.006)*Math.sin(Math.PI*r)**2
          datos.push({v,d:d+arco*(bordeLibre+tarso)})
        }
        // Fundir el perímetro con la piel contigua sin arrastrar el blanco
        // del ojo ni el iris hacia el interior del pliegue.
        const exterior=color(u,borde+signo*.025)?.map(lineal)??tono
        const distancia=Math.hypot(...tono.map((c,k)=>Math.sqrt(c)-Math.sqrt(exterior[k])))
        const afin=exterior.map((c,k)=>acotar(c,.65*tono[k],1.3*tono[k]+.004))
        const bordePiel=mezcla(tono,afin,suave(.28,.08,distancia))
        return {u,borde,origen,arco,datos,bordePiel}
      })
      const trazo=signo>0?maquillaje(tiras,color,tono):null
      // Quitar el dibujo del iris y los escalones de la proyección del
      // relieve. El margen conserva holgura al combinar parpadeo y mirada.
      for(let paso=0;paso<4;paso++){
        const promedio=tiras.map(({datos,origen},i)=>{
          const izq=tiras[Math.max(i-1,0)],der=tiras[Math.min(i+1,columnas)]
          const profundidad=datos.map(({d},j)=>{
            const ant=datos[Math.max(j-1,0)],sig=datos[Math.min(j+1,filas)]
            const vertical=j===0?2*d:ant.d+sig.d
            return (izq.datos[j].d+der.datos[j].d+vertical+2*d)/6
          })
          return {profundidad,origen:(izq.origen+der.origen+2*origen)/4}
        })
        for(const [i,tira] of tiras.entries()){
          tira.origen=promedio[i].origen
          for(const [j,dato] of tira.datos.entries())dato.d=promedio[i].profundidad[j]
        }
      }
      pares.push({signo,tiras,trazo})
    }
    if(superficie)informe.contact.push(resolverContacto(pares,eje,superficie,lado))
    for(const {signo,tiras,trazo} of pares){
      const punto=(i,j)=>{
        const {v,d}=tiras[i].datos[j]
        return [cx+rx*(2*i/columnas-1),y+h*v,z+w*d]
      }
      rejilla(columnas,filas,(s,a)=>{
        const i=Math.round(s*columnas),j=Math.round((signo>0?a:1-a)*filas)
        const {borde,origen,arco,bordePiel}=tiras[i],p=punto(i,j)
        // El remate queda enterrado. Su pendiente no forma parte de la
        // normal visible, que debe continuar la curvatura del globo.
        const r=j/filas,t=Math.abs(2*s-1)
        p[2]-=w*(.055*suave(.92,1,r)+.06*suave(.89,1,t))
        const q=[p[0],y+borde*h,z+origen*w]
        const delta=[]
        delta[6]=p.map((c,k)=>c-q[k])
        const izq=punto(Math.max(i-1,0),j),der=punto(Math.min(i+1,columnas),j)
        const abajo=punto(i,Math.max(j-1,0)),arriba=punto(i,Math.min(j+1,filas))
        const dy=(arriba[2]-abajo[2])/(arriba[1]-abajo[1]||h)
        const dx=(der[2]-izq[2]-dy*(der[1]-izq[1]))/(der[0]-izq[0])
        const sombra=1-(signo>0?.09:.04)*(1-r)**2
        let tinte=mezcla(tono,bordePiel,suave(.35,.91,Math.max(r,t))).map(c=>c*sombra)
        if(trazo){
          const fuerza=suave(0,.46,arco)
          if(trazo.sombra)tinte=mezcla(tinte,trazo.sombra,.92*fuerza*suave(.6,.15,r))
          tinte=mezcla(tinte,trazo.tinta,fuerza*suave(trazo.ancho,.65,j))
        }
        anadir(local(q),[-dx,-dy,1],material(tinte),delta)
      })
    }
  }
  return informe
}
