// SPDX-License-Identifier: MIT
// Apoyo no destructivo en una órbita de varias piezas. Los rayos se expresan
// en la vista local del ojo. No se sueldan islas UV ni se retiran triángulos.
import {protegerFlanco,protegerRaiz} from './eye-clearance.js'
const tau=2*Math.PI
const mezcla=(a,b,t)=>a+(b-a)*t

// Recortar las caras candidatas una sola vez. Interpolar baricéntricamente
// en el primer impacto visible, sin aproximar la Z a la de un vértice.
export function superficie(pos,tri,base,{x,y,z,w,h},caras=[],alcance=.75){
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(a>=base||b>=base||c>=base)continue
    const ax=(pos[3*a]-x)/w,ay=(pos[3*a+1]-y)/h
    const bx=(pos[3*b]-x)/w,by=(pos[3*b+1]-y)/h
    const cx=(pos[3*c]-x)/w,cy=(pos[3*c+1]-y)/h
    const x0=Math.min(ax,bx,cx),x1=Math.max(ax,bx,cx)
    if(x0>alcance||x1< -alcance)continue
    const y0=Math.min(ay,by,cy),y1=Math.max(ay,by,cy)
    if(y0>alcance||y1< -alcance)continue
    const u=bx-ax,v=by-ay,s=cx-ax,t=cy-ay,det=u*t-v*s
    if(Math.abs(det)<1e-10)continue
    caras.push({a,b,c,x0,x1,y0,y1,ax,ay,u,v,s,t,det})
    if(caras.length>36000)return null
  }
  return (X,Y)=>{
    let d=z-1.1*w,hit
    for(const f of caras){
      if(X<f.x0||X>f.x1||Y<f.y0||Y>f.y1)continue
      const {a,b,c,ax,ay,u,v,s,t,det}=f
      const j=((X-ax)*t-(Y-ay)*s)/det,k=(u*(Y-ay)-v*(X-ax))/det,i=1-j-k
      if(Math.min(i,j,k)<-1e-7)continue
      const depth=i*pos[3*a+2]+j*pos[3*b+2]+k*pos[3*c+2]
      if(depth<=d)continue
      d=depth;hit={a,b,c,i,j,k,d}
    }
    return hit
  }
}

// Un globo saliente tiene dos apoyos distintos. El párpado se desliza por
// la pieza esférica y toma el material del anillo de piel situado detrás.
// Los dos ciclos deben ser completos y cada uno pertenecer a una única
// componente. Los huecos, cambios de pieza y oclusiones quedan excluidos.
function apoyoSeparado(rayos,rayo,o){
  if(!o.esfera||!o.esfera(rayo(0,0).a))return false
  const {w,z}=o
  if(!rayos.every(q=>q.exterior&&!o.aislado(q.exterior.a)))return false
  if(new Set(rayos.map(q=>o.componente(q.exterior.a))).size!==1)return false
  if(!rayos.some(q=>z-q.exterior.d>.78*w))return false
  for(const q of rayos){
    const t=rayo(.46*q.u,.46*q.v)
    if(!t||!o.esfera(t.a)||z-t.d<.19*w||z-t.d>.42*w)return false
  }
  return true
}

