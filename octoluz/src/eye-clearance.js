// SPDX-License-Identifier: MIT
// En la región donde dos triángulos se solapan en la vista local, la
// diferencia de profundidades es afín. Su máximo está en un vértice del
// polígono de intersección. Revisar únicamente los impactos de los radios
// omitiría aristas salientes entre dos meridianos del globo.
function recortar(pol,plano){
  const res=[]
  let a=pol.at(-1),u=plano(a)
  for(const b of pol){
    const v=plano(b)
    if((u>=0)!==(v>=0)){
      const t=u/(u-v)
      res.push(a.map((x,k)=>x+t*(b[k]-x)))
    }
    if(v>=0)res.push(b)
    a=b;u=v
  }
  return res
}
const limites=[p=>p[0],p=>p[1],p=>1-p[0]-p[1]]

// Máxima intrusión sobre la cuerda de dos anclajes sucesivos. Las tres
// coordenadas baricéntricas de una cara son lineales en la cuerda. Basta
// recortar su intervalo de validez y medir los dos extremos resultantes.
export function protegerRaiz(rayos,radio,caras,pos,w){
  let pruebas=0,ajustes=0
  for(const [i,p] of rayos.entries()){
    const q=rayos[(i+1)%rayos.length]
    const x=p.u*radio,y=p.v*radio,X=q.u*radio,Y=q.v*radio
    for(const f of caras){
      if(f.x1<Math.min(x,X)||f.x0>Math.max(x,X)||f.y1<Math.min(y,Y)||f.y0>Math.max(y,Y))continue
      if(++pruebas>240000)return null
      const {ax,ay,u,v,s,t,det,a,b,c}=f
      function baricentricas(x,y){
        const m=((x-ax)*t-(y-ay)*s)/det,n=(u*(y-ay)-v*(x-ax))/det
        return [1-m-n,m,n]
      }
      const A=baricentricas(x,y),B=baricentricas(X,Y)
      let ini=0,fin=1
      for(let j=0;j<3;j++){
        if(Math.max(A[j],B[j])<0){ini=2;break}
        if(A[j]<0)ini=Math.max(ini,A[j]/(A[j]-B[j]))
        if(B[j]<0)fin=Math.min(fin,A[j]/(A[j]-B[j]))
      }
      if(ini>fin)continue
      // Usar diferencias para conservar el nivel de un plano constante
      // cuando los extremos de la cuerda están muy lejos de esta cara.
      const base=pos[3*a+2]
      const z=([,j,k])=>base+j*(pos[3*b+2]-base)+k*(pos[3*c+2]-base)
      const z0=z(A)-p.hit.d,z1=z(B)-q.hit.d
      const margen=z0+(z1-z0)*(z0>z1?ini:fin)+.002*w
      if(margen>p.margen||margen>q.margen)ajustes++
      p.margen=Math.max(p.margen,margen)
      q.margen=Math.max(q.margen,margen)
    }
  }
  return {tests:pruebas,adjustments:ajustes}
}

// Cota de profundidad de una cuña de esquina. Cada restricción de borde
// es afín en XY. La profundidad extrema aparece en un vértice recortado.
// En comisuras muy estrechas, muestrear solo el eje de cada meridiano
// dejaría entrar entre ambos el remate lateral de la pestaña.
export function techoTriangulo(a,b,c,caras,pos){
  const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,det=u*t-v*s
  if(Math.abs(det)<1e-12)return -Infinity
  const x0=Math.min(a.x,b.x,c.x),x1=Math.max(a.x,b.x,c.x)
  const y0=Math.min(a.y,b.y,c.y),y1=Math.max(a.y,b.y,c.y)
  const local=(x,y,j)=>[((x-a.x)*t-(y-a.y)*s)/det,(u*(y-a.y)-v*(x-a.x))/det,pos[3*j+2]]
  let z=-Infinity
  for(const f of caras){
    if(f.x1<x0||f.x0>x1||f.y1<y0||f.y0>y1)continue
    let pol=[local(f.ax,f.ay,f.a),local(f.ax+f.u,f.ay+f.v,f.b),local(f.ax+f.s,f.ay+f.t,f.c)]
    for(const plano of limites){
      pol=recortar(pol,plano)
      if(!pol.length)break
    }
    for(const p of pol)z=Math.max(z,p[2])
  }
  return z
}

