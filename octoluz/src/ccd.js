// SPDX-License-Identifier: MIT
// CCD en [0,1]. Centros y vértices interpolados linealmente, radios constantes.
// Todas las posiciones relativas apuntan del segundo objeto al primero.
// En unidades de escena, dobles sin desbordamiento de productos intermedios.
// La tolerancia espacial escala con la geometría relativa. En una tangencia
// el error de tiempo puede ser mayor que en un cruce transversal.
const resta=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const por=(a,k)=>[a[0]*k,a[1]*k,a[2]*k]
const punto=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cruz=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const norma=a=>Math.hypot(a[0],a[1],a[2])
const unidad=a=>por(a,1/norma(a))
const limitar=t=>Math.max(0,Math.min(1,t))
const mezclar=(a,b,t)=>[(1-t)*a[0]+t*b[0],(1-t)*a[1]+t*b[1],(1-t)*a[2]+t*b[2]]
const tolerancia=64*Number.EPSILON

function validar(v){
  if(v?.length!==3||!Number.isFinite(v[0])||!Number.isFinite(v[1])||!Number.isFinite(v[2]))
    throw new TypeError('Se requieren tres coordenadas finitas')
  return v
}
function radio(r){
  if(!Number.isFinite(r)||r<0)throw new RangeError('Radio no válido')
  return r
}

// Si no hay separación que defina la normal, se elige la cara que se opone
// a la velocidad relativa. Entre centros coincidentes en reposo se usa +X.
function resultado(t,q,d,r,vel,fin,eps,cara){
  let normal
  if(d>eps)normal=unidad(q)
  else if(cara)normal=punto(cara,vel)>0?por(cara,-1):cara
  else normal=norma(vel)>0?unidad(por(vel,-1)):[1,0,0]
  const holguraFinal=Math.min(...fin.map(p=>punto(normal,p)))-r
  return {t,normal,profundidad:Math.max(0,r-d),holguraFinal,correccion:Math.max(0,-holguraFinal)}
}

// Vector a sumar al centro final de A. La componente tangente se mantiene.
// En un triángulo se separan los tres vértices respecto al plano de impacto.
// Puede sobrecorregir si rota. Tras modificar trayectorias hay que volver a
// barrer para verificar otros contactos. No calcula fricción ni restitución.
export function proyectarFinal(contacto,margen=0){
  if(!contacto)return [0,0,0]
  const ajuste=Math.max(0,radio(margen)-contacto.holguraFinal)
  return ajuste?por(contacto.normal,ajuste):[0,0,0]
}

export function esferas(a0,a1,ra,b0,b1,rb){
  const r=radio(radio(ra)+radio(rb))
  const p=resta(validar(a0),validar(b0)),fin=resta(validar(a1),validar(b1))
  const v=resta(fin,p),d=norma(p),rapidez=norma(v)
  const eps=tolerancia*Math.max(d,norma(fin),r)
  if(d<=r+eps)return resultado(0,p,d,r,v,[fin],eps)
  if(!rapidez||punto(p,v)>=0)return null
  // Distancia perpendicular a la recta y semilongitud de la cuerda.
  // La raíz de entrada se racionaliza para contactos cercanos al inicio.
  const eje=unidad(v),avance=-punto(p,eje),h=norma(cruz(p,eje))
  if(h>r+eps)return null
  const cuerda=Math.sqrt(Math.max(0,r-h)*(r+h))
  const entrada=(d-r)*(d+r)/(avance+cuerda)
  if(entrada>rapidez+eps)return null
  const t=limitar(entrada/rapidez),q=mezclar(p,fin,t)
  return resultado(t,q,norma(q),r,v,[fin],eps)
}

