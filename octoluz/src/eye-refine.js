// SPDX-License-Identifier: MIT
// Revisión de ojos aislados. Una costura de UV, de normales o de material
// no debe romper un volumen en varias piezas. La unión es sólo de lectura.
import {project} from './face-view.js'

export function islas({pos,tri}){
  const n=pos.length/3,grupo=Uint32Array.from({length:n},(_,i)=>i),unicos=new Map()
  function raiz(i){
    while(grupo[i]!==i){grupo[i]=grupo[grupo[i]];i=grupo[i]}
    return i
  }
  for(const i of tri){
    if(grupo[i]!==i)continue
    const id=pos[3*i]+'/'+pos[3*i+1]+'/'+pos[3*i+2]
    if(unicos.has(id))grupo[i]=unicos.get(id)
    else unicos.set(id,i)
  }
  for(let i=0;i<tri.length;i+=3){
    const a=raiz(tri[i])
    grupo[raiz(tri[i+1])]=a;grupo[raiz(tri[i+2])]=a
  }
  const cajas=new Map()
  for(const i of unicos.values()){
    const id=raiz(i)
    // El índice de la raíz es interno y cambia al reordenar una costura.
    if(!cajas.has(id))cajas.set(id,{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],vertices:0})
    const c=cajas.get(id)
    c.vertices++
    for(let k=0;k<3;k++){
      c.min[k]=Math.min(c.min[k],pos[3*i+k])
      c.max[k]=Math.max(c.max[k],pos[3*i+k])
    }
  }
  const piezas=[]
  for(const c of cajas.values()){
    const [w,h,d]=c.max.map((x,j)=>x-c.min[j])
    if(c.vertices<9||!(w>0&&h>0&&d>0)||w>1.92*h||h>1.95*w||d<.11*w||d>1.51*w)continue
    const centro=c.min.map((x,j)=>(x+c.max[j])*.5)
    const polo=[centro[0],centro[1],c.max[2]]
    const redondo=c.vertices>60&&Math.max(w,h,d)<1.12*Math.min(w,h,d)
    Object.assign(c,{w,h,d,centro,polo,redondo,error:0})
    piezas.push(c)
  }
  for(const i of unicos.values()){
    const c=cajas.get(raiz(i))
    if(!c.redondo)continue
    const [x,y,z]=c.centro
    const r=2*Math.hypot((pos[3*i]-x)/c.w,(pos[3*i+1]-y)/c.h,(pos[3*i+2]-z)/c.d)
    c.error+=(r-1)**2/c.vertices
  }
  for(const p of piezas)p.esfera=p.redondo&&Math.sqrt(p.error)<.046
  return piezas
}

const distancia=(q,t)=>Math.hypot(...q.center.map((v,k)=>(v-t.polo[k])/[t.w,t.h,t.w][k]))
const mediana=a=>a.sort((x,y)=>x-y)[a.length>>1]

// Contrastar el polo y su relieve en una proyección independiente del
// tamaño detectado. Un botón de igual volumen aún necesita un iris medible.
function frente(g,p){
  const [x,y,z]=p.polo,w=p.w,h=p.h,span=Math.max(w,h)*1.45
  const v=project(g,{cx:x,top:y+span/2,span,cols:96,rows:96})
  const centro=v.z[48*97]
  if(!Number.isFinite(centro)||Math.abs(centro-z)>.22*w)return
  const interior=[],exterior=[],arcos=[]
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12
    for(const r of [.115,.34,.43]){
      const j=Math.round(48+Math.cos(a)*r*w*v.px)+96*Math.round(48+Math.sin(a)*r*h*v.px)
      if(!Number.isFinite(v.z[j]))continue
      const l=(v.rgb[j*3]+2*v.rgb[j*3+1]+v.rgb[j*3+2])/4
      if(r===.34)arcos.push((centro-v.z[j])/w)
      else (r<.2?interior:exterior).push(l)
    }
  }
  if(Math.min(interior.length,exterior.length,arcos.length)<21)return
  const curva=mediana(arcos),contraste=mediana(exterior)-mediana(interior)
  if(p.esfera&&(curva<.065||curva>.225||contraste<34))return
  const paso=Math.max(2,Math.round(.22*w*v.px))
  const pendiente=(v.z[48*97-paso]-v.z[48*97+paso])*v.px/(paso*2)
  const giro=Math.atan(pendiente)*180/Math.PI
  const yaw=!p.esfera&&curva>.035&&Math.abs(giro)>19&&Math.abs(giro)<62?giro:0
  return {center:[x,y,centro],width:w,height:h,curva,contraste,yaw}
}

