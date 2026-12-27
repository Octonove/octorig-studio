// SPDX-License-Identifier: MIT
// Piel y material secundario sobre una sola superficie. Todas las distancias
// se expresan respecto al propio retrato. No se requieren nombres ni islas.
import {suave} from './face-voice.js'
const limitar=x=>Math.max(0,Math.min(1,x))
const mediana=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)]
const luma=([r,g,b])=>.24*r+.63*g+.13*b
const clases=['sinClasificar','piel','labio','orbita','pelo','barba','ropa']
const cromaticidad=([r,g,b])=>[(r-g)/(r+g+18),(g-b)/(g+b+18)]
const metodo='octoluz.material-local/1'

// Los UV en una costura pueden pertenecer a islas distintas. No difuminar
// coordenadas a través de la costura, combinar observaciones en 3D.
function colorLocal(datos,mapa,i){
  const c=datos.COLOR_0,u=datos.TEXCOORD_0?.a
  const k=[0,1,2].map(j=>c?limitar(c.a[c.d*i+j])**(1/2.2):1)
  if(!mapa||!u)return {rgb:k.map(x=>255*x),detalle:0}
  const {w,h,pixels}=mapa,x=Math.floor((u[2*i]%1+1)%1*w),y=Math.floor((u[2*i+1]%1+1)%1*h)
  const muestra=(a,b)=>{
    const p=3*(Math.min(h-1,Math.max(0,y+b))*w+Math.min(w-1,Math.max(0,x+a)))
    return k.map((v,j)=>v*pixels[p+j])
  }
  const rgb=muestra(0,0),l=luma(rgb)
  const d=Math.max(1,Math.round(Math.min(w,h)/1100))
  const detalle=mediana([muestra(d,0),muestra(-d,0),muestra(0,d),muestra(0,-d)].map(q=>Math.abs(luma(q)-l)))
  return {rgb,detalle}
}

// El modelo de piel sólo se calibra en retratos frontales. Un hocico o una
// cavidad radial no dan base suficiente para distinguir barba de pelaje.
export function retratoFrontal(a){
  if(a.eyes.length!==2||a.mouths.length!==1||a.mouths[0].kind!=='lips')return false
  const [p,q]=a.eyes,m=a.mouths[0],d=Math.abs(p.center[0]-q.center[0])
  const y=(p.center[1]+q.center[1])*.5-m.center[1]
  return d>0&&y>.52*d&&y<1.73*d&&m.width>.45*d&&m.width<1.35*d&&
    Math.abs(m.center[0]-(p.center[0]+q.center[0])*.5)<d*.28&&
    a.eyes.every(o=>!o.covered&&!o.evidence?.lateral&&o.width<.78*d&&o.height<.68*o.width&&
      ['iris','cuenca','canthi'].includes(o.evidence?.semantic))
}

export function factoresTejido(mascara,n){
  const f=new Float32Array(n).fill(1)
  if(mascara?.schema===metodo)for(const [i,peso] of mascara.influencia)f[i]=peso/255
  return f
}

// Las islas UV pueden duplicar un punto de la mandíbula. Sus vecindades
// de textura y de aristas no coinciden. El desplazamiento geométrico debe
// coincidir si tienen la misma posición y el mismo vínculo esquelético.
// Sólo se comparte el factor de tejido, nunca el signo de la incisión.
export function continuidadOral(datos,boca,factor,activos){
  const {POSITION:{a:p},JOINTS_0:j,WEIGHTS_0:t}=datos
  const {center:[x,y,z],width:w}=boca,grupos=new Map()
  for(const i of activos){
    const a=3*i
    if(Math.abs(p[a]-x)>1.05*w||p[a+1]-y>.56*w||p[a+1]-y< -1.12*w||Math.abs(p[a+2]-z)>1.12*w)continue
    const pesos=[]
    if(j&&t)for(let k=4*i;k<4*i+4;k++)if(t.a[k]>0)pesos.push(j.a[k]+'='+Math.fround(t.a[k]))
    const clave=[Math.fround(p[a]),Math.fround(p[a+1]),Math.fround(p[a+2]),...pesos.sort()].join(',')
    if(!grupos.has(clave))grupos.set(clave,[])
    grupos.get(clave).push(i)
  }
  const estadistica={grupos:0,corregidos:0,diferenciaMaxima:0}
  for(const ids of grupos.values()){
    if(ids.length<2)continue
    estadistica.grupos++
    let mayor=0
    for(const i of ids)mayor=Math.max(mayor,factor[i])
    for(const i of ids)if(factor[i]!==mayor){
      estadistica.corregidos++
      estadistica.diferenciaMaxima=Math.max(estadistica.diferenciaMaxima,mayor-factor[i])
      factor[i]=mayor
    }
  }
  return estadistica
}

