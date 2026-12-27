// SPDX-License-Identifier: MIT
// En zapatos convexos muy escasamente apoyados se comprime la suela de
// manera monótona. No se agranda el umbral del auditor ni se inventan
// vértices de contacto. Requiere una banda baja y ancha a ambos lados.
export function acondicionarPlantas(P,h,N){
  if(!(h>0&&Number.isFinite(h)&&P.length%3===0))throw Error('Plantas sin coordenadas válidas')
  const lados=[[],[]]
  for(let k=0;k<P.length;k+=3)if(P[k+1]<h*.054)lados[Number(P[k]<0)].push(k)
  return lados.map((indices,i)=>{
    const y=indices.reduce((s,k)=>Math.min(s,P[k+1]),Infinity)
    const banda=r=>indices.filter(k=>P[k+1]-y<=r*h)
    const ancho=(a,j)=>a.length?a.reduce((s,k)=>Math.max(s,P[k+j]),-Infinity)-a.reduce((s,k)=>Math.min(s,P[k+j]),Infinity):0
    const base=banda(.001)
    let cerca=banda(.00355)
    const estado={lado:i?'Right':'Left',antes:base.length,despues:base.length,modificados:0,maximo:0}
    // Apoyo sólo en puntera. Buscar un segundo contacto posterior
    // dentro del primer 1,2 % de estatura y exigir anchura suficiente
    // también en ese extremo antes de asentar el calzado.
    let radio=.00355
    let inclinado=ancho(cerca,2)<.084*h&&ancho(base,2)<.04*h&&cerca.length>=12
    // Una costura UV puede repetir el único apoyo varias veces. También
    // puede quedar una fila diagonal muy larga y casi sin superficie.
    // Medir la dispersión en el eje menor, sin contar la costura dos veces.
    const unicos=a=>[...new Map(a.map(k=>[P[k]+','+P[k+2],k])).values()]
    function espesor(ks){
      let x=0,z=0,xx=0,zz=0,xz=0,n=0
      for(const k of ks){
        const dx=P[k]-x,dz=P[k+2]-z
        n++;x+=dx/n;z+=dz/n
        xx+=dx*(P[k]-x);zz+=dz*(P[k+2]-z);xz+=dx*(P[k+2]-z)
      }
      return n?Math.sqrt(Math.max(0,xx+zz-Math.hypot(xx-zz,2*xz))/(2*n)):0
    }
    const suelo=unicos(base),eje=espesor(suelo)
    if(eje<.004*h&&y>=-.005*h&&y<=.02*h){
      for(const radioBajo of [.006,.009,.012]){
        const bajos=banda(radioBajo),ks=unicos(bajos)
        const l=ancho(ks,2),a=ancho(ks,0)
        if(ks.length<30||l<.094*h||l>.20*h||a<.031*h||a>.102*h)continue
        const z=ks.reduce((m,k)=>Math.min(m,P[k+2]),Infinity)
        const extremos=[ks.filter(k=>P[k+2]<z+.35*l),ks.filter(k=>P[k+2]>z+.65*l)]
        if(extremos.some(g=>g.length<7||ancho(g,0)<.021*h)||espesor(ks)<.009*h)continue
        estado.apoyo={unicos:suelo.length,espesor:eje,extremos:extremos.map(g=>g.length)}
        cerca=bajos;radio=radioBajo;inclinado=true
        break
      }
    }
    if(inclinado&&!estado.apoyo){
      const bajos=banda(.012)
      const talon=bajos.reduce((z,k)=>Math.min(z,P[k+2]),Infinity)
      const atras=bajos.filter(k=>P[k+2]-talon<.025*h)
      if(ancho(bajos,2)<.1*h||ancho(atras,0)<.021*h||atras.length<6)return estado
      radio=.012
      cerca=bajos
    }
    const largo=ancho(cerca,2),anchoPie=ancho(cerca,0)
    if(y<-.005*h||y>.02*h||cerca.length<9||largo<.084*h||largo>.25*h||anchoPie<.022*h||anchoPie>.13*h)return estado
    if(!estado.apoyo&&ancho(base,2)>.52*largo&&ancho(base,0)>.49*anchoPie&&base.length>=8)return estado
    // Derivada positiva en toda la banda. En el empalme superior se
    // recuperan exactamente tanto las posiciones como las normales.
    const a=radio*h
    const b=estado.apoyo?Math.min(3*a,.054*h-y):h*(inclinado?.038:.012)
    const s=estado.apoyo ? .00091/radio : inclinado ? .072 : .165
    estado.banda=radio
    for(const k of indices){
      const t=P[k+1]-y
      if(t>=b)continue
      const u=Math.max(0,(t-a)/(b-a)),f=u*u*(3-2*u)
      const r=s+(1-s)*f
      const derivada=r+t*(1-s)*6*u*(1-u)/(b-a)
      if(N?.length===P.length){
        const x=N[k],z=N[k+2],ny=N[k+1]/derivada
        const l=Math.hypot(x,ny,z)||1
        N[k]=x/l;N[k+1]=ny/l;N[k+2]=z/l
      }
      if(!t)continue
      P[k+1]=y+r*t
      estado.modificados++
      estado.maximo=Math.max(estado.maximo,t*(1-r))
    }
    estado.despues=banda(.001).length
    return estado
  })
}
