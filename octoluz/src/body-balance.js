// SPDX-License-Identifier: MIT
import {huella} from './bipedo-contacto.js'
import {Vector3} from 'three'
import {masaArticulada,segmentos} from './body-segments.js'

// Minimización por mínimos cuadrados en banda. Cada término de segunda
// diferencia depende sólo de tres fotogramas. No se forma una matriz N².
export function bandas(n,ancho){
  const A=Array.from({length:n},()=>new Float64Array(ancho)),b=new Float64Array(n)
  function termino(primero,valores,meta,peso){
    for(let i=0;i<valores.length;i++){
      const a=valores[i]*peso
      if(!a)continue
      b[primero+i]+=a*meta
      const fila=A[primero+i]
      for(let j=0;j<=i;j++)fila[i-j]+=a*valores[j]
    }
  }
  function resolver(){
    // Cholesky con penalización positiva de las posiciones.
    for(let i=0;i<n;i++){
      const fila=A[i],k0=Math.max(0,i-ancho+1)
      for(let j=k0;j<=i;j++){
        let s=fila[i-j]
        for(let k=k0;k<j;k++)s-=fila[i-k]*A[j][j-k]
        if(i===j)fila[0]=Math.sqrt(s)
        else{
          fila[i-j]=s/A[j][0]
          b[i]-=fila[i-j]*b[j]
        }
      }
      b[i]/=fila[0]
    }
    for(let i=n-1;i>=0;i--){
      for(let j=i+1;j<Math.min(n,i+ancho);j++)b[i]-=A[j][j-i]*b[j]
      b[i]/=A[i][0]
    }
    return b
  }
  return {termino,resolver}
}

// Proyección de referencia sobre un contorno INTERIOR. Sólo se usa al
// preparar la pose. La lectura independiente del GLB usa el contorno real.
function proyector(puntos){
  const cruz=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
  function mitad(orden){
    const pila=[]
    for(const p of orden){
      while(pila.length>1&&cruz(pila.at(-2),pila.at(-1),p)<=0)pila.pop()
      pila.push(p)
    }
    return pila.slice(0,-1)
  }
  const orden=puntos.sort((a,b)=>a.x-b.x||a.z-b.z)
  const borde=[...mitad(orden),...mitad(orden.reverse())]
  if(borde.length<3)return null
  const c=borde.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(borde.length)
  for(const p of borde)p.lerp(c,.22)
  return p=>{
    let fuera=false,min=Infinity,mejor
    for(let i=0;i<borde.length;i++){
      const a=borde[i],b=borde[(i+1)%borde.length]
      if(cruz(a,b,p)<0)fuera=true
      const dx=b.x-a.x,dz=b.z-a.z
      const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)))
      const x=a.x+t*dx-p.x,z=a.z+t*dz-p.z
      if(x*x+z*z<min){min=x*x+z*z;mejor={x,z}}
    }
    return fuera?mejor:null
  }
}