// Cuando una vista oblicua conserva el iris pero pierde toda una mejilla,
// contrastar el centro frontal con la córnea y el limbo. Así se elige el
// plano de cierre sin imponer la dirección de la cámara del detector.
function ejeFrontal(g,q,t){
  const iris=q.evidence?.semantic==='iris'&&q.evidence?.sclera&&t?.width>1.3*q.width
  if(!((q.evidence?.lateral||iris)&&q.evidence.annulus>.66&&t?.obliqueSupport&&
       t.semanticScore>.68&&t.confidence>.66&&!t.yaw))return
  const [x,y,z]=t.center,w=t.width,h=t.height
  if(Math.hypot(...t.center.map((v,k)=>v-q.center[k]))>.4*w||w<.8*q.width||w>(iris?2:1.45)*q.width)return
  const perfil=frente(g,{polo:t.center,w,h,esfera:false})
  if(!perfil||perfil.contraste<36||perfil.curva<.025||Math.abs(z-perfil.center[2])>.08*w)return
  const span=1.76*Math.max(w,h),v=project(g,{cx:x,top:y+span/2,span,cols:96,rows:96})
  for(let i=0;i<32;i++){
    const theta=i*Math.PI/16
    const k=48*97+Math.round(.62*w*v.px*Math.cos(theta))+96*Math.round(.62*h*v.px*Math.sin(theta))
    if(!(Math.abs(v.z[k]-z)<.58*w))return
  }
  return {...q,center:perfil.center,width:w,height:h,
    evidence:{...q.evidence,lateral:false,yaw:0,frontalFit:true,sourceYaw:q.evidence.yaw,limbContrast:perfil.contraste}}
}

// Ojos de pigmento oscuro en una malla continua. Estimar la silueta desde
// fuera hacia dentro para que un brillo blanco no recorte el diámetro.
function limbo(g,q){
  const [x,y,z]=q.center,w=q.width,span=2.2*w
  const v=project(g,{cx:x,top:y+span/2,span,cols:128,rows:128}),borde=[],piel=[]
  const gris=i=>(v.rgb[i*3]+v.rgb[i*3+1]*2+v.rgb[i*3+2])/4
  for(let j=0;j<48;j++){
    const theta=j*Math.PI/24,u=Math.cos(theta),t=Math.sin(theta)
    const id=r=>64*129+Math.round(r*u)-128*Math.round(r*t)
    const i=id(49)
    if(Number.isFinite(v.z[i]))piel.push(gris(i))
    for(let r=46;r>=9;r--){
      const k=id(r)
      if(Math.abs(v.z[k]-z)<.64*w&&gris(k)<139&&gris(id(r+4))>168){
        borde.push([u*r,t*r]);break
      }
    }
  }
  if(borde.length<41||piel.length<43||mediana(piel)<195)return
  const centro=[0,1].map(k=>{
    const valores=borde.map(p=>p[k]).sort((a,b)=>a-b)
    return (valores[1]+valores.at(-2))*.5
  })
  const radios=borde.map(([a,b])=>Math.hypot(a-centro[0],b-centro[1]))
  const radio=mediana(radios)
  if(radio<18||radio>38||Math.hypot(...centro)>9||mediana(radios.map(r=>Math.abs(r-radio)))>2.2)return
  const center=v.point(64+centro[0],64-centro[1])
  if(!(Math.abs(center[2]-z)<.15*w))return
  const d=2*(radio+1)/v.px
  return {...q,center,width:d,height:d,
    evidence:{...q.evidence,limbSamples:borde.length,frontalFit:true}}
}

