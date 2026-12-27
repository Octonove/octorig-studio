// SPDX-License-Identifier: MIT
// Evidencia fotométrica adicional. Pupila oscura junto a una región clara.
// La frontera de la mancha puede estar junto al borde de la esclerótica.
export function pigmento(v){
  const n=v.cols*v.rows,mascara=new Uint8Array(n),cola=new Int32Array(n)
  const gris=i=>(v.rgb[3*i]+v.rgb[3*i+1]*2+v.rgb[3*i+2])/4
  const resultados=[]
  for(let i=0;i<n;i++)if(Number.isFinite(v.z[i])&&gris(i)<78)mascara[i]=1
  for(let i=0;i<n;i++){
    if(!mascara[i])continue
    let m=1,u=0,t=0,x0=v.cols,x1=0,y0=v.rows,y1=0
    cola[0]=i;mascara[i]=0
    for(let j=0;j<m;j++){
      const p=cola[j],x=p%v.cols,y=Math.floor(p/v.cols)
      u+=x;t+=y;x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
      for(const k of [p-v.cols,p+v.cols,p-1,p+1]){
        if(!mascara[k]||Math.abs(k%v.cols-x)>1)continue
        mascara[k]=0;cola[m++]=k
      }
    }
    const w=x1+1-x0,h=y1+1-y0
    if(m<22||m<w*h*.50||w>v.cols*.13||h>v.rows*.16||w/h<.44||w/h>1.92)continue
    u/=m;t/=m
    const center=v.point(u,t)
    if(!center.every(Number.isFinite))continue
    // Se mide el estado de dos anillos de fondo con dieciséis radios.
    let blancos=0,borde=0
    for(let a=0;a<16;a++){
      const dx=Math.cos(a*Math.PI/8)*w,dy=Math.sin(a*Math.PI/8)*h
      const leer=d=>{
        const x=Math.round(u+dx*d),y=Math.round(t+dy*d),p=y*v.cols+x
        if(x<0||x>=v.cols||!Number.isFinite(v.z[p])||Math.abs(v.z[p]-center[2])*v.px>2*Math.max(w,h))return -1
        return p
      }
      const c=leer(.71),d=leer(1.1)
      if(c>=0&&gris(c)>104)borde++
      if(c>=0&&d>=0&&gris(c)>145&&gris(d)>139&&Math.abs(v.rgb[3*c]-v.rgb[3*c+2])<55)blancos++
    }
    if(blancos<4||borde<8)continue
    resultados.push({center,width:1.55*w/v.px,height:1.4*h/v.px,source:'pigmento',kind:'eye',
      confidence:.46+.28*blancos/16,votes:blancos,scales:2,semanticScore:.28+.25*borde/16})
  }
  return resultados.sort((a,b)=>b.confidence-a.confidence).slice(0,12)
}