export function separarTejidos(datos,tri,anatomia,mapa){
  if(!retratoFrontal(anatomia)||(!datos.COLOR_0&&!mapa))return null
  const p=datos.POSITION.a,n=p.length/3,m=anatomia.mouths[0]
  const d=Math.abs(anatomia.eyes[0].center[0]-anatomia.eyes[1].center[0])
  const [cx,cy,cz]=m.center,w=m.width
  const alto=(anatomia.eyes[0].center[1]+anatomia.eyes[1].center[1]-2*cy)/2/d
  const zona=new Map(),mejilla=[],etiqueta=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const x=(p[3*i]-cx)/d,y=(p[3*i+1]-cy)/d,z=(p[3*i+2]-cz)/d
    if(Math.abs(x)>2.35||y< -2.72||y>alto+2.42||z< -3.1||z>.95)continue
    const {rgb,detalle}=colorLocal(datos,mapa,i)
    if(!rgb.every(Number.isFinite))continue
    const u=x*d/w,v=y*d/w-(m.curve||0)/w*Math.min(1,4*u*u)
    const punto={x,y,z,u,v,rgb,detalle,vecinos:[]}
    zona.set(i,punto)
    if(Math.abs(x)>.24&&Math.abs(x)<.79&&y>.29*alto&&y<.71*alto&&z>-.66&&z<.16)
      mejilla.push(rgb)
  }
  if(mejilla.length<12)return null
  const tono=[0,1,2].map(k=>mediana(mejilla.map(c=>c[k])))
  const base=luma(tono),[rojo,amarillo]=cromaticidad(tono)
  if(base<14)return null
  const dispersion=mediana(mejilla.map(c=>Math.abs(luma(c)-base)))/base
  if(dispersion>.29)return null
  const umbral=Math.min(.38,Math.max(.19,dispersion*2.7))
  for(let j=0;j<tri.length;j+=3)for(let k=0;k<3;k++){
    const a=tri[j+k],b=tri[j+(k+1)%3]
    if(zona.has(a)&&zona.has(b)){zona.get(a).vecinos.push(b);zona.get(b).vecinos.push(a)}
  }
  for(const [i,t] of zona){
    const {rgb,detalle,x,y,z,u,v}=t
    const [r,a]=cromaticidad(rgb),l=luma(rgb)/base
    const desvio=Math.hypot(r-rojo,a-amarillo)
    // Textura de alta frecuencia, prueba de tono y contraste contra ambas
    // mejillas. La posición sólo restringe qué hipótesis compiten.
    const oscuro=suave(umbral*.74,umbral+.21,1-l)
    const frio=suave(.042,.142,desvio)
    const trama=suave(.013,.083,detalle/base)
    const neutro=suave(.034,.12,rojo+amarillo-r-a)
    t.cambio=Math.max(oscuro,.91*frio,neutro)+.19*trama
    t.fibra=Math.max(oscuro,.79*neutro)+.22*trama
    t.labio=Math.abs(u)<.48&&Math.abs(v)<.152&&z>-.28&&z<.31&&
      (Math.abs(v)<.037||r>rojo+.043&&a<amarillo+.065)
    t.ojo=anatomia.eyes.some(o=>Math.abs(p[3*i+2]-o.center[2])<o.width*.44&&
      Math.hypot((p[3*i]-o.center[0])/o.width,(p[3*i+1]-o.center[1])/o.height)<.80)
  }
  // Crecimiento desde semillas fuera de los labios y del contorno orbital.
  // Se evita que una boca oscura en una cara afeitada se convierta en barba.
  const cola=[]
  function marcar(i,k){etiqueta[i]=k;cola.push(i)}
  for(const [i,t] of zona){
    const {x,y,z,vecinos}=t
    if(t.ojo){etiqueta[i]=3;continue}
    if(t.labio){etiqueta[i]=2;continue}
    const filtro=k=>.55*t[k]+.45*vecinos.reduce((s,j)=>s+zona.get(j)[k],0)/Math.max(1,vecinos.length)
    const fibra=filtro('fibra'),cambio=filtro('cambio')
    const mandibula=Math.abs(x)<1.12&&y>-.91&&y<.26&&z>-.68&&z<.33
    if(y<-.69||z<-.72&&y<.22){
      if(cambio>.42)t.opcion=6
      if(cambio>.73&&y< -1.02)marcar(i,6)
    }
    if(mandibula&&fibra>.32&&!etiqueta[i]){
      t.opcion=5
      if(fibra>.68&&y<-.18&&y>-.65)marcar(i,5)
    }else if(y>.2&&(Math.abs(x)>.71||y>alto+.48||z<-.68)&&cambio>.44){
      t.opcion=4
      if(cambio>.69&&(y>alto+.64||Math.abs(x)>.97))marcar(i,4)
    }
    if(!etiqueta[i]&&!t.opcion&&cambio<.45&&y>-.74&&z>-.86)etiqueta[i]=1
  }
  for(let j=0;j<cola.length;j++){
    const i=cola[j],k=etiqueta[i]
    for(const v of zona.get(i).vecinos)if(!etiqueta[v]&&zona.get(v).opcion===k)marcar(v,k)
  }
  // Fijar ropa y cabello. La barba acompaña a la mandíbula sólo cerca
  // del borde móvil. El límite de gradiente evita una discontinuidad si
  // cambia la clase de dos vértices contiguos. Nunca se modifican los huesos.
  const factor=new Float32Array(n).fill(1),activos=[]
  for(const [i,t] of zona){
    const k=etiqueta[i],{x,y,z,u,v}=t
    if(k===6||k===4)factor[i]=0
    if(Math.abs(x)>1.4||y>alto+.95||y<-.98||z<-.93)continue
    activos.push(i)
    if(k===5){
      const radio=Math.hypot(Math.max(0,Math.abs(u)-.22),Math.abs(v))
      factor[i]=1-.95*suave(.018,.317,radio)
    }
  }
  const longitud=(i,j)=>Math.hypot(p[i*3]-p[j*3],p[i*3+1]-p[j*3+1],p[i*3+2]-p[j*3+2])/w
  // A plena apertura la barbilla recorre cerca de 0,22 anchos de boca. Con una
  // pendiente de 1,8 la piel se comprime hasta un 40 % y no llega a plegarse.
  // Igualar una costura puede abrir un salto con sus vecinos. Repetir los dos
  // pasos hasta que ninguno cambie. El factor sólo aumenta y nunca pasa de uno.
  const continuidad={grupos:0,corregidos:0,diferenciaMaxima:0}
  for(let ronda=0;ronda<12;ronda++){
    for(let paso=0,cambia=true;cambia&&paso<60;paso++){
      cambia=false
      for(const i of activos)for(const j of zona.get(i).vecinos){
        const minimo=factor[j]-1.8*longitud(i,j)
        if(minimo>factor[i]+1e-4){factor[i]=minimo;cambia=true}
      }
    }
    const r=continuidadOral(datos,m,factor,zona.keys())
    continuidad.grupos=r.grupos
    continuidad.corregidos+=r.corregidos
    continuidad.diferenciaMaxima=Math.max(continuidad.diferenciaMaxima,r.diferenciaMaxima)
    if(r.diferenciaMaxima<1e-4)break
  }
  const grupos=Object.fromEntries(clases.map(c=>[c,0])),influencia=[]
  for(const [i] of zona){
    grupos[clases[etiqueta[i]]]++
    const q=Math.round(factor[i]*255)
    if(q<255)influencia.push([i,q])
  }
  const informe={schema:metodo,referencia:tono.map(Math.round),muestras:mejilla.length,
    region:zona.size,grupos,atenuados:influencia.length,continuidad}
  const mascara={schema:metodo,influencia}
  return {informe,mascara,etiqueta,clases,factor:factoresTejido(mascara,n)}
}
