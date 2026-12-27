// SPDX-License-Identifier: MIT
// Un ojo pintado o escaneado sobre la piel ya tiene textura, tangentes,
// pesos de esqueleto y bordes compartidos. El parpadeo puede mover esa
// superficie sin añadir otra lámina ni inventar un color para el párpado.
import {suave,faceControls} from './face-voice.js'

const acotar=(x,a,b)=>Math.max(a,Math.min(x,b))
function cuantil(a,t){
  a.sort((x,y)=>x-y)
  return a[Math.floor(t*(a.length-1))]
}
const luma=([r,g,b])=>(r+2*g+b)*.25
const mezcla=(x,y,t)=>x+(y-x)*t

// Movimiento admisible de la ceja y del pómulo. Se usa el mismo campo
// continuo en los gestos y la simulación, también a través de cortes UV.
export function libertadOrbital(informe,pos,i){
  let factor=1
  for(const o of informe.eyes){
    const dx=pos[3*i]-o.x,dy=pos[3*i+1]-o.y-dx*o.inclinacion
    const dz=Math.abs(pos[3*i+2]-o.z)
    if(Math.abs(dx)>o.width||Math.abs(dy)>o.height*1.3||dz>.62*o.width)continue
    const r=Math.hypot(dx/(.6*o.width),dy/(.76*o.height))
    const reparto=suave(.84,1.5,r)
    factor=Math.min(factor,mezcla(reparto,1,suave(.33,.62,dz/o.width)))
  }
  return factor
}

// Las coordenadas de la segunda detección pueden incluir las bolsas o
// la ceja. Recuperar la hendidura dentro de la órbita con la primera
// localización como referencia y el contraste *local* como evidencia.
function hendidura(perfil,o,{vista:v,mapa}){
  const {width:w,center:[cx,cy,cz]}=o
  const escala=w*v.px
  if(!(escala>=30&&escala<=200))return null
  const x0=(cx-v.cx)*v.px+v.cols/2,y0=(v.top-cy)*v.px
  const foco=acotar((perfil.eye[1]-cy)/w,-.27,.27)
  const indice=(u,t)=>{
    const x=Math.round(x0+u*escala),y=Math.round(y0-t*escala)
    if(x>=0&&y>=0&&x<v.cols&&y<v.rows)return y*v.cols+x
    return -1
  }
  const fondo=(u,t)=>(v.z[indice(u,t)]-cz)/w
  const color=i=>[v.rgb[3*i],v.rgb[3*i+1],v.rgb[3*i+2]]
  const muestras=[]
  for(let i=-10;i<=10;i++)for(let j=0;j<=4;j++){
    const k=indice(.05*i,foco-.27-.042*j)
    if(Number.isFinite(v.z[k])&&mapa[k]===1)muestras.push(color(k))
  }
  const base=o.skin?.map(x=>255*x**(1/2.2))??
    (muestras.length>=15?[0,1,2].map(k=>cuantil(muestras.map(c=>c[k]),.5)):null)
  if(!base||!(luma(base)>20))return null
  const brillo=luma(base),puntos=[]
  for(let i=-45;i<=45;i++)for(let j=-21;j<=21;j++){
    const u=i*.01,t=foco+j*.01,k=indice(u,t)
    if(k<0||!Number.isFinite(v.z[k])||mapa[k]===10||mapa[k]===4)continue
    const c=color(k),l=luma(c),croma=Math.hypot(...c.map((x,r)=>x/(l+4)-base[r]/(brillo+4)))
    const oscuro=l<brillo*.57,blanco=l>brillo*.74&&croma>.21
    if(oscuro||blanco||mapa[k]===3&&l<brillo*.77||mapa[k]===2&&croma>.13)
      puntos.push({u,t,oscuro})
  }
  if(puntos.length<170||puntos.filter(p=>p.oscuro).length<35)return null
  const centro=cuantil(puntos.map(p=>p.t),.5)
  const evidencia=puntos.filter(p=>Math.abs(p.t-centro)<.17)
  const y1=cuantil(evidencia.map(p=>p.t),.055),y2=cuantil(evidencia.map(p=>p.t),.945)
  const izq=cuantil(evidencia.map(p=>p.u),.012),der=cuantil(evidencia.map(p=>p.u),.988)
  if(!(der-izq>.16&&y2-y1>.055))return null
  const x=acotar((izq+der)*.5,-.075,.075),y=(y1+y2)*.5
  if(!Number.isFinite(fondo(x,y)))return null
  const radio=acotar((y2-y1)*.5+.044,.103,.193)
  const ancho=acotar(.5*(der-izq)+.095,.405,.51)
  const pendiente=()=>{
    const alturas=s=>evidencia.filter(p=>s*(p.u-x)>.12).map(p=>p.t)
    const a=alturas(-1),b=alturas(1)
    return Math.min(a.length,b.length)<60?0:acotar((cuantil(b,.5)-cuantil(a,.5))*1.5,-.11,.11)
  }
  const inclinacion=pendiente()
  // Curva de contacto y sección de tejido superior e inferior. Evitar la
  // ceja dejando una transición más corta en la parte superior.
  function seccion(u){
    const a=(u-x)/ancho,eje=y+inclinacion*(u-x)
    const arco=Math.sqrt(Math.max(.12,1-.87*a*a)),r=radio*arco
    const union=eje-r*.36+.052*a*a
    return {eje,r,union,lateral:suave(1.38,.78,Math.abs(a))}
  }
  // Tres profundidades robustas por sección definen una envolvente curva.
  // Los saltos verticales de una ceja nunca se extrapolan al puente nasal.
  const filas=[]
  for(let i=0;i<=64;i++){
    const u=(i-32)/40,{eje,r}=seccion(u)
    const planos=[-1.28,0,1.08].map(s=>{
      const datos=[]
      for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){
        const d=fondo(u+j*.018,eje+s*r+k*.013)
        if(Number.isFinite(d)&&Math.abs(d)<.55)datos.push(d)
      }
      return datos.length>=8?cuantil(datos,.5):null
    })
    if(Math.abs(u-x)<.35&&planos.some(p=>p===null))return null
    filas.push(planos)
  }
  const estimar=(u,t,z)=>{
    const a=acotar(u*40+32,0,64),k=Math.min(63,Math.floor(a))
    const [bajo,medio,alto]=filas[k].map((c,i)=>mezcla(c??z,filas[k+1][i]??z,a-k))
    const {eje,r,union}=seccion(u)
    const d=acotar((t-eje+1.28*r)/(2.36*r),0,1)
    const abombado=acotar(medio-mezcla(bajo,alto,1.28/2.36)+.019,.012,.079)
    const surco=.012*Math.exp(-(((t-union)/.024)**2))
    return mezcla(bajo,alto,d)+4*d*(1-d)*abombado-surco
  }
  return {cx,cy,cz,w,x,y,radio,ancho,inclinacion,seccion,estimar,fondo,evidencia:evidencia.length}
}

