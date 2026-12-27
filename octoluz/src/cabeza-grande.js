// SPDX-License-Identifier: MIT
import {sobre} from './piezas-altas.js'

// En una mascota la mandíbula queda a la altura de los hombros. El ajuste general pone el
// cuello dentro de la cabeza y las mejillas se mueven con los brazos.
const suave=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}

// Ancho y fondo cerca del eje en cada centésima de la altura. Cortar las aristas
// evita depender de la densidad de vértices.
export function secciones(pos,tri,h,desde,hasta){
  const niveles=[]
  for(let n=desde;n<=hasta;n++){
    const y=n*h/100
    let izq=0,der=0,del=-Infinity,det=Infinity
    for(let i=0;i<tri.length;i+=3)for(let k=0;k<3;k++){
      const a=3*tri[i+k],b=3*tri[i+(k+1)%3]
      if((pos[a+1]<y)===(pos[b+1]<y))continue
      const t=(y-pos[a+1])/(pos[b+1]-pos[a+1])
      const x=pos[a]+t*(pos[b]-pos[a])
      if(Math.abs(x)>h*.195)continue
      const z=pos[a+2]+t*(pos[b+2]-pos[a+2])
      izq=Math.min(izq,x);der=Math.max(der,x);del=Math.max(del,z);det=Math.min(det,z)
    }
    const ancho=der-izq,fondo=del-det
    if(ancho>.016*h&&fondo>.018*h)niveles.push({n,ancho,fondo,z:(del+det)/2,valor:(ancho+.58*fondo)/h})
  }
  return niveles
}

// Solo actúa si la sección más estrecha sobre los hombros está claramente por debajo del
// cuello calculado y la cabeza se ensancha enseguida por encima.
export function separarCabeza(p,h,T,joints,{indices,weights}){
  const hueso=n=>joints.find(j=>j.name===n),cuello=hueso('Neck'),cabeza=hueso('Head'),altura=j=>100*j.position[1]/h
  const hombros=Math.min(altura(hueso('LeftArm')),altura(hueso('RightArm')))
  const niveles=secciones(p,T,h,Math.ceil(hombros-2.5),Math.ceil(altura(cuello))+8)
  const corte=niveles.filter(s=>s.n<=altura(cuello)+3).sort((a,b)=>a.valor-b.valor)[0]
  if(!(corte?.n<=altura(cuello)-1.5)||!niveles.some(s=>s.n>corte.n&&s.n<=corte.n+6&&s.ancho>=1.7*corte.ancho))return null
  const y0=corte.n*h/100,partes=sobre(p,T,h,corte.n/100),mayor=partes.reduce((a,b)=>b.ids.length>a.ids.length?b:a)
  // Ojos, pelo o sombrero sueltos van con la cabeza. Un brazo levantado queda fuera de su contorno.
  const propias=partes.filter(a=>[0,2].every(k=>a.centro[k]>=mayor.min[k]&&a.centro[k]<=mayor.max[k]))
  const id=joints.indexOf(cabeza)
  let vertices=0
  for(const i of propias.flatMap(a=>a.ids)){
    const t=suave(y0,y0+.028*h,p[3*i+1]),pesos=new Map([[id,t]])
    for(let k=4*i;k<4*i+4;k++)if(weights[k])pesos.set(indices[k],(pesos.get(indices[k])??0)+(1-t)*weights[k])
    const orden=[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,4),suma=orden.reduce((s,q)=>s+q[1],0)
    for(let k=0;k<4;k++){indices[4*i+k]=orden[k]?.[0]??0;weights[4*i+k]=orden[k]?orden[k][1]/suma:0}
    vertices++
  }
  cuello.position=[cuello.position[0],y0-.012*h,corte.z]
  cabeza.position=[cabeza.position[0],y0+.02*h,corte.z]
  return {metodo:'sección del cuello',altura:corte.n/100,vertices}
}
