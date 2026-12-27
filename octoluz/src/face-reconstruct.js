// SPDX-License-Identifier: MIT
// Arco paramétrico en unidades de mandíbula, estimado a partir del
// perímetro tridimensional de la boca. No lee colores del material.
const limite=(x,a,b)=>Math.max(a,Math.min(x,b))
const tipos=['incisivo central','incisivo lateral','canino','premolar']
const potencia=(x,e)=>Math.sign(x)*Math.abs(x)**e
export function denticion(fila){
  const centros=Array.from({length:9},(_,i)=>fila((i-4)*4))
  const base=centros[4]
  const sagita=limite(base[1]-(centros[0][1]+centros[8][1])*.5,1.8,8.2)
  const anchos=[5.36,4.52,4.35,4.65]
  const piezas=[]
  for(const lado of [-1,1]){
    let acumulado=0
    for(const [j,ancho] of anchos.entries()){
      const x=lado*(acumulado+ancho/2)
      acumulado+=ancho
      const [y,z]=fila(x),perfil=base[1]-sagita*(x/16)**2
      // Desacoplar la curva dental de la sonrisa y de los pliegues labiales.
      const altura=base[0]+limite((y-base[0])*.25,-.86,.86)
      const profundidad=Math.min(perfil*.75+z*.25,z+.45)
      const giro=Math.atan(2*sagita*x/256)*.51
      piezas.push({x,y:altura,z:profundidad,ancho,giro,tipo:tipos[j],indice:j})
    }
  }
  return {sagita,piezas:piezas.sort((a,b)=>a.x-b.x)}
}

// Superior e inferior comparten el eje de erupción y tienen alturas
// distintas. El eje local +Z mira hacia el vestíbulo de la boca.
export function corona(rejilla,anadir,centro,radio,d,signo,pieza){
  const {giro,indice}=pieza,cos=Math.cos(giro),sin=Math.sin(giro)
  const tono=signo>0?[.58,.51,.41]:[.34,.275,.205]
  const puntos=[]
  for(let j=0;j<=10;j++){
    const v=j/10,lat=(v-.5)*Math.PI
    const h=potencia(Math.sin(lat),.66),hacia=h*signo
    const linea=[]
    for(let i=0;i<=18;i++){
      const ang=i*2*Math.PI/18
      const u=potencia(Math.cos(lat)*Math.sin(ang),.46)
      const w=potencia(Math.cos(lat)*Math.cos(ang),.59)
      const raiz=1-.19*Math.max(0,hacia)**2
      const x=radio[0]*raiz*u
      // Más relieve en el canino y una hendidura entre las dos cúspides
      // del premolar. Los incisivos tienen el borde más plano.
      const relieve=indice===2?.22*Math.abs(u):indice===3?.16*(1-Math.abs(w)):.032*u*u
      const y=radio[1]*(h+signo*relieve*Math.max(0,-hacia))
      const z=radio[2]*(raiz*w-.14*hacia)
      linea.push([centro[0]+cos*x+sin*z,centro[1]+y,centro[2]-sin*x+cos*z])
    }
    puntos.push(linea)
  }
  const resta=(a,b)=>a.map((v,k)=>v-b[k])
  rejilla(18,10,(a,b)=>{
    const i=Math.round(a*18),j=Math.round(b*10)
    const u=resta(puntos[j][(i+1)%18],puntos[j][(i+17)%18])
    const v=resta(puntos[Math.min(10,j+1)][i],puntos[Math.max(0,j-1)][i])
    const n=j===0||j===10?[0,j===0?-1:1,0]:
      [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    const brillo=.91+.085*Math.cos(a*2*Math.PI)-.08*(b-.5)*signo
    anadir(puntos[j][i],n,tono.map(x=>x*brillo),d)
  })
}

// Ajuste por mínimos cuadrados del casquete de la órbita sobre el relieve
// central. Un segundo ajuste limita la influencia de pestañas y gafas.
export function orbita(fondo,h,w){
  const muestras=[]
  for(let i=-6;i<=6;i++)for(let j=-4;j<=4;j++){
    const x=i*.064,y=j*.084,d=fondo(x,y)
    if(d>-.43&&d<.35)muestras.push({x,y,d})
  }
  let modelo=[0,0,0,-.45,-.44*(h/w)**2]
  const fila=(x,y)=>[1,x,y,x*x,y*y]
  const evaluar=(x,y)=>fila(x,y).reduce((s,c,k)=>s+c*modelo[k],0)
  if(muestras.length>=25)for(let it=0;it<2;it++){
    const A=Array.from({length:5},(_,i)=>Array.from({length:6},(_,j)=>j===i?.006:j===5?.006*modelo[i]:0))
    for(const {x,y,d} of muestras){
      const f=fila(x,y),peso=it?1/(1+((evaluar(x,y)-d)/.022)**2):1
      for(let i=0;i<5;i++)for(let j=0;j<6;j++)A[i][j]+=peso*f[i]*(j<5?f[j]:d)
    }
    for(let i=0;i<5;i++){
      const pivote=A[i][i]
      for(let j=i;j<6;j++)A[i][j]/=pivote
      for(let k=0;k<5;k++)if(k!==i){
        const c=A[k][i]
        for(let j=i;j<6;j++)A[k][j]-=c*A[i][j]
      }
    }
    modelo=A.map(r=>r[5])
    modelo[3]=limite(modelo[3],-1.42,-.07)
    modelo[4]=limite(modelo[4],-.88,-.025)
  }
  const error=Math.sqrt(muestras.reduce((s,p)=>s+(p.d-evaluar(p.x,p.y))**2,0)/Math.max(1,muestras.length))
  const confianza=muestras.length>=25?limite(1-error/.088,0,.92):0
  return {evaluar,datos:{muestras:muestras.length,coeficientes:modelo,error,confianza}}
}

