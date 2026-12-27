// SPDX-License-Identifier: MIT
// Rescate para bustos en los que la referencia es el modelo completo.
// No se usa el pivote del esqueleto como estimador de altura de la boca.
import {project} from './face-view.js'
import {locate} from './face-landmarks.js'
import {segmentar} from './face-segment.js'

const limitar=(x,a,b)=>Math.max(a,Math.min(b,x))
const corto=x=>Math.round(x*1000)/1000

// Exigir el mismo conjunto desde dos escalas o alturas del relieve nasal.
// Descartar en particular
// los máximos de pigmentación con nariz plana o sin relieve del puente.
export function acuerdoHumano(options,m){
  const candidatos=[]
  for(const a of options){
    const {nose:n,eye:e,mouth:b,score}=a,d=e.d
    if(score<.66||n.value<.71||n.rise<.085||n.rise>.45||e.score<.5||b.score<.38||
      d<62||d>168||n.y-e.y<.29*d||n.y-e.y>.79*d||
      b.y-n.y<.19*d||b.y-n.y>.64*d||b.y-e.y<.69*d||b.y-e.y>1.21*d)continue
    const punta=m.dep(n.x,n.y,.04*d)
    const cuencas=[-1,1].map(s=>m.dep(e.x+s*d*.5,e.y,.07*d))
    const fondo=(punta-Math.max(...cuencas))/d
    const puente=(m.dep(e.x,e.y,.055*d)-Math.max(...cuencas))/d
    if(fondo<.18||fondo>.78||puente<.028||Math.abs(cuencas[0]-cuencas[1])>.17*d)continue
    candidatos.push({...a,fondo,puente})
  }
  for(const a of candidatos){
    const d=a.eye.d
    const apoyos=candidatos.filter(b=>a!==b&&
      (Math.abs(Math.log(a.nose.d/b.nose.d))>.2||Math.abs(a.nose.y-b.nose.y)>.11*d)&&
      Math.abs(a.eye.x-b.eye.x)<.11*d&&Math.abs(a.eye.y-b.eye.y)<.085*d&&
      Math.abs(a.eye.d-b.eye.d)<.22*d&&Math.abs(a.mouth.y-b.mouth.y)<.10*d)
    if(apoyos.length)return {...a,apoyos:apoyos.length}
  }
  return null
}

// Regularizar la máscara respecto de la abertura pigmentada. En escaneos
// oscuros la ceja y la sombra de la cuenca se fusionan con el iris.
function abertura(o,v,m,e){
  const d=e.d,x=e.x+o.side*d*.5,y=e.y
  let mejor=-Infinity,cx=x,cy=y
  for(let i=-.11*d;i<=.11*d;i++)for(let j=-.065*d;j<=.065*d;j++){
    const centro=m.lum(x+i,y+j,d*.043,d*.028)
    const borde=(m.lum(x+i,y+j-d*.105,d*.045)+m.lum(x+i,y+j+d*.10,d*.045))/2
    const valor=(borde-centro)/(borde+30)-.12*Math.hypot(i,j)/(.11*d)
    if(valor>mejor){mejor=valor;cx=x+i;cy=y+j}
  }
  const punto=v.point(cx,cy),dist=d/v.px
  if(mejor>.045&&punto.every(Number.isFinite)){
    const anterior=o.center
    const u=(v.cols/2+(anterior[0]-v.cx)*v.px)*.2+cx*.8
    const t=((v.top-anterior[1])*v.px)*.2+cy*.8
    const c=v.point(u,t)
    if(c.every(Number.isFinite)){
      const intensidad=m.lum(cx,cy,d*.048,d*.02)
      const piel=(m.lum(cx,cy-d*.12,d*.047)+m.lum(cx,cy+d*.12,d*.047))/2
      const extremos=[-1,1].map(s=>{
        let k=1
        while(k<.13*d&&m.lum(cx,cy+s*k,.047*d,.012*d)<intensidad+.63*(piel-intensidad))k++
        return k
      })
      const h=limitar((extremos[0]+extremos[1]+.028*d)/v.px,.135*dist,.22*dist)
      for(const borde of ['upper','lower'])if(o[borde])
        o[borde]=o[borde].map(y=>c[1]+(y-anterior[1])*h/o.height)
      o.center=c;o.height=h
      o.width=limitar(o.width,.42*dist,.52*dist)
    }
  }
}

