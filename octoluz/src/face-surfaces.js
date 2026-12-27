// SPDX-License-Identifier: MIT
// Barrido de dos triángulos con sus seis vértices en movimiento afín.
// En un eje fijo, las nueve diferencias de proyecciones son afines.
// Si todas tienen el mismo signo en ambos extremos, se descarta TODO
// el intervalo. Un cambio de eje exige comprobar los dos extremos otra vez.
const siguientes=[3,6,0,12,15,9]
const escala=(a,b,c)=>Math.max(Math.abs(a),Math.abs(b),Math.abs(c))
// Los extremos estacionarios dividen la cúbica en tramos monótonos.
// Incluir esos extremos permite también encontrar las raíces dobles.
function raices(lista,a,b,c,d=0){
  if(d===0){
    if(c===0){
      const t=-a/b
      if(t>0&&t<1)lista.push(t)
      return
    }
    const r=b*b-4*a*c
    if(r<0){
      const t=-b/(2*c)
      if(t>0&&t<1)lista.push(t)
      return
    }
    const q=-.5*(b+(b<0?-1:1)*Math.sqrt(r))
    const x=q/c,y=a/q
    if(x>0&&x<1)lista.push(x)
    if(y>0&&y<1)lista.push(y)
    return
  }
  const cortes=[]
  raices(cortes,b,2*c,3*d)
  if(cortes[0]>cortes[1])cortes.reverse()
  cortes.push(1)
  let l=0,u=a
  for(const h of cortes){
    const v=a+h*(b+h*(c+h*d))
    if(u<0&&v>0||u>0&&v<0){
      let i=l,j=h
      for(let k=0;k<52;k++){
        const m=(i+j)*.5,w=a+m*(b+m*(c+m*d))
        if(!w){i=m;j=m;break}
        if((u<0)===(w<0))i=m
        else j=m
      }
      lista.push((i+j)*.5)
    }
    if(h<1)lista.push(h)
    l=h;u=v
  }
}
function detector(){
  const inicio=new Float64Array(18),fin=new Float64Array(18)
  const p=new Float64Array(18),q=new Float64Array(18)
  const lados=new Float64Array(18),normales=new Float64Array(6)
  let eps,separados,estatico
  function separa(v,x,y,z,tol){
    const b=v[3]*x+v[4]*y+v[5]*z,c=v[6]*x+v[7]*y+v[8]*z
    const d=v[9]*x+v[10]*y+v[11]*z,e=v[12]*x+v[13]*y+v[14]*z,f=v[15]*x+v[16]*y+v[17]*z
    if(Math.min(d,e,f)-Math.max(0,b,c)>tol)return 1
    if(Math.min(0,b,c)-Math.max(d,e,f)>tol)return -1
    return 0
  }
  function eje(x,y,z){
    const tol=eps*(Math.abs(x)+Math.abs(y)+Math.abs(z))
    const lado=separa(p,x,y,z,tol)
    if(!lado)return false
    separados=true
    return estatico||lado===separa(q,x,y,z,tol)
  }
  function cruz(u,i,v,j){
    return eje(u[i+1]*v[j+2]-u[i+2]*v[j+1],u[i+2]*v[j]-u[i]*v[j+2],u[i]*v[j+1]-u[i+1]*v[j])
  }
  function descartar(){
    separados=false
    if(eje(0,0,1)||eje(0,1,0)||eje(1,0,0))return true
    let degenerado=false
    for(let i=0;i<18;i+=3){
      const j=siguientes[i/3]
      for(let d=0;d<3;d++)lados[i+d]=p[j+d]-p[i+d]
    }
    // Normales de caras y nueve productos de aristas (teorema SAT).
    for(let i=0;i<=9;i+=9){
      const x=lados[i+1]*lados[i+5]-lados[i+2]*lados[i+4]
      const y=lados[i+2]*lados[i+3]-lados[i]*lados[i+5]
      const z=lados[i]*lados[i+4]-lados[i+1]*lados[i+3]
      if(eje(x,y,z))return true
      const n=i/3
      normales[n]=x;normales[n+1]=y;normales[n+2]=z
      if(escala(x,y,z)<=eps*Math.max(escala(lados[i],lados[i+1],lados[i+2]),
        escala(lados[i+3],lados[i+4],lados[i+5])))degenerado=true
    }
    for(let i=0;i<9;i+=3)for(let j=9;j<18;j+=3)if(cruz(lados,i,lados,j))return true
    // En un plano común hacen falta además las normales de lado en el plano.
    for(let i=0;i<18;i+=3)if(cruz(lados,i,normales,0)||cruz(lados,i,normales,3))return true
    if(degenerado){
      // Segmentos paralelos, puntos y caras colapsadas. Probar también
      // la dirección de cada lado y la distancia a su recta soporte.
      for(let i=0;i<18;i+=3){
        const x=lados[i],y=lados[i+1],z=lados[i+2],r=x*x+y*y+z*z
        if(!r)continue
        if(eje(x,y,z))return true
        const primera=i<9?9:0
        for(let j=primera;j<primera+9;j+=3){
          const a=p[j]-p[i],b=p[j+1]-p[i+1],c=p[j+2]-p[i+2],d=x*a+y*b+z*c
          if(eje(r*a-x*d,r*b-y*d,r*c-z*d))return true
        }
      }
    }
    return false
  }
  const v=new Float64Array(18),tiempos=[]
  let coplanares,colineales,umbral
  // (j-i) × (k-i) es cuadrático. Su producto con (m-i) es el
  // volumen orientado (por seis), cúbico para vértices afines.
  function evento(i,j,k,m){
    const a=inicio[j]-inicio[i],b=inicio[j+1]-inicio[i+1],c=inicio[j+2]-inicio[i+2]
    const x=inicio[k]-inicio[i],y=inicio[k+1]-inicio[i+1],z=inicio[k+2]-inicio[i+2]
    const da=v[j]-v[i],db=v[j+1]-v[i+1],dc=v[j+2]-v[i+2]
    const dx=v[k]-v[i],dy=v[k+1]-v[i+1],dz=v[k+2]-v[i+2]
    const X=b*z-c*y,Y=c*x-a*z,Z=a*y-b*x
    const U=b*dz+db*z-c*dy-dc*y,V=c*dx+dc*x-a*dz-da*z,W=a*dy+da*y-b*dx-db*x
    const R=db*dz-dc*dy,S=dc*dx-da*dz,T=da*dy-db*dx
    if(m===undefined){
      const u=escala(X,U,R),w=escala(Y,V,S),s=escala(Z,W,T)
      if(escala(u,w,s)<=umbral)colineales=true
      if(u>=w&&u>=s)raices(tiempos,X,U,R)
      else if(w>=s)raices(tiempos,Y,V,S)
      else raices(tiempos,Z,W,T)
      return
    }
    const e=inicio[m]-inicio[i],f=inicio[m+1]-inicio[i+1],g=inicio[m+2]-inicio[i+2]
    const de=v[m]-v[i],df=v[m+1]-v[i+1],dg=v[m+2]-v[i+2]
    const A=X*e+Y*f+Z*g,B=U*e+V*f+W*g+X*de+Y*df+Z*dg
    const C=R*e+S*f+T*g+U*de+V*df+W*dg,D=R*de+S*df+T*dg
    if(Math.max(escala(A,B,C),Math.abs(D))<=umbral)coplanares=true
    raices(tiempos,A,B,C,D)
  }
  function buscar(rango){
    estatico=false
    p.set(inicio);q.set(fin)
    if(descartar())return null
    if(!separados)return {t:0}
    for(let i=0;i<18;i++)v[i]=fin[i]-inicio[i]
    tiempos.length=0
    tiempos.push(1)
    coplanares=false;colineales=false
    umbral=eps*rango*rango
    // Seis casos vértice-cara y nueve arista-arista. En el primer
    // contacto deben ser coplanarios los cuatro puntos implicados.
    for(let i=0;i<9;i+=3){
      evento(0,3,6,9+i);evento(9,12,15,i)
      for(let j=9;j<18;j+=3)evento(i,siguientes[i/3],j,siguientes[j/3])
    }
    if(coplanares){
      // Si un volumen es idénticamente nulo, buscar los contactos
      // vértice-arista y, para rectas coincidentes, vértice-vértice.
      umbral=eps*rango
      for(let i=0;i<9;i+=3)for(let j=9;j<18;j+=3){
        evento(i,siguientes[i/3],j);evento(j,siguientes[j/3],i)
      }
      if(colineales)for(let i=0;i<9;i+=3)for(let j=9;j<18;j+=3)
        for(let d=0;d<3;d++)raices(tiempos,inicio[i+d]-inicio[j+d],v[i+d]-v[j+d],0)
    }
    // La coplanaridad es necesaria pero no suficiente. Verificar los
    // triángulos completos en cada instante, incluso en los colapsos.
    tiempos.sort((a,b)=>a-b)
    estatico=true
    let anterior=-1
    for(const t of tiempos){
      if(anterior===t)continue
      anterior=t
      for(let i=3;i<18;i++)p[i]=t===1?fin[i]:inicio[i]+v[i]*t
      if(!descartar())return {t}
    }
    return null
  }
  function evaluar(a0,a1,b0,b1,A,B){
    let rango=0
    for(let k=0;k<6;k++){
      const i=k<3?A[k]:B[k-3]
      for(let d=0;d<3;d++){
        const j=3*k+d
        inicio[j]=(k<3?a0:b0)[i+d]-a0[A[0]+d]
        fin[j]=(k<3?a1:b1)[i+d]-a1[A[0]+d]
        rango=escala(rango,inicio[j],fin[j])
      }
    }
    eps=rango*1e-10
    return buscar(rango)
  }
  return evaluar
}

