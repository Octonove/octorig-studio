// SPDX-License-Identifier: MIT
import {superficie} from './eye-support.js'
const limite=(v,a,b)=>Math.max(a,Math.min(v,b))

// Segundo estimador para una córnea que no es elipsoidal. No usar la caja
// sola: exigir un volumen pequeño, intersecciones cercanas al polo y una
// componente que atraviese más de un cuadrante de la ventana.
export function globoIrregular(pos,tri,n,grupos,o){
  const {w,h,x,y,z}=o
  const proy=superficie(pos,tri,n,o,[],.8)
  if(!proy)return null
  const votos=new Map()
  for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
    const t=proy(i*.057,j*.057)
    if(!t||Math.abs(t.d-z)>.265*w)continue
    const id=grupos.grupo[t.a]
    if(!votos.has(id))votos.set(id,[])
    votos.get(id).push([i,j,t.d])
  }
  for(const [id,puntos] of [...votos].sort((a,b)=>b[1].length-a[1].length)){
    if(puntos.length<15||!puntos.some(([i,j])=>Math.abs(i)+Math.abs(j)<6))continue
    if(new Set(puntos.map(([i,j])=>2*(i>0)+(j>0))).size<2)continue
    const c=grupos.cajas.get(id)
    const W=c[3]-c[0],H=c[4]-c[1],D=c[5]-c[2],X=c[0]+W/2,Y=c[1]+H/2
    if(c[6]<24||W<.78*w||W>2.25*w||H<.55*h||H>2.12*h||D<.135*W||D>1.3*W||
      W<.72*H||W>3.1*H||Math.abs(X-x)>.19*W||Math.abs(Y-y)>.21*H)continue
    let xy=0,xx=0
    for(let i=0;i<n;i++)if(grupos.grupo[i]===id){
      const u=pos[i*3]-X
      xy+=u*(pos[i*3+1]-Y);xx+=u*u
    }
    const pendiente=limite(xy/(xx||1),-.29,.29)
    const preserved={center:[X,Y,(c[5]+c[2])/2],radii:[W/2,H/2,D/2],vertices:c[6]}
    return {x:X,y:Y,z,w:W*1.055,h:H*1.07,rx:W*.62,ry:H*.64,pendiente,preserved,separado:true,
      aislado:i=>grupos.grupo[i]===id,componente:i=>grupos.grupo[i],id,apoyos:puntos.length,irregular:true}
  }
}

// Un pliegue alto de una malla escaneada puede unir ceja, pelo y piel.
// Estimar la continuación de la mejilla por debajo del ojo y localizar el
// cambio abrupto de relieve desde arriba. La máscara es de geometría, sin
// presuponer el tono del pelo ni inventar piel detrás de una zona cubierta.
export function recorteSuperior(pos,tri,n,o){
  const {w,h,x,y,z}=o
  const ray=superficie(pos,tri,n,o,[],.87)
  if(!ray)return null
  const corte=[],superpuestos=new Set()
  let cubiertos=0,abiertos=0
  for(let j=0;j<=80;j++){
    const u=-.61+j*.01525
    const bajo=ray(u,-.54)
    if(!bajo||Math.abs(bajo.d-z)>.74*w)return null
    let alto=.7
    for(let i=0;i<=60;i++){
      const v=-.5+i*.02,t=ray(u,v)
      if(!t)continue
      const d=(t.d-bajo.d)/w
      if(d>.195&&t.d>z+.073*w){
        alto=Math.min(alto,v-.062)
        if(d>.245)for(const k of [t.a,t.b,t.c])if(pos[3*k+2]>z+.112*w)superpuestos.add(k)
      }
    }
    if(alto<.32)cubiertos++
    else abiertos++
    corte.push(alto)
  }
  if(cubiertos<8||abiertos<19||superpuestos.size<4)return null
  // Excluir también los meridianos contiguos al escalón de profundidad.
  const limites=corte.map((v,i)=>Math.min(...corte.map((t,j)=>t+.027*Math.abs(i-j))))
  const leer=u=>limites[limite(Math.round((u+.61)/.01525),0,80)]
  let izq=0,der=0
  if(leer(0)<-.16)return null
  for(const s of [-1,1])for(let i=1;i<=38;i++){
    const u=i*.01525*s
    if(leer(u)<-.34)break
    if(s<0)izq=u
    else der=u
  }
  if(der-izq<.63)return null
  return {izq,der,leer,superpuestos,cubiertos}
}