function medirLabios(v,m,{mouth:b,eye:e}){
  const d=e.d
  const blanco=(x,y)=>{
    const j=3*(Math.round(x)+v.cols*Math.round(y))
    const r=v.rgb[j],g=v.rgb[j+1],a=v.rgb[j+2]
    return Math.min(r,g,a)>140&&Math.max(r,g,a)-Math.min(r,g,a)<56
  }
  let filas=[],banda=[]
  for(let y=Math.round(b.y-.10*d);y<=b.y+.22*d;y++){
    if([-2,-1,0,1,2].every(k=>blanco(b.x+k*.078*d,y))){
      filas.push(y)
      if(filas.length>banda.length)banda=filas
    }else filas=[]
  }
  const abierta=banda.length>.045*d&&banda.length<.23*d
  const y=abierta?(banda[0]+banda.at(-1))/2:b.y
  const extremos=[-1,1].map(s=>{
    let fin=.25*d
    for(let i=Math.ceil(fin);i<=d*.58&&i-fin<=.085*d;i++){
      const x=b.x+s*i,t=y-b.bend*i*i/d
      const ce=m.lum(x,t,.014*d),arriba=m.lum(x,t-.083*d,.02*d),abajo=m.lum(x,t+.083*d,.02*d)
      const valle=(m.dep(x,t-.073*d,.014*d)+m.dep(x,t+.073*d,.014*d))*.5-m.dep(x,t,.014*d)
      if(abierta&&blanco(x,t)||Math.min(arriba,abajo)-ce>6||valle>.011*d)fin=i
    }
    return fin
  })
  const w=limitar(extremos[0]+extremos[1]+.05*d,(abierta?.89:.68)*d,(abierta?1.18:.98)*d)
  const altura=abierta?(banda.length+.044*d)/v.px:undefined
  return {mouth:v.point(b.x,y),mouthWidth:w/v.px,curve:b.bend*w*w/(4*d*v.px),
    mode:abierta?'open':'closed',teeth:!abierta,exposedTeeth:abierta,...(abierta?{mouthHeight:altura}:{})}
}

export function humano(g,input){
  if(!input||!g?.pos?.length||!g.tri?.length||(!g.color&&!g.map))return null
  const doc=g.doc,nodo=doc?.nodes?.find(n=>n.mesh===0)
  const nombres=doc?.skins?.[nodo?.skin]?.joints.map(i=>doc.nodes[i]?.name)
    .filter(n=>/(?:^|[:_.\-]|mixamorig)(?:head|cabeza)$/i.test(n))
  if(nombres?.length!==1)return null
  let izq=Infinity,der=-Infinity,base=Infinity,top=-Infinity,z=-Infinity
  for(let i=0;i<g.pos.length;i+=3){
    izq=Math.min(izq,g.pos[i]);der=Math.max(der,g.pos[i])
    base=Math.min(base,g.pos[i+1]);top=Math.max(top,g.pos[i+1])
    z=Math.max(z,g.pos[i+2])
  }
  const span=top-base
  if(!(span>0&&der-izq>.33*span&&der-izq<1.6*span))return null
  const v=project(g,{cx:(izq+der)/2,top,span,cols:448,rows:448})
  const {options,m}=locate(v,{min:66,max:170,start:120,end:314,floor:z*v.px-125})
  const a=acuerdoHumano(options,m)
  if(!a)return null
  const {eye:e,nose:n,mouth:b}=a
  const labios=medirLabios(v,m,a),eye=v.point(e.x+e.d/2,e.y)
  if(![...labios.mouth,...eye].every(Number.isFinite))return null
  const dist=e.d/v.px,scale=labios.mouthWidth/.048
  if(scale<.001||scale>100||Math.abs(eye[2]-labios.mouth[2])>.63*dist)return null
  const perfil={...labios,auto:true,head:nombres[0],body:doc.animations?.some(c=>c.name==='idle')?'idle':'',
    eye,scale,eyeWidth:.49*dist,eyeHeight:.176*dist,eyeDepth:.032*dist,lids:true,eyes:'preserve'}
  const {profile:p,segmentation,surface}=segmentar(g,perfil)
  if(p.mode==='mask'||p.regions.eyes.some(o=>o.covered||!o.center.every(Number.isFinite))||
    !p.mouth.every(Number.isFinite)||Math.abs(p.mouth[1]-perfil.mouth[1])>.15*dist)return null
  for(const o of p.regions.eyes)abertura(o,v,m,e)
  const confidence=corto(a.score),metrics={nose:corto(n.value),rise:corto(n.rise),bridge:corto(a.puente),
    sockets:corto(a.fondo),eyes:corto(e.score),lips:corto(b.score),confirmations:a.apoyos}
  const eyes=p.regions.eyes.map(o=>({center:o.center,width:o.width,height:o.height,confidence,
    evidence:{semantic:'orbit',bridge:metrics.bridge,contrast:metrics.eyes}}))
  const mouths=[{center:p.mouth,width:p.mouthWidth,height:p.mouthHeight??.2*p.mouthWidth,kind:'lips',
    curve:p.curve,confidence,evidence:{semantic:'lips',contrast:metrics.lips,enamel:!!p.exposedTeeth}}]
  const anatomy={method:'bilateral',eyes,mouths,confidence,issues:[],metrics}
  const detected={surface,result:{method:'auto',strategy:'head-relief',ok:true,profile:p,
    confidence,metrics,issues:[],review:false,segmentation,texture:!!g.map,vertexColors:!!g.color}}
  return {anatomy,detected}
}