// Controles de cada instante. Las perturbaciones se normalizan para
// comparar centímetros de pelvis y grados de rotación. La traslación
// longitudinal se excluye por completo durante la frase.
const controles=[['root',0,.007],['root',2,.007],['torso',0,1.65],['torso',2,1.65],['hips',0,.65],['hips',2,.65]]
const D=controles.length
const pesos=Float64Array.from([1,...segmentos.flatMap(a=>[a.masa/2,a.masa/2])])
export function compensarInercia(modelo,rig,planes,apoyos,fps,pose,masa,inicio,fin){
  const {scale}=rig,n=planes.length
  const proyectar=planes.map((m,f)=>{
    const puntos=[]
    for(let i=0;i<2;i++){
      if(!apoyos.some(v=>v.lado===(i?'Right':'Left')&&v.inicio<=f&&f<v.fin))continue
      const d=new Vector3(...m.feet[i].p).multiplyScalar(scale)
      for(const k of modelo.suelas[i])puntos.push(huella(new Vector3().fromArray(modelo.puntos,3*k),rig,m.feet[i],i).add(d))
    }
    if(m.asiento)for(const [x,z] of m.asiento)puntos.push(new Vector3(x,0,z))
    return proyector(puntos)
  })
  const leer=m=>{
    pose(rig,m)
    return [masa(rig.bones),...masaArticulada(rig.bones)]
  }
  const paso=(i,j)=>j===1&&i>=inicio&&i<fin&&!planes[i].transferirSalto&&!planes[i].transferirAsiento?0:controles[j][2]
  // Sin apoyo, la traslación de pelvis arrastra la pose entera.
  function desplazar(i,j,delta){
    const [campo,k]=controles[j],m=planes[i]
    m[campo][k]+=delta
    if(m.enAire&&campo==='root')for(const pie of m.feet)pie.p[k]+=delta
  }
  const acumulado=new Float64Array(n*D)
  const historial=[]
  const T=fps**2
  for(let iter=0;iter<6;iter++){
    const datos=planes.map(leer)
    // Derivada de cada posición material por coordenada de pose. Se
    // reutiliza para ambos modelos y los tres instantes del stencil.
    const jacobiano=planes.map((m,i)=>controles.map(([campo,k],j)=>{
      const antes=m[campo][k]
      desplazar(i,j,.01*paso(i,j))
      const nuevo=leer(m)
      if(m.enAire)desplazar(i,j,-.01*paso(i,j))
      m[campo][k]=antes
      return nuevo.map((p,a)=>p.sub(datos[i][a]).multiplyScalar(100))
    }))
    const {termino,resolver}=bandas(n*D,D*3)
    let max=0,fuera=0
    for(let i=1;i<n-1;i++){
      if(planes[i].enAire){
        // No existe polígono en vuelo. Impulsar el centro de masa
        // horizontal con velocidad constante entre ambos contactos.
        for(const eje of ['x','z']){
          let delta=0
          const fila=new Float64Array(3*D)
          for(let d=-1;d<=1;d++){
            const t=(d?1:-2)*T/9.81
            for(let k=1;k<pesos.length;k++){
              delta-=datos[i+d][k][eje]*pesos[k]*t
              for(let j=0;j<D;j++)fila[(d+1)*D+j]+=jacobiano[i+d][j][k][eje]*pesos[k]*t
            }
          }
          max=Math.max(max,Math.abs(delta))
          termino((i-1)*D,fila,delta,2)
        }
        continue
      }
      if(!proyectar[i])continue
      const q=datos[i],acel=q.map((p,k)=>{
        const a=datos[i-1][k].clone().add(datos[i+1][k]).addScaledVector(p,-2).multiplyScalar(T)
        a.y+=9.81
        return a
      })
      for(const [a,b] of [[0,1],[1,q.length]]){
        let normal=0,x=0,z=0
        for(let k=a;k<b;k++){
          const p=q[k],v=acel[k],w=pesos[k]
          normal+=w*v.y
          x+=w*(p.x*v.y-p.y*v.x)
          z+=w*(p.z*v.y-p.y*v.z)
        }
        if(!(normal>0))continue
        const actual={x:x/normal,z:z/normal}
        const delta=proyectar[i](actual)
        if(delta){max=Math.max(max,Math.hypot(delta.x,delta.z));fuera++}
        // Derivada de P = momento / reacción normal. Al mover el
        // centro cambian tanto el brazo de palanca como la aceleración.
        for(const eje of ['x','z']){
          const fila=new Float64Array(3*D)
          for(let d=-1;d<=1;d++)for(let j=0;j<D;j++){
            let s=0
            const derivada=jacobiano[i+d][j]
            for(let k=a;k<b;k++){
              const dp=derivada[k],p=q[k],v=acel[k]
              let cambio=T*(d?1:-2)*((p[eje]-actual[eje])*dp.y-p.y*dp[eje])
              if(!d)cambio+=dp[eje]*v.y-dp.y*v[eje]
              s+=pesos[k]*cambio
            }
            fila[(d+1)*D+j]=s/normal
          }
          termino((i-1)*D,fila,delta?.[eje]??0,delta?1:.012)
        }
      }
    }
    historial.push({fuera,max})
    if(max<.0004*scale)break
    // Penalizar desplazamientos, velocidad y aceleración de la
    // corrección respecto a la coreografía base.
    for(let i=0;i<n*D;i++){
      termino(i,[1],-acumulado[i],.00000065)
      if(i>=D){
        const v=new Float64Array(D+1)
        v[0]=-1;v[D]=1
        termino(i-D,v,acumulado[i-D]-acumulado[i],.000006*(fps/24)**2)
      }
      if(i>=2*D){
        const v=new Float64Array(2*D+1)
        v[0]=v[2*D]=1;v[D]=-2
        termino(i-2*D,v,2*acumulado[i-D]-acumulado[i]-acumulado[i-2*D],.000055*(fps/24)**4)
      }
    }
    const dx=resolver()
    for(let i=0;i<n;i++)for(let j=0;j<D;j++){
      const a=i*D+j
      const cambio=Math.max(-4-acumulado[a],Math.min(4-acumulado[a],dx[a]))
      planosFinitos(cambio)
      desplazar(i,j,paso(i,j)*cambio)
      acumulado[a]+=cambio
    }
  }
  return {historial}
}
function planosFinitos(x){
  if(!Number.isFinite(x))throw Error('El ajuste de transferencia de carga no converge')
}