// Proyección iterativa sobre semiespacios locales. El margen extra ayuda
// al redondear a Float32. El informe cuenta las restricciones cuya cota
// positiva sigue sin certificarse. Solo cubre el morph palpebral aislado.
function resolver(lista,campo,maximo){
  const evaluar=({f,coef,limite})=>limite-coef[0]*(f[0]?.[campo]??0)-
    coef[1]*(f[1]?.[campo]??0)-coef[2]*(f[2]?.[campo]??0)
  const iteraciones=acotar(Math.floor(1.6e6/Math.max(1,lista.length)),8,192)
  for(let iter=0;iter<iteraciones;iter++){
    let cambios=0
    for(const c of lista){
      const falta=evaluar(c)
      if(falta<1e-10)continue
      cambios++
      const paso=1.1*falta/c.norma
      for(let j=0;j<3;j++){
        const p=c.f[j]
        if(p)p[campo]=acotar(p[campo]+c.coef[j]*paso,-maximo,maximo)
      }
    }
    if(!cambios)break
  }
  return lista.filter(c=>evaluar(c)>=c.margen).length
}

function proteger(pos,caras,w){
  // Para cada triángulo, la proyección de su normal sobre la normal en
  // reposo es cuadrática en el peso de parpadeo. Una vez fijada Y, sus
  // dos coeficientes de Bernstein no constantes son afines en delta Z.
  // Imponer ambos positivos protege también las poses intermedias.
  const restricciones=[]
  for(const {ids,f,dx} of caras){
    const diferencia=k=>ids.map((_,j)=>(pos[3*ids[(j+2)%3]+k]-pos[3*ids[(j+1)%3]+k])/w)
    const dy=diferencia(1),dz=diferencia(2)
    const nx=dy[2]*dz[0]-dz[2]*dy[0],ny=dz[2]*dx[0]-dx[2]*dz[0],nz=dx[2]*dy[0]-dy[2]*dx[0]
    const area=Math.hypot(nx,ny,nz)
    if(area<1e-8)continue
    const incremento=f.map(p=>p?.dy??0)
    const base=incremento.reduce((s,h,j)=>s+h*(nz*dx[j]-nx*dz[j])/area,0)
    for(const final of [true,false]){
      const coef=f.map((p,j)=>{
        const y=dy[j]+(final?incremento[(j+2)%3]-incremento[(j+1)%3]:0)
        return p?(nx*y-ny*dx[j])/area:0
      })
      const norma=coef.reduce((s,x)=>s+x*x,0)
      const margen=.012*area,limite=margen-(final?area:2*area)-base
      if(norma>1e-14)restricciones.push({f,coef,norma,limite,margen})
    }
  }
  return {restricciones:restricciones.length,pendientes:resolver(restricciones,'dz',.14)}
}

