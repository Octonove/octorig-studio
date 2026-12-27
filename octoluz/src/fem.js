// SPDX-License-Identifier: MIT
// Elementos tetraédricos P1. Se ensambla directamente en la base de las
// diez respuestas de piel del GLB. Longitudes en anchos de boca / 48, tiempo
// en segundos y masa en unidades de animación.
import {campo} from './musculos.js'
import {suave} from './face-voice.js'
import {verificar} from './face-glb.js'

const material={densidad:1,young:180000,poisson:.36}
const limitar=x=>Math.max(0,Math.min(1,x))
const restar=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cruz=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const producto=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const matriz=n=>Array.from({length:n},()=>new Float64Array(n))

function rejilla(valores){
  const eje=[]
  for(const x of valores.sort((a,b)=>a-b))
    if(!eje.length||x-eje.at(-1)>.25)eje.push(x)
  return eje
}

// Volumen de soporte aproximado entre la cara y un anclaje profundo.
// Las coordenadas de las órbitas se añaden a la rejilla, incluso en caras
// donde la separación ocular es muy distinta de la anchura de la boca.
function mallar(p,fibras){
  const u=p.mouthWidth/48,h=(p.eye[1]-p.mouth[1])/u
  verificar(u>0&&Number.isFinite(h)&&h>0,'Escala de tejido inválida')
  const curva=Math.min(9,Math.max(0,(p.curve??0)/u))
  const ojos=[-1,1].map(s=>{
    const o=p.regions.eyes.find(o=>o.side===s)
    const [x,y,z]=o.center.map((v,k)=>(v-p.mouth[k])/u)
    return {x,y,z,w:o.width/u,a:o.height/u}
  })
  const lado=rejilla([0,7,14,21,28,37,48,...ojos.flatMap(o=>[
    Math.abs(o.x),Math.abs(o.x)+.6*o.w,Math.abs(o.x)+1.2*o.w])])
  const X=[...lado.slice(1).reverse().map(v=>-v),...lado]
  const Y=rejilla([-33,-22,-14,-8,-4,0,4,9,16,24,h*.5,h*.75,
    ...ojos.flatMap(o=>[-1.28,-.62,0,.45,.93,1.43,2].map(t=>o.y+t*o.a))])
  const Z=[-28,-17,-8,0],nodos=[],tetraedros=[]
  const modos=fibras.map(()=>new Float64Array(3*X.length*Y.length*Z.length))
  for(const z of Z)for(const y of Y)for(const x of X){
    const t=suave(0,h,y),lateral=suave(ojos[0].x,ojos[1].x,x)
    const frente=ojos[0].z*(1-lateral)+ojos[1].z*lateral
    const boca=-curva*Math.min(2,(x/24)**2)
    const punto=[x,y,z+(1-t)*boca+t*frente]
    const i=nodos.push(punto)-1
    if(z===Z[0])continue
    // Campo neutro de la matriz continua. El deslizamiento relativo de los
    // dos bordes labiales y las máscaras semánticas se aplican en la piel.
    for(let k=0;k<fibras.length;k++){
      const v=campo(fibras[k],punto,0,1-z/Z[0],false)
      if(v)modos[k].set(v,3*i)
    }
  }
  // Seis caminos de la diagonal del cubo con la misma triangulación en
  // caras compartidas. Se refleja en X para no sesgar los gestos simétricos.
  const dy=X.length,dz=dy*Y.length
  for(let k=0;k<Z.length-1;k++)for(let j=0;j<Y.length-1;j++)for(let i=0;i<dy-1;i++){
    const dx=X[i]<0?-1:1
    const a=dz*k+dy*j+i+(dx<0?1:0),d=a+dx+dy+dz
    for(const [b,c] of [[dx,dy],[dy,dz],[dz,dx]]){
      const medio=a+b+c
      tetraedros.push([a,a+b,medio,d],[a,medio,a+c,d])
    }
  }
  return {nodos,tetraedros,modos,fijos:dz}
}

// Gradiente de cada función de forma en coordenadas materiales. Se admite
// cualquier orientación de la numeración, conservada al calcular det(F).
function elemento(nodos,[i,j,k,l]){
  const a=nodos[i],b=restar(nodos[j],a),c=restar(nodos[k],a),d=restar(nodos[l],a)
  const filas=[cruz(c,d),cruz(d,b),cruz(b,c)],det=producto(b,filas[0])
  verificar(Number.isFinite(det)&&Math.abs(det)>1e-10,'Tetraedro degenerado')
  for(const fila of filas)for(let k=0;k<3;k++)fila[k]/=det
  return {filas,det}
}

