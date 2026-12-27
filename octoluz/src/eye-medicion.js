// SPDX-License-Identifier: MIT
// Coordenadas leídas del GLB final en unidades del ancho ocular. Sumar
// tetraedros desde el centroide evita depender del desplazamiento de la
// cabeza. En superficies abiertas o cóncavas la cifra sólo es una estimación.
export function medirVolumen({xyz,esclera},poses,ancho){
  const indices=[...new Set(esclera)]
  if(!indices.length||esclera.length%3||!(ancho>0))return null
  function calcular(p){
    let x=0,y=0,z=0,suma=0
    for(const k of indices){x+=p[k*3];y+=p[k*3+1];z+=p[k*3+2]}
    x/=indices.length;y/=indices.length;z/=indices.length
    for(let i=0;i<esclera.length;i+=3){
      const a=3*esclera[i],b=3*esclera[i+1],c=3*esclera[i+2]
      const u=p[b]-x,v=p[b+1]-y,w=p[b+2]-z
      const U=p[c]-x,V=p[c+1]-y,W=p[c+2]-z
      suma+=Math.abs((p[a]-x)*(v*W-w*V)+(p[a+1]-y)*(w*U-u*W)+(p[a+2]-z)*(u*V-v*U))
    }
    return suma/6
  }
  const base=calcular(xyz)
  if(!(base>1e-12)||!Number.isFinite(base))return null
  let variacionMax=0
  for(const {p} of poses)variacionMax=Math.max(variacionMax,Math.abs(calcular(p)/base-1))
  if(!Number.isFinite(variacionMax))return null
  return {metodo:'tetraedros-absolutos/1',vertices:indices.length,triangulos:esclera.length/3,
    muestras:poses.length,reposoMM3:base*(ancho*1000)**3,variacionMax}
}

// Volver a ubicar cada apoyo en la proyección local del GLB de salida,
// sin leer las alturas ni la cara donante del constructor. Seguir ese
// punto material en todas las poses, incluso en los subfotogramas.
export function medirBanda({xyz,banda,epidermis,esclera},poses,ancho,inclinacion=0){
  const ang=inclinacion*Math.PI/180,C=Math.cos(ang),S=Math.sin(ang)
  const Y=k=>xyz[k+1]*C+xyz[k+2]*S,Z=k=>xyz[k+2]*C-xyz[k+1]*S
  const globo=new Set(esclera)
  let apoyos=0,maximo=0,media=0,deriva=0,minimo=Infinity,pruebas=0
  const faltante=()=>({apoyos,total:banda.length,incompleto:true})
  for(const id of banda){
    if(id<0)continue
    const n=3*id,x=xyz[n],y=Y(n)
    let frente=-Infinity,apoyo
    for(let i=0;i<epidermis.length;i+=3){
      if(++pruebas>12000000)return faltante()
      if(globo.has(epidermis[i]))continue
      const a=3*epidermis[i],b=3*epidermis[i+1],c=3*epidermis[i+2]
      if(x<Math.min(xyz[a],xyz[b],xyz[c])||x>Math.max(xyz[a],xyz[b],xyz[c]))continue
      const u=xyz[b]-xyz[a],v=Y(b)-Y(a),s=xyz[c]-xyz[a],t=Y(c)-Y(a)
      const D=u*t-s*v
      if(Math.abs(D)<1e-12)continue
      const j=((x-xyz[a])*t-(y-Y(a))*s)/D,k=((y-Y(a))*u-(x-xyz[a])*v)/D
      if(Math.min(j,k,1-j-k)<-1e-7)continue
      const z=Z(a)*(1-j-k)+j*Z(b)+k*Z(c)
      if(z>frente){frente=z;apoyo=[a,b,c,j,k]}
    }
    if(!apoyo)continue
    apoyos++
    const [a,b,c,j,k]=apoyo
    const hueco=Z(n)-frente
    minimo=Math.min(minimo,hueco);maximo=Math.max(maximo,hueco);media+=hueco
    for(const {p} of poses){
      const cambio=q=>p[q]-xyz[q]
      const d=q=>cambio(n+q)-((1-j-k)*cambio(a+q)+j*cambio(b+q)+k*cambio(c+q))
      deriva=Math.max(deriva,Math.hypot(d(0),d(1),d(2)))
    }
  }
  if(!apoyos||apoyos!==banda.length)return faltante()
  const mm=ancho*1000
  return {metodo:'apoyo-reproyectado/1',apoyos,total:banda.length,muestras:poses.length,
    minimoMM:minimo*mm,maximoMM:maximo*mm,mediaMM:media*mm/apoyos,derivaMaxMM:deriva*mm}
}