export function apoyoOrbital(datos,tri,base,o,soloSeparado=false){
  const {x,y,z,w,h}=o
  if(!['globe','sclera','drawn','iris','profileGlobe','orbitaContextual','cuenca'].includes(o.semantic)&&!o.separado)return null
  const carasOrigen=[]
  const rayo=superficie(datos.POSITION.a,tri,base,o,carasOrigen)
  if(!rayo||!(Math.abs(rayo(0,0)?.d-z)<w*.19))return null
  const oblicua=o.shell&&!o.esfera&&o.eje?.yaw
  const periferia=oblicua ? .64 : .575,N=oblicua?240:120
  const rayos=Array.from({length:N},(_,i)=>{
    const angulo=i*tau/N,u=Math.cos(angulo),v=Math.sin(angulo)
    return {angulo,u,v,exterior:rayo(periferia*u,periferia*v)}
  })
  const disponibles=rayos.filter(q=>q.exterior)
  if(disponibles.length<.6*N)return null
  const envolvente=apoyoSeparado(rayos,rayo,o)
  if(soloSeparado&&!envolvente)return null
  // En un globo que sobresale de la silueta puede faltar epidermis por
  // detrás del limbo. Los apoyos se retraen al flanco visible del globo.
  const compacto=envolvente||disponibles.length<N||rayos.some((q,i)=>
    Math.abs(q.exterior.d-rayos[(i+1)%N].exterior.d)>.12*w)
  const radio=envolvente?.46:compacto?.4375:periferia
  for(const [idx,q] of rayos.entries()){
    const {u,v}=q
    const t=compacto?rayo(radio*u,radio*v):q.exterior
    if(!t||Math.abs(t.d-z)>.86*w)return null
    q.hit=t;q.donante=q.exterior
    // Solo se prolonga el material. Un hueco de geometría no se interpola.
    if(!q.donante){
      for(let j=1;j<=N/4;j++){
        q.donante=rayos[(N+idx-j)%N].exterior??rayos[(idx+j)%N].exterior
        if(q.donante)break
      }
      if(!q.donante)return null
    }
    q.a=t.a;q.b=t.b
    q.p=[x+w*radio*u,y+h*radio*v,t.d]
    q.margen=(envolvente?.021:compacto?.012:.002)*w
  }
  // La cuerda entre impactos puede cortar la superficie convexa incluso con
  // ambos extremos en contacto. Mantener el margen mínimo en cada segmento.
  for(let i=0;i<N;i++){
    const a=rayos[i],b=rayos[(i+1)%N]
    for(const f of [.25,.5,.75]){
      const m=rayo(radio*mezcla(a.u,b.u,f),radio*mezcla(a.v,b.v,f))
      if(!m)return null
      const delta=m.d-mezcla(a.hit.d,b.hit.d,f)+.002*w
      a.margen=Math.max(a.margen,delta);b.margen=Math.max(b.margen,delta)
    }
  }
  const root=protegerRaiz(rayos,radio,carasOrigen,datos.POSITION.a,w)
  if(!root)return null
  const maxGap=Math.max(...rayos.map(q=>q.margen))/w
  if(maxGap>.025)return null
  const uv=datos.TEXCOORD_0?.a
  if(uv)for(const q of rayos){
    const {a,b,c,i,j,k}=q.donante
    q.uv=[0,1].map(t=>uv[2*a+t]*i+uv[2*b+t]*j+uv[2*c+t]*k)
  }
  const discontinuo=!!uv&&rayos.some((q,i)=>q.uv.some((x,k)=>Math.abs(x-rayos[(i+1)%N].uv[k])>.1))
  const info={rays:N,materialHits:disponibles.length,radius:radio,maxGap,root,
    uv:uv?(discontinuo?'local-sample':'barycentric'):null}
  // Al retraer la raíz en un ojo saliente no debe quedar una corona de iris
  // visible por fuera. Seguir el flanco hasta la silueta. No avanzar sobre
  // píxeles sin superficie ni copiar el color de la propia córnea.
  const anclados=new Set()
  // En mallas de muy baja resolución el centro y el labio pueden estar
  // en la misma cara. Proteger los tres vértices del apoyo y no sólo los
  // que caen dentro de su elipse frontal.
  if(!envolvente)for(const {hit} of rayos)for(const i of [hit.a,hit.b,hit.c])anclados.add(i)
  if(envolvente){
    // Descender sin atravesar el limbo. Los últimos meridianos se acercan
    // a la piel donante, cuyo triángulo se inmoviliza ante la actuación
    // oral. La reserva disminuye hasta 0,4 % en la unión con la cabeza.
    const radios=[.47,.48,.49,.5,.51,.52,.53,.54,.55,.56,.57,.575]
    for(const q of rayos){
      q.falda=[]
      for(const r of radios){
        const t=rayo(r*q.u,r*q.v)
        if(!t)return null
        if(!o.esfera(t.a)&&o.componente(t.a)!==o.componente(q.exterior.a))return null
        for(const v of [t.a,t.b,t.c])anclados.add(v)
        const avance=Math.max(0,(r-.51)/.065)
        const haciaPiel=avance*avance*(3-2*avance)
        const curva=q.hit.d-(r-radio)*2.1*w
        const d=Math.max(t.d,mezcla(curva,q.exterior.d,haciaPiel))+
          mezcla(.021,.004,haciaPiel)*w
        q.falda.push({r,d})
      }
    }
    const control=protegerFlanco(rayos,radio,carasOrigen,datos.POSITION.a,w,anclados)
    if(!control)return null
    info.maxGap=Math.max(control.maxSkinGap,...rayos.map(q=>q.margen/w))
    if(info.maxGap>.025)return null
    info.flank=true
    info.componentSupport={globeRays:N,skinRays:N,bands:radios.length,
      skinRadius:radios.at(-1),maxRecession:Math.max(...rayos.map(q=>(z-q.exterior.d)/w)),control}
  }else if(compacto){
    for(const q of rayos){
      q.falda=[]
      for(let j=1;j<=6;j++){
        const r=radio+j*.019
        const t=rayo(r*q.u,r*q.v)
        if(!t)break
        q.falda.push({r,d:Math.max(t.d,q.hit.d-.026*j*w)+.024*w})
      }
      if(q.falda.length<2)return null
    }
    info.flank=true
  }
  function extender(insertar,caras){
    if(!compacto)return
    const filas=rayos.map(q=>{
      const ids=[q.piel]
      for(const {r,d} of q.falda)
        ids.push(insertar(datos,q.piel,q.piel,0,[x+w*r*q.u,y+h*r*q.v,d]))
      return ids
    })
    for(let i=0;i<N;i++){
      const a=filas[i],b=filas[(i+1)%N]
      let j=0,k=0
      while(j+1<a.length||k+1<b.length){
        if(k+1===b.length||j+1<a.length&&j<=k){
          caras.push(a[j],a[j+1],b[k]);j++
        }else{
          caras.push(a[j],b[k+1],b[k]);k++
        }
      }
    }
  }
  function fijar(insertar){
    for(const q of rayos){
      const {a,b,c,i,j,k}=q.hit
      q.p[2]+=q.margen
      const id=insertar(datos,a,b,i+j>1e-8?j/(i+j):0,q.p)
      insertar(datos,id,c,k,q.p)
      for(const {a:v,d} of Object.values(datos)){
        v.copyWithin(d*id,d*(id+1));v.length-=d
      }
      q.piel=id
      if(uv){
        const [u,v]=discontinuo?disponibles[0].uv:q.uv
        uv[2*id]=u;uv[2*id+1]=v
      }
      if(datos.COLOR_0){
        const {a:v,d}=datos.COLOR_0,{a,b,c,i,j,k}=q.donante
        for(let l=0;l<d;l++)v[d*id+l]=v[d*a+l]*i+v[d*b+l]*j+v[d*c+l]*k
      }
    }
    return rayos.map((inicio,i)=>({inicio,fin:rayos[(i+1)%N],largo:tau/N}))
  }
  return {rx:w*radio,ry:h*radio,compacto,info,fijar,extender,envolvente,anclados}
}
