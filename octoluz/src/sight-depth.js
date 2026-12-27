// SPDX-License-Identifier: MIT
// Propuestas de la segunda vía. No se consultan los órganos de la vía primaria.
import {project} from './face-view.js'
import {Box3} from 'three'

export function girar(g,grados){
  const a=grados*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  const pos=g.pos.slice()
  for(let i=0;i<pos.length;i+=3){
    const x=pos[i],z=pos[i+2]
    pos[i]=c*x-s*z;pos[i+2]=s*x+c*z
  }
  const {min,max}=new Box3().setFromArray(pos)
  const span=Math.max(max.x-min.x,max.y-min.y)
  const vista=project({...g,pos},{cx:(min.x+max.x)/2,top:(min.y+max.y+span)/2,span,cols:448,rows:448})
  return {vista,inversa:([x,y,z])=>[c*x+s*z,y,c*z-s*x]}
}

const lum=(v,i)=>.28*v.rgb[i*3]+.58*v.rgb[i*3+1]+.14*v.rgb[i*3+2]
const mediana=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
// Extremos de color estables, delimitados por una frontera cerrada y con relieve
// central. Una isla de tinta plana o una región que toca la silueta no basta.
export function islas(v){
  const w=v.cols,h=v.rows,n=w*h
  const picos=[]
  for(const modo of ['saturacion','oscuro']){
    const activos=new Uint8Array(n),cola=new Int32Array(n)
    for(let i=0;i<n;i++){
      if(!Number.isFinite(v.z[i]))continue
      const a=v.rgb[i*3],b=v.rgb[i*3+1],c=v.rgb[i*3+2]
      activos[i]=modo==='oscuro'?lum(v,i)<67:Math.max(a,b,c)>125&&Math.max(a,b,c)-Math.min(a,b,c)>79
    }
    for(let i=0;i<n;i++)if(activos[i]){
      let m=1,x0=w,x1=0,y0=h,y1=0
      cola[0]=i;activos[i]=0
      for(let j=0;j<m;j++){
        const k=cola[j],x=k%w,y=Math.floor(k/w)
        x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
        for(const d of [1,-1,w,-w])if(activos[k+d]&&Math.abs((k+d)%w-x)<=1){
          cola[m++]=k+d;activos[k+d]=0
        }
      }
      const dx=x1-x0+1,dy=y1-y0+1,t=Math.max(dx,dy)
      if(t<6||t>.25*w||dx/dy<.49||dx/dy>2.05||m<.44*dx*dy||x0<t*.32||y0<t*.32||x1>=w-t*.32||y1>=h-t*.32)continue
      const x=Math.round((x0+x1)/2),y=Math.round((y0+y1)/2),k=y*w+x,z=v.z[k]
      if(!Number.isFinite(z))continue
      const radios=[],borde=[]
      for(let j=0;j<20;j++){
        const a=j*Math.PI/10
        const u=Math.round(x+.69*dx*Math.cos(a)),q=Math.round(y+.69*dy*Math.sin(a)),l=q*w+u
        if(!Number.isFinite(v.z[l]))continue
        radios.push((z-v.z[l])*v.px/t)
        borde.push(Math.hypot(...[0,1,2].map(c=>v.rgb[k*3+c]-v.rgb[l*3+c])))
      }
      if(radios.length<16||mediana(borde)<49)continue
      const curvatura=mediana(radios)
      const cavidad=modo==='oscuro'&&curvatura<-.029&&radios.filter(d=>d<-.012).length>=12
      if(!cavidad&&(curvatura<.049||curvatura>.95))continue
      picos.push({center:v.point(x,y),width:dx/v.px,height:dy/v.px,kind:cavidad?'radial':'eye',
        confidence:cavidad?.76:.59,votes:radios.length,scales:0,source:'volumen',curvatura})
    }
  }
  return picos.sort((a,b)=>b.width-a.width).slice(0,40)
}