// Coordenadas XY de cada cara en unidades del ancho y alto orbital.
// Z permanece en las unidades de la malla. La misma corrección aplicada
// a las tres esquinas sólo puede aumentar la separación en toda la cara.
export function protegerFlanco(rayos,radio,caras,pos,w,anclados){
  const filas=rayos.map(q=>[{r:radio,d:q.hit.d+q.margen},...q.falda].map((p,j)=>({
    x:p.r*q.u,y:p.r*q.v,z:p.d,j,p,q,extra:0
  })))
  const celda=x=>Math.max(0,Math.min(47,Math.floor((x+.6)*40)))
  const franjas=Array.from({length:48},()=>[])
  for(const f of caras){
    if(f.x1<-.6||f.x0>.6||f.y1<-.6||f.y0>.6)continue
    for(let i=celda(f.x0);i<=celda(f.x1);i++)franjas[i].push(f)
  }
  let pruebas=0,revisiones=0,ajustes=0
  function resolver(a,b,c){
    const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,det=u*t-v*s
    if(Math.abs(det)<1e-10)return false
    const x0=Math.min(a.x,b.x,c.x),x1=Math.max(a.x,b.x,c.x)
    const y0=Math.min(a.y,b.y,c.y),y1=Math.max(a.y,b.y,c.y),z0=Math.min(a.z,b.z,c.z)
    const local=(x,y,k)=>{
      const i=((x-a.x)*t-(y-a.y)*s)/det,j=(u*(y-a.y)-v*(x-a.x))/det
      return [i,j,pos[3*k+2]-a.z-i*(b.z-a.z)-j*(c.z-a.z)]
    }
    let altura=0
    for(let j=celda(x0);j<=celda(x1);j++)for(const f of franjas[j]){
      if(++revisiones>6000000)return false
      if((j>celda(x0)&&celda(f.x0)<j)||f.x1<x0||f.x0>x1||f.y1<y0||f.y0>y1)continue
      if(Math.max(pos[3*f.a+2],pos[3*f.b+2],pos[3*f.c+2])<z0-.07*w)continue
      if(++pruebas>240000)return false
      let pol=[local(f.ax,f.ay,f.a),local(f.ax+f.u,f.ay+f.v,f.b),local(f.ax+f.s,f.ay+f.t,f.c)]
      for(const plano of limites){
        pol=recortar(pol,plano)
        if(!pol.length)break
      }
      if(!pol.length)continue
      for(const k of [f.a,f.b,f.c])anclados.add(k)
      for(const p of pol)altura=Math.max(altura,p[2]+.002*w)
    }
    if(altura>0){
      ajustes++
      for(const p of [a,b,c])p.extra=Math.max(p.extra,altura)
    }
    return true
  }
  for(const [i,a] of filas.entries()){
    const b=filas[(i+1)%filas.length]
    for(let j=0;j<a.length-1;j++){
      if(!resolver(a[j],a[j+1],b[j])||!resolver(a[j+1],b[j+1],b[j]))return null
    }
  }
  let maxExtra=0,maxGap=0
  for(const fila of filas)for(const {p,q,j,extra} of fila){
    if(!j)q.margen+=extra
    else p.d+=extra
    if(j===fila.length-1)maxGap=Math.max(maxGap,(p.d-q.exterior.d)/w)
    maxExtra=Math.max(maxExtra,extra/w)
  }
  if(maxGap>.025||maxExtra>.025)return null
  return {tests:pruebas,liftedFaces:ajustes,maxLift:maxExtra,maxSkinGap:maxGap}
}

// Corrección vertical mínima para una banda con el borde interior fijo.
// La razón entre penetración y participación del borde móvil es fraccional
// lineal en cada cara, por tanto alcanza el máximo en los extremos recortados.
export function elevarBorde(a,b,c,caras,pos,margen,registro,soporte){
  const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,det=u*t-v*s
  if(!(det>1e-11))return false
  const x0=Math.min(a.x,b.x,c.x),x1=Math.max(a.x,b.x,c.x)
  const y0=Math.min(a.y,b.y,c.y),y1=Math.max(a.y,b.y,c.y)
  const local=(x,y,j)=>[((x-a.x)*t-(y-a.y)*s)/det,(u*(y-a.y)-v*(x-a.x))/det,pos[3*j+2]]
  let lift=0
  for(const f of caras){
    if(f.x1<x0||f.x0>x1||f.y1<y0||f.y0>y1)continue
    if(++registro.pruebas>240000)return false
    let pol=[local(f.ax,f.ay,f.a),local(f.ax+f.u,f.ay+f.v,f.b),local(f.ax+f.s,f.ay+f.t,f.c)]
    for(const plano of limites){
      pol=recortar(pol,plano)
      if(!pol.length)break
    }
    if(pol.length)for(const id of [f.a,f.b,f.c])soporte?.add(id)
    for(const [j,k,z] of pol){
      const i=1-j-k,d=z+margen-(i*a.z+j*b.z+k*c.z)
      if(d<=0)continue
      const factor=(a.fijo?0:i)+(b.fijo?0:j)+(c.fijo?0:k)
      if(factor<1e-6)return false
      lift=Math.max(lift,d/factor)
    }
  }
  for(const p of [a,b,c])if(!p.fijo)p.extra=Math.max(p.extra,lift)
  return true
}