function deformacion(v,[i,j,k,l],filas){
  // H = [u1-u0, u2-u0, u3-u0] Dm^-1. Cortantes ingenieriles (2εij).
  const h=new Float64Array(9)
  for(let a=0;a<3;a++){
    const base=v[3*i+a],b=v[3*j+a]-base,c=v[3*k+a]-base,d=v[3*l+a]-base
    for(let r=0;r<3;r++)h[3*a+r]=b*filas[0][r]+c*filas[1][r]+d*filas[2][r]
  }
  return [h[0],h[4],h[8],h[1]+h[3],h[2]+h[6],h[5]+h[7],h[0]+h[4]+h[8]]
}

export function ensamblar(nodos,tetraedros,modos,{densidad,young,poisson}=material){
  verificar([densidad,young,poisson].every(Number.isFinite)&&densidad>0&&young>0&&
    poisson>-1&&poisson<.5,'Material elástico inválido')
  const mu=young/(2*(1+poisson)),lambda=2*mu*poisson/(1-2*poisson)
  const n=modos.length,M=matriz(n),K=matriz(n)
  const masas=new Float64Array(nodos.length),determinantes=new Float64Array(tetraedros.length)
  let volumen=0
  for(let t=0;t<tetraedros.length;t++){
    const ids=tetraedros[t],{filas,det}=elemento(nodos,ids)
    const V=Math.abs(det)/6
    determinantes[t]=det
    volumen+=V
    for(const id of ids)masas[id]+=densidad*V/4
    const e=modos.map(v=>deformacion(v,ids,filas))
    for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
      const a=e[i],b=e[j],corte=a[3]*b[3]+a[4]*b[4]+a[5]*b[5]
      K[i][j]+=V*(lambda*a[6]*b[6]+mu*(2*producto(a,b)+corte))
    }
  }
  // Proyección de la masa concentrada en vértices. La matriz reducida
  // conserva los acoplamientos entre campos que comparten tejido.
  for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
    const a=modos[i],b=modos[j]
    for(let k=0;k<masas.length;k++){
      const r=3*k
      M[i][j]+=masas[k]*(a[r]*b[r]+a[r+1]*b[r+1]+a[r+2]*b[r+2])
    }
    M[j][i]=M[i][j]
    K[j][i]=K[i][j]
  }
  return {M,K,determinantes,volumen,masa:volumen*densidad}
}

// Volumen firmado de cada elemento deformado, medido en las claves tal y
// como se exportan (Float32). Incluye solo los diez canales musculares.
function medir(malla,sistema,q,datos){
  const {nodos,tetraedros,modos}=malla
  const puntos=nodos.map(p=>p.slice())
  for(let j=0;j<q.length;j++)if(q[j]){
    const v=modos[j]
    for(let i=0;i<puntos.length;i++)for(let k=0;k<3;k++)puntos[i][k]+=q[j]*v[3*i+k]
  }
  let volumen=0
  for(let i=0;i<tetraedros.length;i++){
    const ids=tetraedros[i],a=puntos[ids[0]],b=puntos[ids[1]],c=puntos[ids[2]],d=puntos[ids[3]]
    const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2]
    const cx=c[0]-a[0],cy=c[1]-a[1],cz=c[2]-a[2]
    const dx=d[0]-a[0],dy=d[1]-a[1],dz=d[2]-a[2]
    const det=bx*(cy*dz-cz*dy)+by*(cz*dx-cx*dz)+bz*(cx*dy-cy*dx)
    const J=det/sistema.determinantes[i]
    datos.jacobianoMin=Math.min(datos.jacobianoMin,J)
    datos.jacobianoMax=Math.max(datos.jacobianoMax,J)
    volumen+=Math.abs(det)/6
  }
  verificar(datos.jacobianoMin>0,'Inversión del tejido en una clave')
  datos.variacionVolumenMax=Math.max(datos.variacionVolumenMax,Math.abs(volumen/sistema.volumen-1))
}

