// SPDX-License-Identifier: MIT
import {huella} from './bipedo-contacto.js'
import {Vector3} from 'three'

// Inversión del péndulo, con altura por muestra y velocidad nula en los
// extremos (repetición virtual del primero y del último centro de masa).
export function invertirPresion(p,h,fps){
  const n=p.length,b=new Float64Array(n),x=new Float64Array(n)
  if(n<3||h.length!==n||!(fps>0&&Number.isFinite(fps)))throw Error('Muestras de presión incompletas')
  for(let i=0;i<n;i++){
    const k=h[i]*fps**2/9.81
    if(!(Number.isFinite(k)&&k>0&&Number.isFinite(p[i])))throw Error('Presión o altura inválidas')
    const izq=i?k:0,der=i<n-1?k:0
    const d=1+izq+der-izq*(b[i-1]??0)
    b[i]=der/d
    x[i]=(p[i]+izq*(x[i-1]??0))/d
  }
  for(let i=n-2;i>=0;i--)x[i]+=b[i]*x[i+1]
  return x
}

// La referencia recorre la huella desde cerca del talón al antepié.
// Las combinaciones convexas conservan el punto dentro del soporte,
// incluso con suelas asimétricas. No se agranda ninguna huella.
export function planDeCarga(modelo,rig,planes,apoyos,fps,pose,masa,inicio,fin){
  const {suelas,puntos}=modelo,{scale}=rig
  const base=planes.map(m=>m.root.slice())
  const huellas=suelas.map((lista,i)=>{
    const pts=lista.map(k=>new Vector3().fromArray(puntos,3*k)).sort((a,b)=>a.z-b.z)
    const media=a=>a.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(a.length)
    const n=Math.ceil(.10*pts.length)
    const suelo=pts.reduce((a,p)=>Math.min(a,p.y),Infinity)
    // Nivelar también la planta menos baja de una malla asimétrica.
    for(const m of planes)m.feet[i].p[1]-=suelo/scale
    const ventanas=apoyos.filter(a=>a.lado===(i?'Right':'Left'))
    for(const a of ventanas)a.ancla[1]-=suelo
    const talon=media(pts.slice(0,n)),punta=media(pts.slice(-n))
    const centro=talon.clone().lerp(punta,.36).lerp(media(pts),.12)
    return {centro,talon,punta,ventanas}
  })
  const acotar=x=>Math.max(0,Math.min(1,x))
  const suave=x=>acotar(x)**2*(3-2*acotar(x))
  const gestos=planes.map(m=>m.torso[0])
  const objetivo=planes.map((m,f)=>{
    const apoyados=[]
    for(const [i,h] of huellas.entries()){
      const a=h.ventanas.find(v=>v.inicio<=f&&f<v.fin)
      if(!a)continue
      const u=Math.min(1,Math.max(0,.5+(Math.min(f-a.inicio,.46*fps)-Math.min(a.fin-f-1,.46*fps))/(.6*fps)))
      const p=h.centro.clone().lerp(h.talon.clone().lerp(h.punta,u),.32)
      const desplazar=q=>huella(q.clone(),rig,m.feet[i],i).addScaledVector(new Vector3(...m.feet[i].p),scale)
      const peso=suave(Math.min(a.inicio?f-a.inicio+.56:fps,a.fin<planes.length?a.fin-f-.44:fps)/(.17*fps))
      apoyados.push({p:desplazar(p),punta:desplazar(h.punta),talon:desplazar(h.talon),peso})
    }
    if(!apoyados.length)throw Error('Falta la fase de apoyo')
    if(apoyados.length===1)return apoyados[0]
    const [a,b]=apoyados
    const reparto=b.peso/(a.peso+b.peso)
    const t=reparto-.17*(m.transferencia??0)*4*reparto*(1-reparto)
    for(const clave of ['p','punta','talon'])a[clave].lerp(b[clave],t)
    return a
  })
  // Dos problemas de contorno independientes. El empalme toma la
  // posición común alcanzable con la presión adelantada al frenar y
  // retrasada al arrancar. La raíz permanece quieta en Z durante la voz.
  function trayectoria(h){
    const x=objetivo.map(a=>a.p.x),z=objetivo.map(a=>a.p.z)
    function tramo(i,n,borde,bordeFinal){
      const ref=objetivo.slice(i,i+n),alt=h.slice(i,i+n)
      const otro=ref.map((a,j)=>a.p.clone().lerp(a[borde],suave(1-Math.abs(j-bordeFinal)/(fps*1.12))))
      const normal=invertirPresion(ref.map(a=>a.p.z),alt,fps)[bordeFinal]
      const limite=invertirPresion(otro.map(a=>a.z),alt,fps)[bordeFinal]
      return {normal,limite,aplicar(c){
        const t=acotar((c-normal)/(limite-normal||1))
        for(let j=0;j<n;j++){
          x[i+j]+=(otro[j].x-x[i+j])*t
          z[i+j]+=(otro[j].z-z[i+j])*t
        }
      }}
    }
    const llegada=tramo(0,inicio+1,'punta',inicio)
    const salida=tramo(fin-1,planes.length-fin+1,'talon',0)
    const alto=(llegada.limite+salida.limite)/2
    llegada.aplicar(alto);salida.aplicar(alto)
    for(let i=inicio+1;i<fin-1;i++)z[i]=alto
    return {x:invertirPresion(x,h,fps),z:invertirPresion(z,h,fps),alto}
  }
  // Un único polo por toma, elegido según la holgura mínima entre
  // muslos. Se conserva la solución más cerrada que evita el contacto.
  const pares=modelo.pares.filter(([a,b])=>a.hueso.endsWith('UpLeg')&&b.hueso.endsWith('UpLeg'))
  function rodillas(){
    let apertura=.23
    for(const a of [.23,.34,.45,.56,.67,.78,.9,1.02]){
      apertura=a
      if(planes.every(m=>{
        m.aperturaRodilla=a
        pose(rig,m)
        modelo.actualizar()
        return pares.every(([u,v])=>u.p.distanceToSquared(v.p)>(u.r+v.r+.001*scale)**2)
      }))break
    }
    for(const m of planes)m.aperturaRodilla=apertura
    return apertura
  }
  // Envolvente inferior de pendientes limitadas, seguida de una
  // convolución suave. La reserva cubre el incremento máximo que la
  // convolución puede introducir por encima del techo de extensión.
  function altura(){
    const y=planes.map((m,i)=>{
      m.root[1]=base[i][1]
      pose(rig,m)
      return (rig.bones.Hips.p.y-rig.bones.Hips.rest.y)/scale
    })
    const r=Math.ceil(.25*fps)
    const techo=y.map((p,i)=>{
      for(let j=Math.max(0,i-r);j<=Math.min(y.length-1,i+r);j++){
        p=Math.min(p,y[j]+1.32*((i-j)/fps)**2)
      }
      return p
    })
    const pesos=[]
    let suma=0,reserva=0
    for(let d=-r;d<=r;d++){
      const peso=1+Math.cos(Math.PI*d/r)
      pesos.push(peso)
      suma+=peso
      reserva+=peso*1.32*(d/fps)**2
    }
    for(const [i,m] of planes.entries()){
      let total=0
      for(let d=-r;d<=r;d++)total+=pesos[d+r]*techo[Math.max(0,Math.min(techo.length-1,i+d))]
      const pausa=suave((i-inicio+.22*fps)/(.55*fps))*suave((fin-i+.22*fps)/(.55*fps))
      m.root[1]=(total-reserva)/suma-.008+.004*pausa
    }
  }
  function ajustar(iteraciones){
    altura()
    const apertura=rodillas()
    // Estimar la posición neutra para la raíz sobre los dos pies. El
    // torso absorbe el momento longitudinal de los gestos de las manos.
    let desfase=0
    for(let i=inicio;i<fin;i++){
      const m=planes[i]
      m.torso[0]=gestos[i]
      pose(rig,m)
      desfase+=masa(rig.bones).z-m.root[2]*scale
    }
    desfase/=(fin-inicio)
    let h
    // Corrección de la trayectoria de masa a través de la cinemática
    // completa. El 17 % adicional compensa el movimiento parcial de
    // rodillas y el bloqueo de los tobillos en la referencia de suelo.
    for(let paso=0;paso<iteraciones;paso++){
      if(paso===1||paso===2)altura()
      const centros=planes.map(m=>{pose(rig,m);return masa(rig.bones)})
      h=centros.map(c=>c.y)
      const ruta=trayectoria(h)
      for(const [eje,k] of [['x',0],['z',2]]){
        const destino=ruta[eje]
        for(const [i,m] of planes.entries()){
          const delta=m.root[k]-base[i][k]+1.17*(destino[i]-centros[i][eje])/scale
          m.root[k]=base[i][k]+Math.max(-.22,Math.min(.22,delta))
        }
      }
      for(let i=inicio;i<fin;i++){
        const m=planes[i]
        m.root[2]=(ruta.alto-desfase)/scale
        pose(rig,m)
        const valor=masa(rig.bones).z
        m.torso[0]++
        pose(rig,m)
        const derivada=masa(rig.bones).z-valor
        const cambio=(ruta.z[i]-valor)/Math.max(.0005*scale,derivada)
        m.torso[0]=gestos[i]+Math.max(-15,Math.min(15,m.torso[0]-1-gestos[i]+cambio))
      }
      for(const [i,d] of [[inicio,-1],[fin-1,1]]){
        const inclinacion=planes[i].torso[0]-gestos[i]
        for(let j=1;j<fps*.36;j++)planes[i+d*j].torso[0]=gestos[i+d*j]+inclinacion*suave(1-j/(fps*.36))
      }
    }
    const max=k=>planes.reduce((s,m,i)=>Math.max(s,Math.abs(m.root[k]-base[i][k])*scale),0)
    const torso=planes.reduce((s,m,i)=>Math.max(s,Math.abs(m.torso[0]-gestos[i])),0)
    return {altura:h.reduce((s,y)=>s+y,0)/h.length,correccion:{x:max(0),z:max(2)},apertura,torso}
  }
  return {ajustar}
}
