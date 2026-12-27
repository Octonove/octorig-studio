// SPDX-License-Identifier: MIT
// Donantes de material en la superficie de la cabeza, fuera del eje ocular.
// Selección robusta en espacio de imagen. Los multiplicadores de COLOR_0
// y la interpolación del tejido siguen en el espacio lineal de glTF.
import {superficie} from './eye-support.js'

const rgb=[0,1,2]
const unidad=x=>Math.max(0,Math.min(1,x))
const distancia=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const cuantil=(v,f)=>v.sort((a,b)=>a-b)[Math.floor((v.length-1)*f)]
const mediana=v=>rgb.map(k=>cuantil(v.map(p=>p.rgb[k]),.5))
const sRGB=v=>v<.0031308?v*12.92:1.055*v**(1/2.4)-.055
const lineal=v=>v<.04045?v/12.92:((v+.055)/1.055)**2.4

export function muestra(t,datos,map){
  const {a,b,c,i,j,k}=t
  const interpolar=({a:v,d},n)=>v[a*d+n]*i+v[b*d+n]*j+v[c*d+n]*k
  let uv,tex=[1,1,1]
  if(map&&datos.TEXCOORD_0){
    uv=[0,1].map(n=>interpolar(datos.TEXCOORD_0,n))
    if(!uv.every(Number.isFinite))return
    const px=uv.map((x,k)=>Math.floor((x-Math.floor(x))*(k?map.h:map.w)))
    const p=(px[0]+px[1]*map.w)*3
    tex=rgb.map(n=>map.pixels[p+n]/255)
  }
  const colores=rgb.map(n=>sRGB(lineal(tex[n])*unidad(datos.COLOR_0?interpolar(datos.COLOR_0,n):1)))
  return {rgb:colores,uv,tex}
}

// Microcontraste de pigmento existente. Si la textura no presenta un
// núcleo más oscuro que el contorno, no se sintetiza un iris.
export function contrasteIris(datos,tri,base,ojos,map,oclusores){
  if(!map||!datos.TEXCOORD_0||!datos.COLOR_0)return []
  const P=datos.POSITION.a,C=datos.COLOR_0
  const luz=c=>.23*c[0]+.68*c[1]+.09*c[2]
  return ojos.map(({center:[x,y,z],width:w,height:h,evidence,covered})=>{
    if(covered||evidence?.semantic!=='iris')return 0
    const rayo=superficie(P,tri,base,{x,y,z,w,h},[],.4)
    if(!rayo)return 0
    const puntos=[],centro=[],anillo=[]
    for(let i=-6;i<=6;i++)for(let j=-4;j<=4;j++){
      const u=i*.045,v=j*.06,t=rayo(u,v)
      if(!t||Math.abs(t.d-z)>.21*w||oclusores.has(t.a))continue
      const q=muestra(t,datos,map)
      if(!q)continue
      if(Math.hypot(u,v*h/w)<.108)centro.push(luz(q.rgb))
      if(Math.abs(u)>.18)anillo.push(luz(q.rgb))
    }
    if(centro.length<9||anillo.length<12)return 0
    const bajo=cuantil(centro,.27),alto=cuantil(anillo,.72)
    if(alto-bajo<.094)return 0
    for(let i=0;i<base;i++){
      const u=(P[3*i]-x)/w,v=(P[3*i+1]-y)/h,r=Math.hypot(u,v*h/w)
      if(r>.198||Math.abs(v)>.408||oclusores.has(i))continue
      const hit=rayo(u,v)
      if(!hit||Math.abs(hit.d-P[3*i+2])>.015*w||Math.abs(hit.d-z)>.22*w)continue
      const q=muestra({a:i,b:i,c:i,i:1,j:0,k:0},datos,map)
      if(!q)continue
      const densidad=unidad((alto-luz(q.rgb))/(alto-bajo))
      const f=unidad((.198-r)/.077)*unidad((.408-Math.abs(v))/.11)
      if(f*densidad>.03)puntos.push([i,1-.84*f*densidad])
    }
    if(puntos.length<4)return 0
    for(const [i,t] of puntos)for(const k of rgb)C.a[i*C.d+k]*=t
    return puntos.length
  })
}

