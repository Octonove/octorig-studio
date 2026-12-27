// SPDX-License-Identifier: MIT
// Seguimiento del surco en la proyección canónica (160 px entre ojos).
// No necesita nombres de personaje, directorios de pruebas ni guías.
const limitar=(v,a,b)=>Math.max(a,Math.min(v,b))
const mediana=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
const W=448,X=224
export function contorno(v,p){
  if(p.mode==='mask')return
  const w=p.mouthWidth*v.px,esperado=(v.top-p.mouth[1])*v.px
  if(!(w>35&&w<285&&esperado>182&&esperado<385))return
  const luz=new Float32Array(W*W),rojo=new Float32Array(W*W)
  for(let i=0;i<luz.length;i++){
    const r=v.rgb[3*i],g=v.rgb[3*i+1],b=v.rgb[3*i+2]
    luz[i]=(r+2*g+b)*.25
    rojo[i]=Math.min(r-g,r-b*.72)
  }
  const minimo=Math.max(199,Math.round(esperado-Math.max(36,w*.33)))
  const maximo=Math.min(386,Math.round(esperado+Math.max(58,w*.46)))
  const radio=limitar(Math.round(w*.5),30,103)
  const paso=2
  // Una banda clara sobre el corte con poco relieve puede ser esmalte.
  // El bigote suele estar adelantado respecto al labio o separado de él.
  function banda(i){
    const b=v.rgb[3*i+2],g=v.rgb[3*i+1],r=v.rgb[3*i]
    return Math.min(r,g,b)>146&&Math.max(r,g,b)-Math.min(r,g,b)<52
  }
  function coste(x,y){
    const i=y*W+X+x
    if(!Number.isFinite(v.z[i])||!Number.isFinite(v.z[i-10*W]+v.z[i+10*W]))return -210
    let senal=-20,pigmento=0
    for(const d of [4,8,13]){
      const arriba=luz[i-d*W]-luz[i],abajo=luz[i+d*W]-luz[i]
      senal=Math.max(senal,Math.min(86,arriba,abajo)*.71+.28*Math.min(95,(arriba+abajo)/2))
      pigmento=Math.max(pigmento,rojo[i+d*W],rojo[i-d*W])
    }
    const hueco=(.5*(v.z[i-5*W]+v.z[i+5*W])-v.z[i])*v.px
    const penalizar=Math.abs(y-esperado)*.31+Math.max(0,luz[i]-104)*.7
    return senal+limitar(hueco,-4,4)*2+limitar(pigmento-30,-26,45)*.38-penalizar
  }
  const n=maximo-minimo+1
  const previo=new Float64Array(n),rutas=[]
  const mitad=Math.floor(radio/paso)
  for(let x=-mitad;x<=mitad;x++){
    const siguiente=new Float64Array(n),ruta=new Int16Array(n)
    for(let i=0;i<n;i++){
      let m=-Infinity
      for(let j=Math.max(0,i-3);j<=Math.min(n-1,i+3);j++){
        const s=previo[j]-4.8*(j-i)**2
        if(s>m){m=s;ruta[i]=j}
      }
      siguiente[i]=m+coste(paso*x,minimo+i)
    }
    rutas.push(ruta);previo.set(siguiente)
  }
  let j=previo.indexOf(Math.max(...previo))
  const trazo=[]
  for(let i=rutas.length-1;i>=0;i--){trazo[i]=minimo+j;j=rutas[i][j]}
  const referencia=x=>trazo[limitar(Math.round(x/paso)+mitad,0,trazo.length-1)]
  const puntos=[],centros=[]
  for(let x=-radio;x<=radio;x+=2){
    const y=referencia(x),i=y*W+X+x
    if(Math.abs(x)<.57*radio){
      const clara=[],gris=[],relieve=[],labio=[]
      for(let h=2;h<=Math.min(w*.41,55);h++){
        const k=i-W*h
        if(banda(k))clara.push(h)
        const c=luz[k]
        const dz=(v.z[k]-v.z[i])*v.px
        if(h>=w*.095&&h<w*.39&&Number.isFinite(dz)){
          const b=v.rgb[3*k+2],r=v.rgb[3*k],g=v.rgb[3*k+1]
          const neutro=Math.max(r,g,b)-Math.min(r,g,b)<48
          if((neutro&&c>118&&rojo[k]<16)||(c<72&&r>b&&r-g<54&&h>.115*w&&dz>5))gris.push(h)
          relieve.push(dz)
        }
        if(h<14)labio.push(rojo[i+W*h])
      }
      centros.push({y,calidad:coste(x,y),tono:Math.max(...labio),claro:clara.length,distancia:clara[0]??100,
        gris:gris.length,pico:Math.max(-20,...relieve)})
    }
    puntos.push(coste(x,y)>12)
  }
  const centro=mediana(centros.map(a=>a.y)),tono=mediana(centros.map(a=>a.tono))
  const calidad=mediana(centros.map(a=>a.calidad))
  if(puntos.filter(Boolean).length<puntos.length*.48||calidad<15||!Number.isFinite(v.point(X,centro)[2]))return
  const base=mediana(centros.map(a=>a.pico))
  const claro=mediana(centros.map(a=>a.claro)),distancia=mediana(centros.map(a=>a.distancia))
  const gris=mediana(centros.map(a=>a.gris))
  const vello=gris>=Math.max(6,w*.046)&&base>Math.max(10,.093*w)&&tono>24
  const esmalte=claro>w*.045&&distancia<.17*w&&!vello
  const sesgo=(referencia(-radio*.86)-referencia(radio*.86))/v.px
  const curva=Array.from({length:25},(_,j)=>{
    const x=(j/12-1)*radio
    const y=[1,2,3,2,1].reduce((s,c,k)=>s+c*referencia(x+(k-2)*2),0)/9
    return v.top-y/v.px
  })
  return {curva,centro:referencia(0),tono,calidad,esmalte,vello,sesgo,gris,claro,base,distancia,
    apoyo:puntos.filter(Boolean).length/puntos.length}
}