// Interfaz escalar para experimentos. Cada cara es una lista de tres xyz.
export function triangulos(a0,a1,b0,b1){
  const datos=[a0,a1,b0,b1].map(t=>{
    if(t?.length!==3||!Array.from(t).every(v=>v?.length===3&&Array.from(v).every(Number.isFinite)))
      throw new TypeError('Se requieren triángulos con tres vértices xyz finitos')
    return Float64Array.from(Array.from(t).flatMap(v=>Array.from(v)))
  })
  return detector()(...datos,[0,3,6],[0,3,6])
}

// La pertenencia es inclusiva. Entra cada cara incidente a un vértice
// etiquetado, incluso si la mayoría de sus vértices no tiene etiqueta.
function region(malla,clases,parpado=false){
  const {tri,ids,local}=malla,caras=[],indices=new Set()
  const base=parpado?ids.indexOf(15):-1
  const rejilla=base>=0&&(ids.length-base)%(49*17)===0
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(!clases.includes(ids[a])&&!clases.includes(ids[b])&&!clases.includes(ids[c]))continue
    const cara=[3*a,3*b,3*c]
    cara.numero=i/3
    cara.caja=new Float64Array(6)
    if(rejilla){
      // face-lids entierra expresamente los vértices con r>.92 o |t|>.89.
      cara.remate=[a,b,c].some(j=>{
        const k=j-base,fila=Math.floor(k/49)%17
        const r=Math.floor(k/(49*17))%2===0?16-fila:fila
        return r/16>.92||Math.abs((k%49)/24-1)>.89
      })
    }
    caras.push(cara)
    indices.add(3*a);indices.add(3*b);indices.add(3*c)
  }
  return {malla,caras,indices:[...indices],p:new Float64Array(local.length),q:new Float64Array(local.length)}
}
function deformar(z,w){
  const {local,formas,unidad}=z.malla
  const temp=z.p
  z.p=z.q;z.q=temp
  for(const i of z.indices){
    let x=local[i],y=local[i+1],d=local[i+2]
    for(let k=0;k<formas.length;k++)if(w[k]){
      const t=w[k]/unidad,f=formas[k]
      x+=t*f[i];y+=t*f[i+1];d+=t*f[i+2]
    }
    z.q[i]=x;z.q[i+1]=y;z.q[i+2]=d
  }
}
function encerrar({p,q,caras}){
  for(const cara of caras)for(let d=0;d<3;d++){
    const a=cara[0]+d,b=cara[1]+d,c=cara[2]+d
    cara.caja[d]=Math.min(p[a],p[b],p[c],q[a],q[b],q[c])
    cara.caja[d+3]=Math.max(p[a],p[b],p[c],q[a],q[b],q[c])
  }
}
function disjuntas(a,b){
  return a[2]>b[5]||a[5]<b[2]||a[0]>b[3]||a[3]<b[0]||a[1]>b[4]||a[4]<b[1]
}
// BVH equilibrada por mediana en el eje largo. Se conserva la topología
// y se recalculan las cajas barridas en cada par de claves.
function jerarquia(caras){
  const caja=new Float64Array(6)
  if(caras.length<=6)return {caja,caras}
  let eje=0,ancho=-1
  for(let d=0;d<3;d++){
    let min=Infinity,max=-Infinity
    for(const c of caras){
      min=Math.min(min,c.caja[d]);max=Math.max(max,c.caja[d+3])
    }
    if(max-min>ancho){ancho=max-min;eje=d}
  }
  caras.sort((a,b)=>a.caja[eje]+a.caja[eje+3]-b.caja[eje]-b.caja[eje+3])
  const n=caras.length>>1
  return {caja,hijos:[jerarquia(caras.slice(0,n)),jerarquia(caras.slice(n))]}
}
function actualizar(nodo){
  const {caja,hijos,caras}=nodo
  caja.fill(Infinity,0,3);caja.fill(-Infinity,3)
  for(const c of hijos??caras){
    if(hijos)actualizar(c)
    for(let d=0;d<3;d++){
      caja[d]=Math.min(caja[d],c.caja[d])
      caja[d+3]=Math.max(caja[d+3],c.caja[d+3])
    }
  }
}
function visitar(a,nodo,probar){
  if(disjuntas(a.caja,nodo.caja))return
  if(nodo.hijos){
    visitar(a,nodo.hijos[0],probar);visitar(a,nodo.hijos[1],probar)
  }else for(const b of nodo.caras)if(!disjuntas(a.caja,b.caja))probar(a,b)
}