// Un patrón de dos líneas transversales puede corresponder a párpados en
// reposo. Se exige un plano nasal independiente y un tercer surco más bajo.
export function ejes(v,eyes,mouths){
  const nuevos=[],pliegues=mouths.filter(t=>t.confidence>.49&&t.votes>=2&&t.width>t.height*1.35)
  const candidatos=[...eyes.filter(o=>o.confidence>=.39&&o.votes>=2),...pliegues]
  for(const a of candidatos)for(const b of candidatos){
    const d=b.center[0]-a.center[0]
    if(d<1.32*Math.max(a.width,b.width)||d>16*Math.min(a.width,b.width)||Math.abs(b.center[1]-a.center[1])>.18*d)continue
    if(a.width/b.width<.56||a.width/b.width>1.8||Math.abs(a.center[2]-b.center[2])>.25*d)continue
    const x=(a.center[0]+b.center[0])/2,y=(a.center[1]+b.center[1])/2
    const c=Math.round((x-v.cx)*v.px+v.cols/2),j=Math.round((v.top-y)*v.px),paso=d*v.px
    const k=Math.round(.17*paso)
    if(k<3||c-k<0||c+k>=v.cols||j<0)continue
    const perfil=[]
    for(let i=j+Math.round(.035*paso);i<Math.min(v.rows,j+.88*paso);i++){
      const l=i*v.cols+c,z=v.z[l],flanco=Math.max(v.z[l-k],v.z[l+k])
      if(Number.isFinite(z)&&Number.isFinite(flanco))perfil.push({i,z,h:(z-flanco)/d,frente:(z-Math.max(a.center[2],b.center[2]))/d})
    }
    if(!perfil.length)continue
    const cresta=perfil.filter(o=>o.h>.055&&o.frente>.125)
    const abajo=mouths.find(m=>m!==a&&m!==b&&m.confidence>.51&&Math.abs(m.center[0]-x)<d*.19&&
      (y-m.center[1])/d>.54&&(y-m.center[1])/d<1.51&&m.width>d*.28)
    if(a.kind!=='eye'&&b.kind!=='eye'&&abajo&&cresta.length>.115*paso){
      for(const o of [a,b]){
        // Debajo de cada arco de ceja buscar una línea oscura en la piel.
        const u=Math.round((o.center[0]-v.cx)*v.px+v.cols/2)
        const ancho=Math.round(.102*paso),alto=Math.max(2,Math.round(paso*.046))
        if(u<=ancho||u>=v.cols-ancho)continue
        let max=0,fila=0
        for(let l=j+Math.ceil(.17*paso);l<Math.min(v.rows-alto,j+.49*paso);l++){
          let suma=0
          for(let t=-ancho;t<=ancho;t++){
            const i=l*v.cols+u+t
            suma+=Math.min(lum(v,i-v.cols*alto),lum(v,i+v.cols*alto))-lum(v,i)
          }
          if(suma>max){max=suma;fila=l}
        }
        const center=v.point(u,fila)
        if(max>6*(2*ancho+1)&&center.every(Number.isFinite))nuevos.push({...o,center,width:d*.4,kind:'eye',source:'pliegue',confidence:.67})
      }
    }
    if(a.kind==='eye'&&b.kind==='eye'&&cresta.length>.10*paso&&Math.max(...cresta.map(t=>t.frente))>.28){
      const pico=cresta[Math.floor(cresta.length*.5)]
      const angosto=cresta.filter(t=>t.h>.086).length>.07*paso
      if(angosto)nuevos.push({center:v.point(c,pico.i),width:.32*d,height:.36*d,kind:'beak',source:'quilla',confidence:.63,votes:cresta.length,scales:0})
      // Bajo una nariz muy saliente, buscar una segunda línea de separación.
      // Se exige soporte a ambos lados para ignorar una sola mancha.
      if(Math.max(...cresta.map(t=>t.frente))<.5||paso<28)continue
      const banda=Math.round(paso*.24),alto=Math.max(2,Math.round(.046*paso))
      if(c<=banda||c+banda>=v.cols)continue
      let picoSurco=0,mejor=0
      for(let f=j+Math.round(.69*paso);f<Math.min(v.rows-alto,j+paso*1.53);f++){
        let total=0
        for(let u=c-banda;u<=c+banda;u++){
          const i=f*v.cols+u
          if(!Number.isFinite(v.z[i])||v.z[i]<a.center[2]||!Number.isFinite(v.z[i+alto*v.cols]))continue
          const tinta=Math.min(lum(v,i-alto*v.cols),lum(v,i+alto*v.cols))-lum(v,i)
          if(tinta>17||lum(v,i)<66&&tinta>6)total++
        }
        if(total>picoSurco){picoSurco=total;mejor=f}
      }
      const center=v.point(c,mejor)
      if(picoSurco>.78*banda&&center.every(Number.isFinite))nuevos.push({center,width:.57*d,height:.15*d,kind:'jaw',source:'surco',confidence:.59,votes:picoSurco,scales:0})
    }
  }
  return nuevos
}