// Sólo tras confirmar una cara, su boca y al menos un ojo. Cada candidato
// exige un máximo propio del testigo, una superficie coincidente y espacio
// para un canal. No se refleja ningún ojo al otro lado de un eje.
export function completarOjos(g,a){
  const {audit,eyes,mouths}=a
  const informe={method:'isolated-volume/1',accepted:[],refined:[],rejected:[]}
  if(!eyes.length||!mouths.length||audit.contexto.personaje<.63||audit.objeto.veto||
     a.method!=='variable'||eyes.every(o=>o.covered))return informe
  const red=audit.testigo.eyes,primario=audit.primario.eyes
  for(const {grupo,i,j} of audit.contraste.pares){
    if(grupo!=='eyes')continue
    const q=primario.filter(o=>o.confidence>=.45)[i],k=eyes.indexOf(q)
    if(k<0)continue
    const frontal=ejeFrontal(g,q,red[j])
    if(frontal){eyes[k]=frontal;informe.refined.push({witness:j,axis:'frontal',pole:frontal.center})}
  }
  for(const [j,q] of eyes.entries())if(q.evidence?.semantic==='orbitaContextual'){
    const ajuste=limbo(g,q)
    if(ajuste){eyes[j]=ajuste;informe.refined.push({axis:'limb',pole:ajuste.center,diameter:ajuste.width})}
  }
  const piezas=islas(g),usados=new Set(),candidatos=[]
  for(const p of piezas){
    const test=red.filter(t=>t.confidence>=.54&&t.semanticScore>=.37&&t.votes>=2&&
      t.width/p.w>.48&&t.width/p.w<1.88&&distancia(t,p)<.32)
      .sort((a,b)=>distancia(a,p)-distancia(b,p))[0]
    if(!test)continue
    const previo=eyes.find(o=>!o.covered&&!o.evidence?.lateral&&distancia(o,p)<.69&&
      o.width/p.w>.37&&o.width/p.w<2.1)
    const origen=primario.find(o=>!o.covered&&o.confidence>=.79&&o.evidence?.convexity>.03&&
      o.width/p.w>.62&&o.width/p.w<2.1&&distancia(o,p)<.69)
    const solido=p.esfera&&test.semanticScore>=.69&&test.confidence>=.67&&test.votes>=3
    if(!solido&&!origen&&previo?.evidence?.semantic!=='orbitaContextual')continue
    if(!previo&&!solido&&!(origen&&test.obliqueSupport&&test.confidence>=.64))continue
    candidatos.push({p,test,previo,origen,solido})
  }
  candidatos.sort((a,b)=>distancia(a.test,a.p)-distancia(b.test,b.p))
  for(const {p,test,previo,origen,solido} of candidatos.slice(0,48)){
    if(usados.has(test)||previo&&usados.has(previo))continue
    const indice=red.indexOf(test)
    const descartar=reason=>informe.rejected.push({witness:indice,reason})
    const cerca=o=>Math.hypot((o.center[0]-p.polo[0])/(p.w+o.width),
      (o.center[1]-p.polo[1])/(p.h+o.height))<.55&&Math.abs(o.center[2]-p.polo[2])<p.w
    if(eyes.some(o=>o!==previo&&cerca(o))||mouths.some(cerca)){
      descartar('Solapamiento con un órgano confirmado');continue
    }
    const perfil=frente(g,p)
    if(!perfil){descartar('Polo, relieve o contraste incompatibles');continue}
    const {center,width,height,curva,contraste,yaw}=perfil
    if(!previo&&!solido&&!(curva>.012&&curva<.26)){
      descartar('Curvatura sin soporte suficiente');continue
    }
    const fuente=previo||origen
    const evidence={...(fuente?.evidence??{semantic:'globe'}),shell:true,roundShell:!!solido,
      witness:indice,vertices:p.vertices,curvature:curva,limbContrast:contraste,recovered:!previo}
    const o={center,width,height,evidence,confidence:fuente?.confidence??Math.min(test.confidence,test.semanticScore)}
    if(yaw){
      evidence.lateral=true;evidence.yaw=yaw
      o.width/=Math.cos(yaw*Math.PI/180)
    }
    const info={witness:indice,pole:center,diameters:[width,height,p.d],vertices:p.vertices,
      normalizedError:distancia(test,p),sphere:!!p.esfera,contrast:contraste}
    if(previo){eyes[eyes.indexOf(previo)]=o;informe.refined.push(info)}
    else {eyes.push(o);informe.accepted.push(info)}
    usados.add(test);usados.add(previo)
  }
  if(informe.accepted.length)eyes.sort((a,b)=>a.center[0]-b.center[0]||a.center[1]-b.center[1])
  return informe
}
