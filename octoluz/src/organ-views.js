// SPDX-License-Identifier: MIT
import {componentes,distancia,frontal,propuestas,saturar} from './organ-components.js'

// Vista ortográfica sobre la malla original. Un yaw positivo coloca la
// cámara en +X. El ancho devuelto se conserva en su plano de observación.
export function laterales(g,v,ojos){
  const salida=[]
  for(const yaw of [-52,52]){
    const s=Math.sin(yaw*Math.PI/180),c=Math.cos(yaw*Math.PI/180)
    const pos=new Float64Array(g.pos.length)
    for(let i=0;i<pos.length;i+=3){
      const x=g.pos[i],z=g.pos[i+2]
      pos[i]=c*x-s*z;pos[i+1]=g.pos[i+1];pos[i+2]=s*x+c*z
    }
    const vista=frontal({...g,pos})
    if(!vista)continue
    for(const o of propuestas(vista).ojos){
      const e=o.evidence
      if(!o.fuerte||o.valor<.73||e.shape<.4||e.coverage<.85||
        !(e.sclera&&(e.iris>.5||e.highlight>.01)||e.iris>.72&&e.socket>.48||
          e.highlight>.024&&e.convexity>.04||e.semantic==='drawn'))continue
      // Si el tejido está mucho más inclinado que el plano de la cámara,
      // la inclinación puede producir un falso disco en una textura plana.
      const pendiente=(vista.dep(o.x+.25*o.a,o.y,1)-vista.dep(o.x-.25*o.a,o.y,1))/(.5*o.a)
      if(Math.abs(pendiente)>.69)continue
      const [u,h,w]=vista.point(o.x,o.y)
      const center=[c*u+s*w,h,c*w-s*u]
      if(!center.every(Number.isFinite))continue
      const x=(center[0]-v.cx)*v.px+v.cols/2,y=(v.top-h)*v.px
      const a=o.a*v.px/vista.px,b=o.b*v.px/vista.px,tam=Math.sqrt(a*b)
      if((x-v.cols/2)*Math.sign(s)<.6*tam)continue
      // Descartar pigmentos en el dorso y fusionar observaciones de una
      // misma órbita sin modificar el número de ojos del lado opuesto.
      const frente=v.point(x,y)[2]
      if(!Number.isFinite(frente)||(frente-center[2])*v.px>.45*tam)continue
      if([...ojos,...salida].some(p=>distancia(p,{x,y})<.74*Math.max(p.tam,tam)))continue
      salida.push({x,y,a,b,tam,center,valor:o.valor,evidence:{...e,yaw,lateral:true}})
    }
  }
  return salida
}

// La línea de cierre suele tener muy poco contraste absoluto. Se extrae
// respecto a dos franjas vecinas. Una ceja da apoyo local, nunca genera por
// sí misma el ojo que se esperaría encontrar debajo.
function trazos(v,paso,corte){
  const {l,cols}=v,d=cols*paso,diferencia=new Float32Array(l.length)
  for(let i=d;i<l.length-d;i++)
    diferencia[i]=l[i]-.35*(l[i-d]+l[i+d])-.3*Math.min(l[i-d],l[i+d])
  const lista=[]
  for(const c of componentes({...v,l:diferencia},-corte)){
    const {x,y,a,b}=c
    // En un arco uniforme el centroide puede separarse de la mitad de
    // la caja hasta un sexto de la altura incluso con simetría perfecta.
    if(a<18||a>paso*17||a<paso*3||a/b<3.6||a/b>23||c.relleno<.27||c.sesgo>(c.l<-110 ? .18 : .12)||
      v.mask(x,y,.56*a,.36*a)<.996)continue
    const linea=[]
    for(let j=-5;j<=5;j++){
      const X=Math.round(x+j*.084*a)
      let min=-corte,Y
      for(let i=c.y0;i<=c.y1;i++){
        const f=diferencia[cols*i+X]
        if(f<min){min=f;Y=i}
      }
      if(Y!==undefined)linea.push({u:j/5,y:Y})
    }
    if(linea.length<10)continue
    const media=f=>linea.reduce((n,p)=>n+f(p),0)/linea.length
    const y0=media(p=>p.y),t=media(p=>p.u**2)
    const curva=media(p=>(p.u**2-t)*(p.y-y0))/media(p=>(p.u**2-t)**2)
    const error=media(p=>Math.abs(p.y-y0-curva*(p.u**2-t)))/a
    if(error>.046||Math.abs(curva)>.23*a)continue
    lista.push({...c,y:y0,curva:curva/a,error})
  }
  return lista
}
export function cerrados(v,oscuros,abiertos){
  const opciones=[...trazos(v,4,10),...trazos(v,8,18),...trazos(v,14,39)]
  const salida=[]
  for(const c of opciones.sort((a,b)=>b.a-a.a)){
    const {x,y,a}=c
    if([...abiertos,...salida].some(o=>distancia(c,o)<.86*Math.max(o.tam,a)))continue
    const ceja=oscuros.some(p=>p.a>.85*a&&p.a<2.55*a&&p.a/p.b>3&&p.l<110&&p.relleno<.72&&
      Math.abs(p.x-x)<.4*a&&y-p.y>.32*a&&y-p.y<1.17*a&&p.sesgo<.12)
    const par=opciones.some(p=>p!==c&&Math.abs(p.x-x)>1.2*a&&Math.abs(p.x-x)<4*a&&
      Math.abs(p.y-y)<.19*a&&p.a/a>.71&&p.a/a<1.42&&Math.abs(p.curva-c.curva)<.1)
    const grafico=-c.l>76&&c.relleno<.7&&Math.abs(c.curva)>.047&&c.error<.022
    if(!(ceja&&par||ceja&&grafico||grafico&&par))continue
    const valor=saturar(.53+.13*Number(ceja)+.09*Number(par)+.14*Number(grafico)-c.error)
    salida.push({x,y,a,b:.24*a,tam:.67*a,covered:true,valor,
      evidence:{semantic:'closed',brow:ceja,paired:par,contrast:-c.l,curvature:c.curva,fit:1-c.error}})
  }
  return salida
}
