// SPDX-License-Identifier: MIT
// Tensores HWC con pesos HWIO y activación ReLU excepto en la salida lineal.
export function convoluciones(datos,red,c){
  let n=112
  if(datos.length!==n*n*c)throw Error('Se requiere un recorte de 112 × 112 con '+c+' canales')
  for(const {k,s,d,channels:m,w,b} of red.layers){
    const t=n/s,r=(k>>1)*d
    const a=new Float32Array(t*t*m)
    for(let y=0;y<t;y++)for(let x=0;x<t;x++){
      const i=(y*t+x)*m
      a.set(b,i)
      for(let v=0;v<k;v++){
        const py=y*s+v*d-r
        if(py<0||py>=n)continue
        for(let u=0;u<k;u++){
          const px=x*s+u*d-r
          if(px<0||px>=n)continue
          const j=(py*n+px)*c
          let p=(v*k+u)*c*m
          for(let h=0;h<c;h++){
            const valor=datos[j+h]
            if(valor===0){p+=m;continue}
            for(let o=i;o<i+m;o++)a[o]+=valor*w[p++]
          }
        }
      }
      if(k!==1)for(let o=i;o<i+m;o++)if(a[o]<0)a[o]=0
    }
    datos=a;n=t;c=m
  }
  return datos
}