function desplazar(o,pos,indices){
  const {cx,cy,cz,w,seccion,estimar,fondo}=o
  const nodos=new Map(),vertices=new Map()
  for(let i=0;i<pos.length/3;i++){
    const u=(pos[i*3]-cx)/w,t=(pos[i*3+1]-cy)/w,z=(pos[i*3+2]-cz)/w
    if(Math.abs(u)>.8||Math.abs(t-o.y)>.62||Math.abs(z)>.55)continue
    const {eje,r,union,lateral}=seccion(u),v=t-eje
    const frente=fondo(u,t),prof=frente-z
    if(!Number.isFinite(frente)||prof>.28)continue
    const apertura=suave(r+(v>0?.148:.24),r,Math.abs(v))
    const peso=apertura*lateral*suave(.28,.11,prof)
    if(!(peso>0))continue
    // Los dos lados de una costura UV reciben la misma solución, incluso
    // cuando tienen vecindarios distintos en el índice de los triángulos.
    const clave=[u,t,z].join('/')
    let nodo=nodos.get(clave)
    if(!nodo){
      nodo={u,t,z,peso,prof,dy:(union-t)*peso*.976}
      nodos.set(clave,nodo)
    }
    vertices.set(i,nodo)
  }
  if(nodos.size<80)return null
  // El área frontal es afín en los incrementos de Y. Proyectar sobre
  // cada restricción evita invertir caras finas en el centro del cierre.
  // Al ser lineal, sirve también para todos los pesos intermedios.
  const restricciones=[],caras=[]
  let triangulos=0
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    if(!vertices.has(a)&&!vertices.has(b)&&!vertices.has(c))continue
    triangulos++
    const ids=[a,b,c],f=ids.map(k=>vertices.get(k))
    const dx=ids.map((_,j)=>(pos[ids[(j+2)%3]*3]-pos[ids[(j+1)%3]*3])/w)
    caras.push({ids,f,dx})
    const area=ids.reduce((s,k,j)=>s+dx[j]*(pos[k*3+1]-cy)/w,0)
    if(Math.abs(area)<1e-8)continue
    const coef=dx.map((x,j)=>f[j]?x*Math.sign(area):0)
    const norma=coef.reduce((s,x)=>s+x*x,0)
    if(norma>1e-14)restricciones.push({f,coef,norma,limite:-.984*Math.abs(area),margen:.016*Math.abs(area)})
  }
  const frontal=resolver(restricciones,'dy',.34)
  for(const punto of nodos.values()){
    const {u,t,z,prof,peso,dy}=punto
    const destino=estimar(u,t+dy,z)-Math.max(0,prof-.012)
    punto.dz=peso*acotar(destino-z,-.127,.127)
  }
  const volumen=proteger(pos,caras,w)
  let relieve=0
  for(const punto of nodos.values())relieve=Math.max(relieve,Math.abs(punto.dz))
  const datos={x:cx+o.x*w,y:cy+o.y*w,z:cz+fondo(o.x,o.y)*w,width:o.ancho*2*w,
    height:2*o.radio*w,inclinacion:o.inclinacion,evidencia:o.evidencia,vertices:vertices.size,
    triangulos,relieve:relieve*w,restricciones:restricciones.length+volumen.restricciones,
    pendientes:frontal+volumen.pendientes,frontal,volumen:volumen.pendientes}
  return {datos,vertices}
}