// A debe quedar por delante de B (o por encima si son labios).
// Todas las diferencias son afines. Separar las nueve en ambas claves
// basta para garantizar separación durante el tramo en ese eje fijo.
function propuesta(A,B,a,b,p,q,canal,eje){
  const da=A.malla.formas[canal],db=B.malla.formas[canal]
  let exceso=0
  for(const i of a)for(const j of b){
    const falta=q[j+eje]-p[i+eje]+.001
    if(falta<=0)continue
    const ganancia=da[i+eje]/A.malla.unidad-db[j+eje]/B.malla.unidad
    if(ganancia>1e-9)exceso=Math.max(exceso,falta/ganancia)
  }
  return exceso
}
function contiguas(a,b){
  for(const i of a)for(const j of b)if(i===j)return true
  return false
}
function cosidas(A,B,a,b,t){
  for(const i of a)for(const j of b){
    let d=0
    for(let k=0;k<3;k++){
      const x=A.p[i+k]-B.p[j+k],y=A.q[i+k]-B.q[j+k]
      d=Math.max(d,Math.abs((1-t)*x+t*y))
    }
    if(d<1e-6&&A.malla.local[i]===B.malla.local[j]&&A.malla.local[i+1]===B.malla.local[j+1]&&
      A.malla.local[i+2]===B.malla.local[j+2])return true
  }
  return false
}
function zona(A,B,poses,canal,tipo,aplicar){
  const labios=tipo==='labios',ojos=tipo==='parpados',eje=labios?1:2
  const detectar=detector()
  let arbol
  function barrer(cambios){
    const iniciales=new Map()
    const s={carasA:A.caras.length,carasB:B.caras.length,intervalos:0,pruebas:0,contactos:0,
      intermedios:0,primero:null,limites:0,adyacentes:0,costuras:0,
      remates:0,heredados:0,alInicio:0}
    if(!A.caras.length||!B.caras.length)return s
    let f,previo=false
    function probar(a,b){
      if(labios&&contiguas(a,b)){s.adyacentes++;return}
      s.pruebas++
      const hit=detectar(A.p,A.q,B.p,B.q,a,b)
      if(!hit)return
      const t=hit.t
      if(ojos&&a.remate){s.remates++;return}
      if(labios&&cosidas(A,B,a,b,t)){s.costuras++;return}
      // Un contacto de partida deja de estar exento al separarse.
      const id=a.numero*B.malla.tri.length+b.numero
      if(!t&&(f===1||iniciales.get(id)===f-1)){
        iniciales.set(id,f);s.heredados++;return
      }
      s.contactos++
      if(!t)s.alInicio++
      if(t>1e-7&&t<1-1e-7)s.intermedios++
      if(s.primero===null||f-1+t<s.primero)s.primero=f-1+t
      if(!cambios)return
      const x=poses[f-1][canal]+propuesta(A,B,a,b,A.p,B.p,canal,eje)
      const y=poses[f][canal]+propuesta(A,B,a,b,A.q,B.q,canal,eje)
      if(Math.max(x,y)>1.00001)s.limites++
      cambios[f-1]=Math.max(cambios[f-1],Math.min(1,x))
      cambios[f]=Math.max(cambios[f],Math.min(1,y))
    }
    for(f=1;f<poses.length;f++){
      // Abierto a abierto, el párpado plegado carece de superficie.
      if(ojos&&!poses[f-1][6]&&!poses[f][6]){previo=false;continue}
      s.intervalos++
      if(!previo){deformar(A,poses[f-1]);deformar(B,poses[f-1])}
      previo=true
      deformar(A,poses[f]);deformar(B,poses[f])
      encerrar(A);encerrar(B)
      arbol??=jerarquia(B.caras.slice())
      actualizar(arbol)
      for(const cara of A.caras)visitar(cara,arbol,probar)
    }
    return s
  }
  const original=Float64Array.from(poses,w=>w[canal]),cambios=original.slice()
  const s=barrer(aplicar?cambios:null)
  s.ajustes=0;s.restantes=s.contactos
  if(!aplicar||!s.contactos)return s
  for(let i=0;i<poses.length;i++)if(cambios[i]>original[i]+1e-7){
    poses[i][canal]=cambios[i];s.ajustes++
  }
  if(s.ajustes){
    const fin=barrer(null)
    s.propuesta=fin.contactos
    if(fin.contactos<s.contactos)s.restantes=fin.contactos
    else{
      for(let i=0;i<poses.length;i++)poses[i][canal]=original[i]
      s.ajustes=0
    }
  }
  return s
}
function parpados(ext,int,poses,canal,aplicar){
  return zona(region(int,[15],true),region(ext,[2,3,5]),poses,canal,'parpados',aplicar)
}
export function revisarParpadosSuperficie(ext,int,perfil,poses,canal){
  return parpados(ext,int,poses,canal,false)
}
export function superficies(ext,int,perfil,datos,poses,primerCanal,aplicar=true){
  const labios=zona(region(ext,[6]),region(ext,[11]),poses,primerCanal,'labios',aplicar)
  const dientes=zona(region(ext,[6,11]),region(int,[7]),poses,primerCanal+1,'dientes',aplicar)
  return {intervalos:poses.length-1,labios,dientes,parpados:parpados(ext,int,poses,primerCanal+2,aplicar)}
}
