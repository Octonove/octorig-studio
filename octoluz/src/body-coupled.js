// SPDX-License-Identifier: MIT
// Dinámica inversa con proyección simultánea de presión, carga y articulaciones.
// Todas las longitudes del problema se expresan en metros, y los tiempos en s.
import {bandas} from './body-balance.js'
import {contorno,distribuir} from './body-forces.js'
const g=9.81
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))

// Distancia euclídea al polígono real, o a una copia interna del mismo para
// conservar reserva frente al redondeo de claves. No modifica la huella.
export function huellaConvexa(puntos,reserva=0){
  const vertices=contorno(puntos)
  if(vertices.length<3)return null
  let cx=0,cz=0
  for(const p of vertices){cx+=p.x/vertices.length;cz+=p.z/vertices.length}
  const v=vertices.map(p=>({x:p.x+(cx-p.x)*reserva,z:p.z+(cz-p.z)*reserva}))
  return (x,z)=>{
    let fuera=false,min=Infinity,dx=0,dz=0
    for(let i=0;i<v.length;i++){
      const a=v[i],b=v[(i+1)%v.length],u=b.x-a.x,w=b.z-a.z
      const rx=x-a.x,rz=z-a.z
      if(u*rz<w*rx)fuera=true
      const t=limitar((rx*u+rz*w)/(u*u+w*w||1),0,1)
      const xx=u*t-rx,zz=w*t-rz,d=xx*xx+zz*zz
      if(d<min){min=d;dx=xx;dz=zz}
    }
    return fuera?{x:dx,z:dz,d:Math.sqrt(min)}:{x:0,z:0,d:0}
  }
}

// Reacción resultante y momento sobre el plano de referencia y=0.
// El peso w se aplica a la aceleración material de cada punto. Si un
// objeto pasa del soporte a la mano, w representa la fracción transferida.
export function reaccion(p,q,r,pesos,fps){
  let x=0,y=0,z=0,mx=0,mz=0
  const T=fps*fps
  for(let k=0;k<pesos.length;k++){
    const w=pesos[k]
    if(!w)continue
    const a=p[k],b=q[k],c=r[k]
    const fx=w*T*(a.x-2*b.x+c.x),fy=w*(g+T*(a.y-2*b.y+c.y)),fz=w*T*(a.z-2*b.z+c.z)
    x+=fx;y+=fy;z+=fz
    mx+=b.x*fy-b.y*fx
    mz+=b.z*fy-b.y*fz
  }
  return {x,y,z,mx,mz}
}

// Verificación independiente. No se recorta una presión inviable, ni se
// confunde el vuelo intencional con un suelo que ejerce tracción.
export function auditarFisica(filas,{fps,patas,vuelo=[],mu=.72,masaKg=0}){
  const aire=new Set(vuelo),muestras=[]
  const a={muestras:0,vuelo:0,sinReparto:0,sinCompresion:0,excesosFriccion:0,
    errorPresionMax:0,friccionNecesaria:0,friccionDisponible:mu,masaKg,contactosEnVuelo:0,
    residuoVuelo:0,sinPoligono:0,minNormal:null,maxNormal:null}
  for(let i=1;i<filas.length-1;i++){
    const {soporte,p,pesos}=filas[i]
    const {x,y,z,mx,mz}=reaccion(filas[i-1].p,p,filas[i+1].p,pesos,fps)
    if(aire.has(i)){
      a.vuelo++
      if(soporte.length)a.contactosEnVuelo++
      a.residuoVuelo=Math.max(a.residuoVuelo,Math.hypot(x,y,z))
      continue
    }
    a.muestras++
    const presion=y>0?{x:mx/y,z:mz/y}:null
    const borde=huellaConvexa(soporte)
    const friccion=y>0?Math.hypot(x,z)/y:null
    if(!borde)a.sinPoligono++
    if(!presion)a.sinCompresion++
    const reparto=presion&&distribuir(soporte,presion,patas)
    if(!reparto)a.sinReparto++
    if(presion&&borde)a.errorPresionMax=Math.max(a.errorPresionMax,borde(presion.x,presion.z).d)
    if(friccion!==null){
      if(friccion>mu)a.excesosFriccion++
      a.friccionNecesaria=Math.max(a.friccionNecesaria,friccion)
    }
    a.minNormal=Math.min(a.minNormal??y,y);a.maxNormal=Math.max(a.maxNormal??y,y)
    muestras.push({frame:i,reaccion:[x,y,z],presion:presion?[presion.x,presion.z]:null,
      normalPorApoyo:reparto?.map(t=>t*y)??null,friccion})
  }
  a.viable=a.muestras>0&&!a.sinReparto&&!a.sinCompresion&&!a.excesosFriccion&&!a.contactosEnVuelo&&a.residuoVuelo<.002
  return {...a,unidades:'m, N/kg corporal',serie:muestras}
}
export function resumenFisico(medicion,report,ajuste){
  const {serie,...resumen}=medicion
  const excesosArticulares=report.limites?.filter(q=>!q.cumple).length??0
  const {maxAngulo}=report
  return {...resumen,maxAngulo,excesosArticulares,iteraciones:ajuste?.historial.length??0,
    viable:resumen.viable&&!excesosArticulares&&maxAngulo<22&&report.errorIKMax<.005}
}

