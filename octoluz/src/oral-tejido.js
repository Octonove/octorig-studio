// SPDX-License-Identifier: MIT
// Reconstrucción paramétrica en el marco craneal. La incisión es la única
// fuente de puntos de anclaje. No requiere nombres de huesos ni de especies.
import {equilibrar} from './maxilar.js'
import {suave} from './face-voice.js'
const nulo=[0,0,0]
const mezclar=(a,b,t)=>a.map((v,k)=>(1-t)*v+t*b[k])
const unidad=a=>{const n=Math.hypot(...a)||1;return a.map(v=>v/n)}
const potencia=(x,k)=>Math.sign(x)*Math.abs(x)**k

// Eje transversal estimado detrás del borde labial. En glTF dos formas
// representan el seno y la curvatura de la rotación hasta el ángulo máximo.
const anguloMaxilar=(m,apertura)=>(m.evidence?.semantic==='borde maxilar' ? .27 : .171)*apertura
export function mandibula(m,[x,y,z],apertura){
  const w=m.width,angulo=anguloMaxilar(m,apertura)
  // El eje sube hacia el cráneo en un hocico inclinado. Una articulación
  // a la altura de los labios proyecta la mandíbula fuera del perfil.
  const pendiente=Math.max(0,Math.min(1.35,m.evidence?.inclinacion||0))
  const p=y-m.center[1]-(.41+.68*pendiente)*w,q=z-m.center[2]+1.12*w
  function delta(t){
    const c=Math.cos(t)-1,s=Math.sin(t)
    return [0,c*p-s*q,s*p+c*q]
  }
  const fin=delta(angulo),mitad=delta(angulo*.5)
  return [fin,mitad.map((v,k)=>v-.5*fin[k])]
}

// Campo de mandíbula, bermellón y comisuras. El corte lleva signo propio
// incluso si los dos bordes coinciden en la posición de reposo.
export function labios(m,p,signo,apertura){
  const w=m.width,u=(p[0]-m.center[0])*2/w,a=Math.abs(u),z=(p[2]-m.center[2])/w
  const v=(p[1]-m.center[1]-(m.curve||0)*Math.min(u*u,1))/w
  const abajo=(signo??(v<0?-1:1))<0
  const local=(1-suave(.24,.51,Math.abs(z)))*(1-suave(.42,1,a))*(1-suave(.044,.27,Math.abs(v)))
  const fosa=suave(-1.06,-.32,z)*(1-suave(.26,.47,z))
  const inferior=suave(.015,.23,-v)
  const fuerza=abajo?fosa*(1-suave(.65,1.08,-v))*
    ((1-inferior)*(1-suave(m.evidence?.semantic==='borde maxilar' ? .53 : .37,1,a))+inferior*(1-suave(.62,1.86,a))):0
  const [giro,arco]=mandibula(m,p,apertura)
  const abrir=giro.map(t=>t*fuerza)
  const arcoCupidon=.012*Math.exp(-(((a-.24)/.16)**2))
  abrir[1]+=w*local*apertura*(abajo?-.025:.046+arcoCupidon)
  abrir[2]+=w*local*apertura*(abajo?.042:.014)
  const redondo=(1-suave(.19,.46,Math.abs(z)))*(1-suave(.72,1.43,a))*(1-suave(.08,.38,Math.abs(v)))
  // El fruncido puede anticiparse mientras la boca aún está sellada.
  // Acercar el tejido hacia la costura, dejando coincidir ambos bordes.
  return [abrir,[-u*w*redondo*.106,-w*redondo*.11*v,w*redondo*(.095-.033*a*a)],
    arco.map(t=>t*fuerza)]
}

export function coserFondo(bordes,perfil,ids,P,cx,w,tri){
  const alcance=new Map()
  for(const [[a],[b]] of bordes){
    const i=Math.min(P[3*a],P[3*b]),j=Math.max(P[3*a],P[3*b])
    alcance.set(i,Math.max(j,alcance.get(i)??i))
  }
  let fin=-Infinity,puentes=0
  for(let k=1;k<ids.length;k++){
    const a=ids[k-1],b=ids[k],x=P[3*a],u=P[3*b]
    fin=Math.max(fin,alcance.get(x)??x)
    if(u<=fin+w*.0001||u-x>w*.23||Math.max(Math.abs(x-cx),Math.abs(u-cx))>.47*w)continue
    if(Math.abs(P[3*a+2]-P[3*b+2])>.17*w)continue
    const l=perfil.get(a),r=perfil.get(b)
    for(let i=4;i<=11;i++)tri.push(l[i-1],r[i-1],l[i],l[i],r[i-1],r[i])
    puentes++
  }
  return puentes
}

