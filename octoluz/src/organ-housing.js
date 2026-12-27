// SPDX-License-Identifier: MIT
// Evidencia negativa. Una cara puede ser perfectamente simétrica o tener
// ojos circulares. Para vetarla se exige además una carcasa de caras casi
// ortogonales y un reborde de lente que sobresalga del núcleo proyectado.

function ocupacion(v){
  let x0=v.cols,y0=v.rows,x1=0,y1=0,n=0
  for(let i=0;i<v.z.length;i++){
    if(!Number.isFinite(v.z[i]))continue
    const x=i%v.cols,y=Math.floor(i/v.cols)
    x0=Math.min(x,x0);x1=Math.max(x,x1)
    y0=Math.min(y,y0);y1=Math.max(y,y1)
    n++
  }
  return n?n/((x1-x0+1)*(y1-y0+1)):0
}

// Histograma de normales ponderado por área, independiente de la densidad
// de triangulación y del sentido de las normales declaradas en el archivo.
function orientaciones({pos:p,tri:t}){
  let suma=0
  const areas=[0,0,0]
  for(let i=0;i<t.length;i+=3){
    const k=3*t[i],j=3*t[i+1],h=3*t[i+2]
    const u=p[k]-p[j],v=p[k+1]-p[j+1],w=p[k+2]-p[j+2]
    const a=p[k]-p[h],b=p[k+1]-p[h+1],c=p[k+2]-p[h+2]
    const x=Math.abs(v*c-w*b),y=Math.abs(w*a-u*c),z=Math.abs(u*b-v*a)
    const area=Math.hypot(x,y,z)
    suma+=area
    if(x>.99*area)areas[0]+=area
    if(y>.99*area)areas[1]+=area
    if(z>.99*area)areas[2]+=area
  }
  return suma?areas.map(n=>n/suma):areas
}

// En una lente montada, el relieve decae desde el centro, sube sobre el
// aro y vuelve a caer de forma abrupta al llegar al panel. Una esfera lisa
// y un iris pintado no cumplen esa secuencia en meridianos opuestos.
function lente(v,o){
  const {x,y,a,b}=o
  if(a<25||Math.abs(a/b-1)>.09||v.mask(x,y,.6*a,.6*b)<.97)return
  let apoyo=0
  for(let j=0;j<24;j++){
    const u=a*Math.cos(j*Math.PI/12),w=b*Math.sin(j*Math.PI/12)
    const altura=t=>v.dep(x+u*t,y+w*t,1)
    const surco=Math.min(altura(.29),altura(.33),altura(.36))
    const aro=Math.max(altura(.4),altura(.44),altura(.48))
    if(aro-surco>.017*a&&aro-altura(.56)>.07*a)apoyo++
  }
  return apoyo/24
}

export function detectarCarcasa(g,v,ojos,bocas){
  if(!ojos.length)return
  const ocupada=ocupacion(v)
  if(ocupada<.85)return
  const normales=orientaciones(g)
  const alineada=normales.reduce((s,n)=>s+n,0)
  if(alineada<.4||Math.min(...normales)<.045)return
  const lentes=ojos.map(o=>({o,apoyo:lente(v,o)})).filter(l=>l.apoyo>=.68)
  if(!lentes.length)return
  const repetidas=lentes.some(({o})=>lentes.some(({o:p})=>p!==o&&
    Math.abs(o.a-p.a)<.045*o.a&&Math.abs(o.b-p.b)<.045*o.b&&
    Math.abs(v.dep(o.x,o.y,1)-v.dep(p.x,p.y,1))<.035*o.a))
  const ranura=bocas.some(m=>m.kind==='lips'&&m.a>3.5*m.b&&
    m.evidence.fit>.93&&m.evidence.recess<.08&&Math.abs(m.curve)<.035*m.a)
  if(!repetidas&&!ranura)return
  return {rectangularity:ocupada,axisAreas:normales,alignedArea:alineada,
    ringSupport:lentes.map(l=>l.apoyo),repeated:repetidas,slot:ranura}
}