export function integrarParpados(perfil,superficie,pos,indices,morfos,claves){
  const ojos=perfil.regions?.eyes
  if(!superficie?.vista||!ojos?.length)return null
  const informe={method:'piel-uv',integrated:true,vertices:0,triangles:0,width:0,height:0,eyes:[],covered:[]}
  const cambios=new Map()
  for(const o of ojos){
    if(o.covered){informe.covered.push(o.side);continue}
    const estimacion=hendidura(perfil,o,superficie)
    if(!estimacion)return null
    const piel=desplazar(estimacion,pos,indices)
    if(!piel)return null
    for(const [i,p] of piel.vertices){
      if(cambios.has(i))return null
      cambios.set(i,[0,p.dy*o.width,p.dz*o.width])
    }
    const d=piel.datos
    informe.eyes.push({...d,side:o.side})
    informe.width=Math.max(informe.width,d.width)
    informe.height=Math.max(informe.height,d.height)
    informe.vertices+=d.vertices
    informe.triangles+=d.triangulos
  }
  if(!cambios.size)return null
  morfos[6]=new Map([...cambios].sort((a,b)=>a[0]-b[0]))
  for(const canal of [7,10])for(const [i,d] of morfos[canal]){
    const libre=libertadOrbital(informe,pos,i)
    if(libre<1)morfos[canal].set(i,d.map(x=>x*libre))
  }
  // Al cerrarse el ojo, la mirada ya no debe arrastrar la piel del párpado.
  for(let k=0;k<(claves?.length??0);k+=faceControls.length){
    const libre=1-suave(.2,.94,claves[k+6])
    claves[k+8]*=libre
    claves[k+9]*=libre
  }
  return informe
}

// Control independiente con las claves finales (mirada, ceja, tejido y
// gesto). El área orientada varía cuadráticamente entre dos claves. Medir
// también el extremo interior de la parábola evita perder un giro fugaz.
// Un giro de más de 90 grados es una advertencia, no prueba de colisión.
export function revisarOrientacion({pos,tri,formas},poses){
  const movido=i=>formas[6][i+1]!==0||formas[6][i+2]!==0
  const arista=(p,a,b)=>[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]]
  const cruz=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
  const caras=[],indices=new Set()
  let area=0
  for(let i=0;i<tri.length;i+=3){
    const a=3*tri[i],b=3*tri[i+1],c=3*tri[i+2]
    if(!movido(a)&&!movido(b)&&!movido(c))continue
    const n=cruz(arista(pos,a,b),arista(pos,a,c)),m=Math.hypot(...n)
    if(!m)continue
    area+=m
    for(const k of [a,b,c])indices.add(k)
    caras.push({a,b,c,n,m})
  }
  const colocar=(p,w)=>{
    for(const i of indices){
      let x=pos[i],y=pos[i+1],z=pos[i+2]
      for(let j=0;j<formas.length;j++)if(w[j]){
        x+=w[j]*formas[j][i];y+=w[j]*formas[j][i+1];z+=w[j]*formas[j][i+2]
      }
      p.set([x,y,z],i)
    }
  }
  let p=new Float64Array(pos.length),q=new Float64Array(pos.length)
  let intervalos=0,giros=0,fraccionMaxima=0,peorTramo=null,anterior=-1
  for(let j=1;j<poses.length;j++){
    if(!poses[j-1][6]&&!poses[j][6])continue
    if(anterior!==j-1)colocar(p,poses[j-1])
    colocar(q,poses[j])
    intervalos++
    let afectada=0
    for(const {a,b,c,n,m} of caras){
      const u=arista(p,a,b),v=arista(p,a,c),s=arista(q,a,b),t=arista(q,a,c)
      const proyectar=(x,y)=>{const [i,j,k]=cruz(x,y);return n[0]*i+n[1]*j+n[2]*k}
      const inicio=proyectar(u,v),fin=proyectar(s,t)
      const lineal=proyectar(s,v)+proyectar(u,t)-2*inicio
      const curvatura=fin-inicio-lineal
      let minimo=Math.min(inicio,fin)
      if(curvatura>0&&lineal<0&&-lineal<2*curvatura)minimo=Math.min(minimo,inicio-lineal*lineal/(4*curvatura))
      if(minimo<=0){giros++;afectada+=m}
    }
    if(afectada>fraccionMaxima*area){fraccionMaxima=afectada/area;peorTramo=j-1}
    anterior=j
    ;[p,q]=[q,p]
  }
  return {caras:caras.length,intervalos,giros,fraccionMaxima,peorTramo}
}