// Punto del triángulo relativo más cercano al origen. Si la cara se aplana
// hasta el error de redondeo, sus tres aristas cubren el caso de segmento,
// vértice repetido y colapso total sin ninguna división por un área nula.
function cercano(p,eps){
  const [a,b,c]=p,ab=resta(b,a),ac=resta(c,a),n=cruz(ab,ac),area=norma(n)
  let cara
  if(area>eps*Math.max(norma(ab),norma(ac))){
    cara=unidad(n)
    const u=punto(cruz(ac,a),cara)/area,v=punto(cruz(a,ab),cara)/area
    if(u>=0&&v>=0&&u+v<=1){
      const z=punto(a,cara)
      return {q:por(cara,z),d:Math.abs(z),pesos:[1-(u+v),u,v],cara}
    }
  }
  let mejor
  for(let i=0;i<3;i++){
    const j=(i+1)%3,lado=resta(p[j],p[i]),l2=punto(lado,lado)
    const f=l2?limitar(-punto(p[i],lado)/l2):0
    const q=mezclar(p[i],p[j],f),d=norma(q)
    if(!mejor||d<mejor.d){
      const pesos=[0,0,0]
      pesos[i]=1-f
      pesos[j]=f
      mejor={q,d,pesos,cara}
    }
  }
  return mejor
}

export function esferaTriangulo(a0,a1,r,t0,t1){
  validar(a0)
  validar(a1)
  radio(r)
  if(t0?.length!==3||t1?.length!==3)throw new TypeError('Se requieren tres vértices por triángulo')
  const ini=Array.from(t0,b=>resta(a0,validar(b))),fin=Array.from(t1,b=>resta(a1,validar(b)))
  const vel=fin.map((v,i)=>resta(v,ini[i]))
  const rapidez=Math.max(...vel.map(norma)),eps=tolerancia*Math.max(r,...ini.map(norma),...fin.map(norma))
  function evaluar(t){
    const p=t===0?ini:t===1?fin:ini.map((v,i)=>mezclar(v,fin[i],t))
    return {t,p,...cercano(p,eps)}
  }
  function contacto({t,q,d,pesos,cara}){
    const v=[0,1,2].map(j=>pesos[0]*vel[0][j]+pesos[1]*vel[1][j]+pesos[2]*vel[2][j])
    return {...resultado(t,q,d,r,v,fin,eps,cara),pesos}
  }
  const inicio=evaluar(0)
  if(inicio.d<=r+eps)return contacto(inicio)
  if(!rapidez)return null

  // Recorrido temporal de izquierda a derecha. Con pesos baricéntricos
  // fijos, |p(s)|² = (1-s)|pL|² + s|pH|² - s(1-s)|pH-pL|².
  // Sustituyendo por mínimos en los extremos y el máximo desplazamiento
  // se obtiene una cota inferior válida incluso si cambia la arista activa.
  function buscar(l,h){
    if(l.d<=r+eps)return contacto(l)
    const recorrido=(h.t-l.t)*rapidez,min=Math.min(l.d,h.d)
    if((min-r-eps/4)*(min+r)>recorrido*recorrido/4)return null
    // Plano de separación en el extremo izquierdo. Cada vértice tiene
    // proyección afín, así que ninguno puede cruzar antes del primer corte.
    const n=unidad(l.q)
    let corte=Infinity
    for(let i=0;i<3;i++){
      const a=punto(l.p[i],n)-r,b=punto(h.p[i],n)-r
      if(a<=eps/4){corte=0;break}
      if(b<=eps/4)corte=Math.min(corte,a/(a-b+eps/4))
    }
    if(corte===Infinity)return null
    const medio=(l.t+h.t)/2
    if(recorrido<=eps||medio===l.t||medio===h.t)
      return min<=r+2*eps?contacto(l.d<=h.d?l:h):null
    // Si el primer corte ya toca la esfera tenemos el primer impacto.
    // En otro caso se biseca, sin depender de un muestreo temporal fijo.
    if(corte>0){
      const c=corte>=1?h:evaluar(l.t+(h.t-l.t)*corte)
      if(c.d<=r+eps)return contacto(c)
    }
    const m=evaluar(medio)
    return buscar(l,m)??buscar(m,h)
  }
  return buscar(inicio,evaluar(1))
}