export function confirmar(v,p,mapa,c){
  if(!c||p.mode==='mask'||c.apoyo<.48)return
  const previo=p.mode
  const w=p.mouthWidth*v.px
  const m=p.regions.mouth
  const evidencia={anterior:previo,apoyo:c.apoyo,sesgo:c.sesgo,vello:c.vello,esmalte:c.esmalte,
    intensidad:c.calidad,relieve:c.base,gris:c.gris,claro:c.claro,distancia:c.distancia,tono:c.tono}
  m.trazado=evidencia
  if(c.esmalte||previo==='open'&&p.exposedTeeth&&!c.vello&&c.claro>=w*.04){
    p.mode='open';p.exposedTeeth=true;p.teeth=false
    p.mouthHeight??=(c.claro+5)/v.px
    return
  }
  if(previo==='open'&&!p.exposedTeeth&&!c.vello)return
  p.mode=c.vello?'beard':'closed'
  p.teeth=!c.vello
  p.exposedTeeth=false
  delete p.mouthHeight
  const borde=v.point(X,c.centro)
  if(!borde.every(Number.isFinite))return
  p.mouth=borde
  m.contact=c.curva
  delete m.band
  p.curve=limitar((c.curva[0]+c.curva[24])*.5-p.mouth[1],-p.mouthWidth*.31,p.mouthWidth*.31)
  for(let x=Math.round(-w*.54);x<=w*.54;x++){
    const j=limitar(Math.round(12+24*x/w),0,24),y=Math.round((v.top-c.curva[j])*v.px)
    for(let k=-Math.round(w*.37);k<=w*.25;k++){
      const i=(y+k)*W+X+x
      if(!Number.isFinite(v.z[i]))continue
      if(Math.abs(k)<=Math.max(2,w*.025))mapa[i]=6
      else if(k< -w*.06&&c.vello&&(mapa[i]===7||(v.z[i]-p.mouth[2])*v.px>8))mapa[i]=9
      else if(!c.vello&&mapa[i]===9&&Math.abs(k)<w*.15)mapa[i]=6
      else if(mapa[i]===7)mapa[i]=1
    }
  }
}