export function simularVolumen(m,tiempos,claves,perfil){
  verificar(tiempos.length>0&&claves.length===11*tiempos.length&&claves.every(Number.isFinite)&&
    tiempos.every((t,k)=>Number.isFinite(t)&&(!k||t>tiempos[k-1]))&&tiempos.at(-1)-tiempos[0]<=120,
    'Claves o tiempos de tejido inválidos')
  const malla=mallar(perfil,m),{nodos,tetraedros,modos,fijos}=malla
  const sistema=ensamblar(nodos,tetraedros,modos),{M,K,volumen,masa}=sistema
  const n=m.length,estados=[],q=new Float64Array(n),vel=new Float64Array(n)
  const activacion=new Float64Array(n),A=matriz(n),b=new Float64Array(n),dq=new Float64Array(n)
  const datos={metodo:'FEM-P1-Galerkin',nodos:nodos.length,fijos,tetraedros:tetraedros.length,
    modos:n,material:{...material},masa,volumenInicial:volumen,variacionVolumenMax:0,
    jacobianoMin:1,jacobianoMax:1,subpasos:0,iteracionesMax:0,recorridoMax:0,velocidadMax:0}
  const bloqueado=m.map(f=>(f.zona==='frente'||f.zona==='ocular')&&
    perfil.regions.eyes.find(o=>o.side===(f.nombre.endsWith('I')?-1:1)).covered)
  // Cada fibra aplica un esfuerzo generalizado S_i (a_i - q_i).
  const S=m.map((f,i)=>5400*M[i][i])
  for(let i=0;i<n;i++){
    verificar(Number.isFinite(K[i][i])&&S[i]>0,'Campo sin soporte volumétrico')
    K[i][i]+=S[i]
  }
  function entrada(k){
    const w=claves.slice(11*k,11*k+11)
    return m.map(f=>limitar(f.activar(w)))
  }
  let inicio=entrada(0)
  estados.push(new Float32Array(n))
  for(let k=1;k<tiempos.length;k++){
    const dt=tiempos[k]-tiempos[k-1],pasos=Math.ceil(dt*360),h=dt/pasos
    const fin=entrada(k)
    // Euler implícito en incrementos con disipación de Rayleigh.
    // A = M + h C + h² K. C = 54 M + .009 K, incluyendo actuadores.
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)
      A[i][j]=(1+54*h)*M[i][j]+h*(.009+h)*K[i][j]
    for(let paso=0;paso<pasos;paso++){
      for(let i=0;i<n;i++){
        const objetivo=inicio[i]+(fin[i]-inicio[i])*(paso+.5)/pasos
        const tau=objetivo>activacion[i]?.016:.044
        activacion[i]+=(objetivo-activacion[i])*(-Math.expm1(-h/tau))
        b[i]=h*h*S[i]*activacion[i]
        for(let j=0;j<n;j++)b[i]+=h*M[i][j]*vel[j]-h*h*K[i][j]*q[j]
        dq[i]=h*vel[i]
      }
      // Gradiente por coordenadas con proyección. Los topes de recorrido
      // participan en el equilibrio de los otros modos durante la resolución.
      let cambio=Infinity,iteraciones=0
      while(cambio>1e-10&&iteraciones<40){
        cambio=0
        for(let i=0;i<n;i++){
          let r=b[i]
          for(let j=0;j<n;j++)if(j!==i)r-=A[i][j]*dq[j]
          const v=bloqueado[i]?0:limitar(q[i]+r/A[i][i])-q[i]
          cambio=Math.max(cambio,Math.abs(dq[i]-v))
          dq[i]=v
        }
        iteraciones++
      }
      verificar(cambio<=1e-8,'No convergió la dinámica del tejido')
      datos.iteracionesMax=Math.max(datos.iteracionesMax,iteraciones)
      for(let i=0;i<n;i++){
        vel[i]=dq[i]/h
        q[i]=limitar(q[i]+dq[i])
        datos.recorridoMax=Math.max(datos.recorridoMax,m[i].l*q[i])
        datos.velocidadMax=Math.max(datos.velocidadMax,m[i].l*Math.abs(vel[i]))
      }
      datos.subpasos++
    }
    const estado=Float32Array.from(q)
    estados.push(estado)
    medir(malla,sistema,estado,datos)
    inicio=fin
  }
  return {estados,datos}
}
