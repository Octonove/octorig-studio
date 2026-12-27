// SPDX-License-Identifier: MIT
// Línea de los centros de sección. Una mano voluminosa puede parecer
// horizontal por sí sola. La pendiente se vota con pares no contiguos
// del tramo brazo-antebrazo, omitiendo los extremos y el tocado alto.
function mediana(a){
  if(!a.length)return NaN
  const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2)
  return (b[i]+b[b.length-1-i])/2
}
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))
function perfil(filas,axis){
  const valores=filas.map(p=>p[axis]).sort((a,b)=>a-b)
  const k=Math.floor(valores.length*.025)
  const a=valores[k],b=valores[valores.length-k-1]
  return {centro:(a+b)*.5,radio:(b-a)*.5}
}
export function ejeBrazo(half,reach){
  if(!(reach>.31))return
  const filas=half.filter(([x,y])=>x>.13&&y>.28&&y<.83)
  function seccion(x,ancho=.009){
    return filas.filter(p=>Math.abs(p[0]-x)<ancho)
  }
  const linea=[]
  for(let i=0;i<17;i++){
    const x=(.47+.021*i)*reach,p=seccion(x)
    if(p.length<5)continue
    const y=perfil(p,1),z=perfil(p,2)
    if(y.radio>.087||z.radio>.105)continue
    linea.push({x,y:y.centro,z:z.centro,r:z.radio})
  }
  if(linea.length<9)return
  const pendientes=[]
  for(const a of linea)for(const b of linea)if(b.x-a.x>reach*.12)pendientes.push((b.y-a.y)/(b.x-a.x))
  let slope=mediana(pendientes)
  if(!(slope> -1.35&&slope<.3))return
  let base=mediana(linea.map(p=>p.y-slope*p.x))
  // Volver a medir sobre planos normales al brazo evita desplazar la
  // dirección hacia un puño o una manga de radio creciente.
  const ejeLocal=filas.map(([x,y])=>[x+slope*(y-base),y-base-slope*x])
  const rectificada=[]
  for(const p of linea){
    const sel=ejeLocal.filter(([u,v])=>Math.abs(u-p.x*(1+slope*slope))<.011&&Math.abs(v)<.082)
    if(sel.length<7)continue
    const d=perfil(sel,1).centro/(1+slope*slope)
    rectificada.push({x:p.x-slope*d,y:base+slope*p.x+d})
  }
  const normales=[]
  for(const a of rectificada)for(const b of rectificada)if(b.x-a.x>reach*.12)normales.push((b.y-a.y)/(b.x-a.x))
  const nuevo=mediana(normales)
  if(normales.length>=6&&Math.abs(nuevo-slope)<.17){
    slope=nuevo
    base=mediana(rectificada.map(p=>p.y-slope*p.x))
  }
  const error=mediana(linea.map(p=>Math.abs(p.y-base-slope*p.x)))
  if(error>.018)return
  const horizontal=Math.abs(slope)<.22
  // El límite del tórax es el borde anterior al hueco axilar.
  const centroZ=mediana(linea.map(p=>p.z)),radio=mediana(linea.map(p=>p.r))
  const tronco=half.filter(([x,y,z])=>x<.225&&Math.abs(z-centroZ)<.13&&y<base+slope*x-.081)
  const anchuras=[]
  for(let i=0;i<10;i++){
    const y=base+slope*.13-.09-i*.008
    const xs=tronco.filter(p=>Math.abs(p[1]-y)<.012).map(p=>p[0]).sort((a,b)=>a-b)
    if(xs.length<7)continue
    const hueco=xs.findIndex((x,j)=>j>0&&xs[j-1]>.055&&x-xs[j-1]>.021)
    anchuras.push(hueco>0?xs[hueco-1]:xs.at(-1))
  }
  const med=mediana(anchuras)
  const pecho=Math.min(med+.007,anchuras.sort((a,b)=>a-b)[Math.floor(.75*anchuras.length)])
  if(!(pecho>.045&&pecho<.18))return
  const shoulderX=limitar(pecho+radio*.8,.08,Math.min(.18,reach*.43))
  const shoulderY=base+slope*shoulderX
  if(!(shoulderY>.45&&shoulderY<.845))return
  const fin=seccion(reach-.025,.025)
  if(!fin.length||Math.abs(perfil(fin,1).centro-base-slope*(reach-.025))>.065)return
  // Búsqueda sobre planos normales al eje. El estrechamiento de la muñeca
  // y el centro de flexión del codo tienen candidatos separados.
  const factor=Math.hypot(1,slope)
  const eje=filas.map(([x,y,z])=>[(x-shoulderX+slope*(y-shoulderY))/factor,
    (y-shoulderY-slope*(x-shoulderX))/factor,z]).filter(p=>Math.abs(p[1])<.095)
  const largo=eje.reduce((max,p)=>Math.max(max,p[0]),0)
  if(!(largo>.15&&largo<.65))return
  function zona(t){
    const f=eje.filter(p=>Math.abs(p[0]-t*largo)<.009)
    if(f.length<6)return
    const dy=perfil(f,1),dz=perfil(f,2)
    if(!(dy.radio>.007&&dz.radio>.007))return
    const offset=limitar(dy.centro,-.014,.014)
    return {t,x:shoulderX+(t*largo-slope*offset)/factor,
      y:shoulderY+(slope*t*largo+offset)/factor,z:dz.centro,r:(dy.radio+dz.radio)*.5}
  }
  function articulacion(proporcion,margen){
    const candidatos=[]
    for(let i=-6;i<=6;i++){
      const t=proporcion+margen*i/6
      const p=zona(t)
      if(p)candidatos.push({...p,coste:p.r+radio*.56*(i/6)**2})
    }
    return candidatos.sort((a,b)=>a.coste-b.coste)[0]
  }
  const wrist=articulacion(.765,.06),elbow=articulacion(.46,.065)
  if(!wrist||!elbow)return
  const costado=[]
  if(!horizontal)for(let i=0;i<=24;i++){
    const y=shoulderY-(shoulderY-wrist.y+.055)*i/24
    const xs=half.filter(p=>Math.abs(p[1]-y)<.009).map(p=>p[0]).sort((a,b)=>a-b)
    let ancho=.011,corte
    for(let k=1;k<xs.length-3;k++){
      const a=xs[k-1],z=xs[k]
      if(a>pecho*.58&&a<pecho*1.35&&z-a>ancho){
        ancho=z-a
        corte=(a+z)*.5
      }
    }
    costado.push({y,x:corte??(pecho+shoulderX)*.5})
  }
  return {shoulderX,shoulderY,shoulderZ:mediana(linea.slice(0,5).map(p=>p.z)),slope,horizontal,
    wrist,elbow,costado,diagnostico:{angulo:Math.atan(-slope)*180/Math.PI,muestras:linea.length,
      errorMedianoRelativo:error,anchoToraxRelativo:pecho}}
}