// Los puntos de la garganta reutilizan los pesos de su lado del corte.
// Las piezas internas heredan una referencia central rígida por arcada.
export function construirBoca({datos,bordes,m,formas,j,interior,arco,lengua,apertura}){
  const w=m.width,[cx,cy,cz]=m.center,P=datos.POSITION.a
  const iA=2*j,iR=iA+1
  const {xyz,tri,delta}=interior,primero=xyz.length/3,conexiones=[]
  const perfil=new Map()
  // El interior de un hocico inclinado asciende hacia el cráneo.
  // La incisión no se desplaza. Cada capa asciende con su profundidad.
  const inclinacion=m.evidence?.inclinacion||0
  function punto(p,n,color,id){
    const k=xyz.length/3
    xyz.push(...p);interior.norm.push(...unidad(n));interior.color.push(...color)
    if(datos.JOINTS_0){
      interior.juntas.push(...datos.JOINTS_0.a.slice(id*4,id*4+4))
      interior.pesos.push(...datos.WEIGHTS_0.a.slice(id*4,id*4+4))
    }
    return k
  }
  function mover(c,k,d){if(c!==undefined&&d.some(x=>x))delta[c].set(k,d)}
  // Distancia hacia atrás y altura interior, ambas relativas al ancho.
  const curva=[[0,0],[.012,.003],[.034,.018],[.072,.067],[.123,.111],[.217,.125],[.324,.08],[.39,0]]
  const rutas=[...curva,...curva.slice(0,-1).reverse().map(([s,y])=>[s,-y])]
  for(const borde of bordes){
    const filas=[]
    for(const [alto,bajo] of borde){
      if(perfil.has(alto)){filas.push(perfil.get(alto));continue}
      const x=P[alto*3],y=P[alto*3+1],z=P[alto*3+2],u=2*(x-cx)/w
      const lateral=1-suave(.64,1,Math.abs(u))
      const fila=[]
      for(const [i,[s,v]] of rutas.entries()){
        const inferior=i>7,id=inferior?bajo:alto
        const avance=suave(0,.39,s),interpolar=suave(.06,.32,s)
        const fondo=s*w*(.26+.74*lateral)
        const p=[x,y+v*lateral*w+inclinacion*fondo,z-fondo]
        const tono=s<.02?[.162,.027,.039]:s<.07?[.096,.013,.023]:[.028,.0024,.006]
        const k=punto(p,[0,(inferior?1:-1)*(1-avance),.35+avance],tono.map(t=>t*(1-.66*avance)),id)
        fila.push(k)
        const t=inferior?1-.5*interpolar:.5*interpolar
        for(const canal of [iA,iR,arco]){
          if(canal===undefined)continue
          const d=mezclar(formas[canal].get(alto)||nulo,formas[canal].get(bajo)||nulo,t)
          mover(canal,k,d.map(a=>a*(1-.6*avance)))
        }
        if(s<.19)conexiones.push([k,id,1-suave(0,.19,s)])
      }
      filas.push(fila);perfil.set(alto,fila)
    }
    const [a,b]=filas
    for(let i=1;i<a.length;i++)tri.push(a[i-1],b[i-1],a[i],a[i],b[i-1],b[i])
  }
  const ids=[...perfil.keys()].sort((a,b)=>P[a*3]-P[b*3])
  // En labios que ya estaban separados puede faltar una franja de incisión.
  // Coser sólo el fondo del vestíbulo. No generar piel ni cerrar el vano frontal.
  const puentes=coserFondo(bordes,perfil,ids,P,cx,w,tri)
  const centro=ids.reduce((i,k)=>Math.abs(P[3*k]-cx)<Math.abs(P[3*i]-cx)?k:i,ids[0])
  const ancho=ids.length?(P[3*ids.at(-1)]-P[3*ids[0]])/w:0
  const info={boca:j+1,metodo:'vestibulo/1',puentes,primero,anchoRelativo:ancho,bordes:ids.length,
    profundidadMaxima:.39*w,dientes:0}
  // Si el corte no cruza el centro, conservar sólo el revestimiento.
  // Desplazar sólo la dentadura dentro del vano disponible, sin desplazar
  // el canal de la mandíbula. Sus dos extremos conservan 0,28 de margen.
  const izq=ids.length?(P[3*ids[0]]-cx)/w:0,der=ids.length?(P[3*ids.at(-1)]-cx)/w:0
  const eje=Math.max(-.12,Math.min(.12,Math.max(izq+.28,Math.min(0,der-.28))))
  info.ejeDental=eje
  if(ids.length<6||ancho<.61||Math.abs(P[3*centro]-cx)>.13*w||
      izq>eje-.28+1e-7||der<eje+.28-1e-7){
    info.motivo='Costura central insuficiente'
    return {info,conexiones}
  }
  const central=ids.filter(i=>Math.abs(P[i*3]-cx)<.32*w)
  const muestras=Array.from({length:13},(_,i)=>{
    const u=(i-6)*.05
    const proximos=central.filter(id=>Math.abs((P[id*3]-cx)/w-u)<.065)
    return [u,Math.max(-.28,Math.min(.22,...proximos.map(id=>(P[3*id+2]-cz)/w)))]
  })
  // Ajuste conservador a la concavidad observada. Los dientes quedan
  // detrás del plano de los labios aun en un hocico muy convexo.
  const base=(P[3*centro+2]-cz)/w
  const profundidad=u=>Math.min(base-.27*u*u,...muestras.map(([a,z])=>z+Math.abs(a-u)*1.06))
  function solido(c,r,exponente,tipo){
    const diente=tipo!=='lengua',inferior=tipo!=='arriba'
    const pasos=diente?10:24,bandas=diente?6:10
    const inicio=xyz.length/3,anillos=[]
    for(let t=0;t<=bandas;t++){
      const lat=Math.PI*(t/bandas-.5),h=potencia(Math.sin(lat),exponente)
      const corona=potencia(Math.cos(lat),exponente),anillo=[]
      const polo=t===0||t===bandas
      for(let i=0;i<(polo?1:pasos);i++){
        const a=i*Math.PI*2/pasos,X=polo?0:corona*potencia(Math.cos(a),exponente),Z=polo?0:corona*potencia(Math.sin(a),exponente)
        const u=c[0]+r[0]*X,prof=c[2]+r[2]*Z
        const p=[cx+w*u,cy+w*(c[1]+h*r[1]-inclinacion*prof)+(m.curve||0)*4*u*u,cz+w*(prof+profundidad(u))]
        const brillo=(diente?.73:.8)+.11*Z+.11*h*(inferior?1:-1)
        const tono=diente?(inferior?[.47,.408,.323]:[.62,.558,.462]):[.34,.048,.077]
        const k=punto(p,[X/r[0],h/r[1],Z/r[2]],tono.map(x=>x*brillo),centro)
        anillo.push(k)
        if(inferior){
          const [giro,correccion]=mandibula(m,p,apertura)
          mover(iA,k,giro);mover(arco,k,correccion)
        }
        if(!diente){
          const punta=suave(-.88,.97,Z)
          mover(lengua,k,[0,w*.122*punta,w*.046*punta])
        }
      }
      if(t){
        const prev=anillos.at(-1)
        for(let i=0;i<pasos;i++){
          const a=prev[i%prev.length],b=prev[(i+1)%prev.length],c=anillo[i%anillo.length],d=anillo[(i+1)%anillo.length]
          if(a!==b)tri.push(a,c,b)
          if(c!==d)tri.push(b,c,d)
        }
      }
      anillos.push(anillo)
    }
    return [inicio,xyz.length/3-inicio]
  }
  const arcadas=[]
  for(const inferior of [false,true]){
    const inicio=xyz.length/3
    for(let t=0;t<6;t++){
      const u=eje+(t-2.5)*.094
      solido([u,inferior?-.051:.053,inferior?-.132:-.107],[.045,inferior?.044:.048,.025],.46,inferior?'abajo':'arriba')
      info.dientes++
    }
    arcadas.push([inicio,xyz.length/3-inicio])
  }
  info.metodo='arcadas/1'
  info.arcadas=arcadas
  info.oclusion=equilibrar(interior,arcadas,m,iA,arco,p=>mandibula(m,p,apertura))
  info.lengua=solido([eje,-.071,-.249],[.206,.047,.07],.85,'lengua')
  info.giroMaximo=anguloMaxilar(m,apertura)
  return {info,conexiones}
}