export function epidermis(datos,tri,base,o,map){
  if(!datos.COLOR_0&&!map)return null
  const rayo=superficie(datos.POSITION.a,tri,base,o,[],1.05)
  if(!rayo)return null
  const fuera=[],nucleo=[],N=48
  let excluidos=0
  for(let i=0;i<N;i++){
    const theta=i*2*Math.PI/N,x=Math.cos(theta),y=Math.sin(theta)
    for(const r of [.13,.64,.735,.84,.97]){
      const t=rayo(x*r,y*r)
      if(!t||Math.abs(o.z-t.d)>1.09*o.w)continue
      if(o.recorte?.superpuestos.has(t.a)||o.recorte?.superpuestos.has(t.b)||o.recorte?.superpuestos.has(t.c)){excluidos++;continue}
      // Descartar el propio componente rígido incluso si la estimación
      // inicial de la red sólo abarcaba la pupila.
      if(r>.5&&o.aislado(t.a)){excluidos++;continue}
      const q=muestra(t,datos,map)
      if(!q||!q.rgb.every(Number.isFinite))continue
      if(o.inclinacion&&r>.5&&y>.14)continue
      if(r<.5)nucleo.push(q)
      else fuera.push({...q,r,i})
    }
  }
  if(fuera.length<20||nucleo.length<16)return null
  const iris=mediana(nucleo)
  // Una franja oscura del iris o un reflejo junto a la esclerótica no
  // representan la piel. Dar prioridad al consenso de las coronas externas.
  const periferia=fuera.filter(q=>q.r>.70)
  if(periferia.length<16)return null
  const exterior=mediana(periferia),dist=distancia(exterior,iris)
  // En piel con dos bandas de pigmento, la moda más clara puede
  // eliminar por completo la banda oscura. Conservar ambas direcciones.
  const bandas=o.semantic==='órbita en varias vistas'&&!o.continua&&
    cuantil(periferia.map(q=>q.rgb[1]),.8)-cuantil(periferia.map(q=>q.rgb[1]),.2)>.4
  const propios=bandas?periferia:fuera.filter(q=>dist<.17||distancia(q.rgb,iris)>.28*dist)
  if(propios.length<16)return null
  const tono=mediana(propios)
  const umbral=Math.min(.33,Math.max(.085,cuantil(propios.map(q=>distancia(q.rgb,tono)),.55)*1.8))
  const candidatos=bandas?propios:propios.filter(q=>distancia(q.rgb,tono)<=umbral)
  const direcciones=new Set(candidatos.map(q=>q.i)).size
  if(direcciones<11)return null
  // Mezcla equilibrada de los dos pigmentos. El área exterior no
  // debe imponer el tono de la banda que ocupa más píxeles.
  const centro=bandas?rgb.map(k=>[.2,.8].reduce((s,f)=>s+cuantil(candidatos.map(q=>q.rgb[k]),f)/2,0)):mediana(candidatos)
  // En un atlas con islas distintas, interpolar dos coordenadas UV de
  // origen puede barrer el iris o incluso otro objeto. Un ancla real de
  // textura y un campo de color por dirección evitan cruzar esas islas.
  const objetivo=rgb.map(k=>cuantil(candidatos.map(q=>q.rgb[k]),.88))
  candidatos.sort((a,b)=>distancia(a.rgb,objetivo)-distancia(b.rgb,objetivo))
  const ancla=candidatos[0]
  const factores=ancla.tex.map(x=>Math.max(1e-6,lineal(x)))
  const sectores=Array.from({length:N},(_,i)=>{
    const banda=candidatos.filter(q=>Math.min(Math.abs(q.i-i),N-Math.abs(q.i-i))<=2)
    const local=banda.length>=3?mediana(banda):centro
    const influencia=bandas?.24:.75
    return rgb.map(k=>unidad(lineal(influencia*local[k]+(1-influencia)*centro[k])/factores[k]))
  })
  const info={method:'outer-skin/1',rgb:centro.map(x=>Math.round(x*255)),
    coreRGB:iris.map(x=>Math.round(x*255)),samples:candidatos.length,directions:direcciones,
    bandas:bandas||undefined,excluded:fuera.length-candidatos.length+excluidos,anchor:ancla.uv??null}
  function aplicar(id,angulo){
    const j=(N+Math.round(angulo*N/(2*Math.PI))%N)%N
    if(ancla.uv)for(let k=0;k<2;k++)datos.TEXCOORD_0.a[2*id+k]=ancla.uv[k]
    const color=datos.COLOR_0
    if(color)for(const k of rgb)color.a[id*color.d+k]=sectores[j][k]
  }
  // El UV de referencia evita puentes entre islas de un atlas. El detalle
  // procede de un barrido de la piel real fuera del globo. La coordenada f
  // recorre la banda desde la raíz al punto de cierre, en reposo y en gesto.
  function transferir(id,u,lado,f){
    if(!datos.COLOR_0||!map)return
    const color=datos.COLOR_0,p=id*color.d
    const margen=Math.sqrt(Math.max(0,1-(u/.61)**2))
    const y=lado*(.24+.37*margen+.35*f)
    const t=rayo(u,y)
    if(!t||o.aislado(t.a)||Math.abs(o.z-t.d)>o.w*.77)return
    if(o.recorte?.superpuestos.has(t.a)||o.recorte?.superpuestos.has(t.b)||o.recorte?.superpuestos.has(t.c))return
    const q=muestra(t,datos,map)
    if(!q||!q.rgb.every(Number.isFinite))return
    const distanciaTono=distancia(q.rgb,centro)
    const tolerancia=Math.max(.13,umbral)
    const confianza=unidad((1.85*tolerancia-distanciaTono)/tolerancia)
    // Impedir que el remuestreo transporte pestañas o reflejos del iris.
    if(dist>.17&&distancia(q.rgb,iris)<.33*dist)return
    if(confianza<.03)return
    info.transferred=(info.transferred||0)+1
    for(const k of rgb){
      const local=unidad(lineal(q.rgb[k])/factores[k])
      color.a[p+k]+=confianza*.88*(local-color.a[p+k])
    }
  }
  // Conservar un solo texel de referencia para el paño y traer el
  // pigmento en espacio lineal desde el pie real de cada meridiano.
  function fundir(id,hit,peso){
    if(!datos.COLOR_0)return false
    const q=muestra(hit,datos,map)
    if(!q||!q.rgb.every(Number.isFinite))return false
    const {a,d}=datos.COLOR_0
    for(const k of rgb)a[d*id+k]+=peso*(unidad(lineal(q.rgb[k])/factores[k])-a[d*id+k])
    return true
  }
  return {info,aplicar,transferir,fundir}
}