// El Jacobiano contiene la cinemática real de la cadena IK (incluye manos y
// cabeza). Se diferencia cada pose una sola vez. Las ecuaciones de fuerza y
// momento que acoplan i-1, i e i+1 se diferencian de forma analítica.
export function acoplar({n,fps,D,leer,mover,soportes,escala,mu=.72,maxPasos=8,transferencia=false,vuelos}){
  const T=fps*fps,acum=new Float64Array(n*D)
  const bordes=soportes.map(q=>huellaConvexa(q,.115))
  // En carrera el arco en el aire depende de los dos contactos extremos.
  // Los tramos enlazados expanden la banda de derivadas solo hasta el
  // extremo opuesto. La velocidad horizontal no se reinicia al despegar.
  const enlazar=vuelos?.some(Boolean)
  const tramo=i=>vuelos?.[i]
  const inicio=i=>tramo(i-1)?.a??(i-1),fin=i=>tramo(i+1)?.b??(i+1)
  let banda=transferencia?7:3
  if(enlazar)for(let i=1;i<n-1;i++)if(!tramo(i))banda=Math.max(banda,1+fin(i)-inicio(i))
  function centro(p,pesos){
    const c=p[0].clone().set(0,0,0)
    for(let k=0;k<pesos.length;k++)if(pesos[k])c.addScaledVector(p[k],pesos[k])
    return c
  }
  const historial=[]
  function evaluar(filas,J,sistema){
    let coste=0,max=0,violaciones=0
    function principio(i,R,valor,peso=1){
      coste+=peso*valor*valor
      if(sistema)sistema.termino(i,R,valor,peso)
    }
    for(let i=1;i<n-1;i++){
      const {p,modelos,quieto,limites}=filas[i],borde=bordes[i]
      const prev=filas[i-1].p,next=filas[i+1].p
      if(limites&&!tramo(i))for(let k=0;k<limites.length;k++){
        if(limites[k]>=0)continue
        const R=J?J[i].map(v=>v.limites[k]):null
        principio(i*D,R,-limites[k],1.3)
      }
      if(quieto&&borde){
        const {x,z,d}=borde(p[0].x,p[0].z)
        if(d>0){
          principio(i*D,J?J[i].map(v=>v.p[0].x):null,x,.38)
          principio(i*D,J?J[i].map(v=>v.p[0].z):null,z,.38)
        }
      }
      if(!borde)continue
      // Durante el traslado del objeto, combinar la presión instantánea
      // con el centro de presión estimado tras filtrar el centro de masa.
      // Al repartir carga entre dos apoyos se usan siete instantes reales.
      if(transferencia){
        const a=[0,1,4,6,4,1,0],b=[1,2,-1,-4,-1,2,1]
        const indices=a.map((_,k)=>limitar(i-3+k,0,n-1))
        const c=p[0].clone().set(0,0,0),ac=c.clone()
        for(const [k,l] of indices.entries()){
          c.addScaledVector(filas[l].p[0],a[k]/16)
          ac.addScaledVector(filas[l].p[0],T*b[k]/16)
        }
        const d=borde(c.x-ac.x*c.y/g,c.z-ac.z*c.y/g)
        const reserva=quieto?.003:.014
        if(d.d>reserva){
          const factor=1-reserva/d.d
          for(const eje of ['x','z']){
            const R=J&&new Float64Array((indices[6]-indices[0]+1)*D)
            if(J)for(const [k,l] of indices.entries())for(let j=0;j<D;j++){
              const dp=J[l][j].p[0]
              R[(l-indices[0])*D+j]+=((a[k]-T*b[k]*c.y/g)*dp[eje]-a[k]*dp.y*ac[eje]/g)/16
            }
            principio(indices[0]*D,R,d[eje]*factor,.65)
          }
        }
      }
      for(const pesos of modelos){
        const {x,y,z,mx,mz}=reaccion(prev,p,next,pesos,fps)
        const px=mx/Math.max(1,y),pz=mz/Math.max(1,y),d=borde(px,pz)
        const cx=px+d.x,cz=pz+d.z
        const h=Math.hypot(x,z)
        const falta=Math.max(0,1.1-y)
        const fric=Math.max(0,h-y*mu*.94)
        const error=Math.max(d.d,falta/g,fric/g)
        max=Math.max(max,error)
        if(error>.00001)violaciones++
        const izq=inicio(i),der=fin(i),ancho=(der-izq+1)*D
        const RX=J&&new Float64Array(ancho),RZ=J&&new Float64Array(ancho)
        const RF=J&&fric&&new Float64Array(ancho),RY=J&&falta&&new Float64Array(ancho)
        if(J)for(let l=-1;l<=1;l++){
          const vuelo=tramo(i+l)
          for(const indice of (vuelo?[vuelo.a,vuelo.b]:[i+l]))for(let j=0;j<D;j++){
            const dp=J[indice][j].p,t=(l?1:-2)*T
            // La traslación de cada punto suspendido es la variación del
            // centro de masa ponderada por la fracción de vuelo restante.
            const comun=vuelo&&centro(dp,vuelo.pesos).multiplyScalar(indice===vuelo.a?1-vuelo.u:vuelo.u)
            let a=0,b=0,c=0,u=0,v=0
            for(let k=0;k<pesos.length;k++){
              const w=pesos[k]
              if(!w)continue
              const r=comun||dp[k],q=p[k]
              a+=w*t*r.x;b+=w*t*r.y;c+=w*t*r.z
              u+=w*t*((q.x-cx)*r.y-q.y*r.x)
              v+=w*t*((q.z-cz)*r.y-q.y*r.z)
              if(!l){
                const antes=prev[k],despues=next[k]
                const fy=g+T*(antes.y-2*q.y+despues.y)
                u+=w*(r.x*fy-r.y*T*(antes.x-2*q.x+despues.x))
                v+=w*(r.z*fy-r.y*T*(antes.z-2*q.z+despues.z))
              }
            }
            const m=(indice-izq)*D+j
            RX[m]+=u/g;RZ[m]+=v/g
            if(RY)RY[m]+=b/g
            if(RF)RF[m]+=(.94*mu*b-(a*x+c*z)/(h||1))/g
          }
        }
        // El residuo se mide como momento sobre la proyección admisible.
        // Evita dividir la derivada por reacciones casi nulas en un salto.
        principio(izq*D,RX,(cx*y-mx)/g,d.d?1:.0017)
        principio(izq*D,RZ,(cz*y-mz)/g,d.d?1:.0017)
        if(falta)principio(izq*D,RY,falta/g,1.25)
        if(fric)principio(izq*D,RF,fric/g,1.25)
      }
    }
    return {coste,max,violaciones}
  }
  const muestra=()=>{
    const filas=Array.from({length:n},(_,i)=>leer(i))
    if(enlazar)for(let i=1;i<n-1;i++)if(tramo(i)){
      const {a,b,u,pesos}=tramo(i)
      const delta=centro(filas[a].p,pesos).lerp(centro(filas[b].p,pesos),u)
      delta.y+=.5*g*(i-a)*(b-i)/T
      delta.sub(centro(filas[i].p,pesos))
      for(const punto of filas[i].p)punto.add(delta)
    }
    return filas
  }
  let datos=muestra(),base=evaluar(datos)
  for(let iter=0;iter<maxPasos;iter++){
    historial.push(base)
    if(base.coste<1e-10*escala**2)break
    const J=datos.map(({p,limites},i)=>Array.from({length:D},(_,j)=>{
      if(tramo(i))return null
      mover(i,j,.004)
      const v=leer(i)
      mover(i,j,-.004)
      return {p:v.p.map((q,k)=>q.sub(p[k]).multiplyScalar(250)),
        limites:v.limites?.map((q,k)=>(q-limites[k])*250)}
    }))
    const v=new Float64Array(D+1),a=new Float64Array(2*D+1)
    v[0]=-1;v[D]=1;a[0]=a[2*D]=1;a[D]=-2
    const pasoLineal=amortiguacion=>{
      const sistema=bandas(n*D,banda*D)
      evaluar(datos,J,sistema)
      for(let k=0;k<n*D;k++){
        sistema.termino(k,[1],-acum[k],.00000024)
        if(amortiguacion)sistema.termino(k,[1],0,amortiguacion)
        if(k>=D)sistema.termino(k-D,v,acum[k-D]-acum[k],.0000028*(fps/24)**2)
        if(k>=2*D)sistema.termino(k-2*D,a,2*acum[k-D]-acum[k]-acum[k-2*D],.000022*(fps/24)**4)
      }
      return sistema.resolver()
    }
    let dx=pasoLineal(0)
    // En una cadena poco determinada puede reaparecer el modo casi
    // uniforme del péndulo. Si satura varios controles a la vez, añadir
    // amortiguación antes de proyectar, conservando el sentido del paso.
    if(dx.reduce((s,x,k)=>s+Number(Math.abs(x+acum[k])>5),0)>.12*dx.length)dx=pasoLineal(.00032)
    for(let k=0;k<dx.length;k++){
      if(!Number.isFinite(dx[k]))throw Error('No converge la presión de cuerpo completo')
      dx[k]=limitar(dx[k],-5-acum[k],5-acum[k])
    }
    const trasladar=t=>{for(let k=0;k<dx.length;k++)mover(Math.floor(k/D),k%D,dx[k]*t)}
    let mejora=false
    for(const paso of [1,.5,.25,.125]){
      trasladar(paso)
      const candidato=muestra(),e=evaluar(candidato)
      if(e.coste<base.coste){
        mejora=true
        for(let k=0;k<dx.length;k++)acum[k]+=dx[k]*paso
        datos=candidato;base=e
        break
      }
      trasladar(-paso)
    }
    if(!mejora)break
  }
  return {historial,final:base,maximo:acum.reduce((a,b)=>Math.max(a,Math.abs(b)),0)}
}
