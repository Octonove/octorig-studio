// SPDX-License-Identifier: MIT
// Proyección canónica independiente del tamaño de la malla. La red recibe
// color, distancia al plano de simetría y alturas respecto a ojos y boca.
import {readFileSync} from 'node:fs'
import {project,png} from './face-view.js'
import {contorno,confirmar} from './face-contour.js'
import {medirBanda} from './face-mesh.js'
import {convoluciones} from './convolucion.js'
const modelo=JSON.parse(readFileSync(new URL('./semantic-weights.json',import.meta.url)))
if(modelo.schema!=='octoluz.semantic/1'||modelo.labels.length!==11)throw Error('Modelo semántico incompatible')
for(const layer of modelo.layers){
  layer.w=new Float32Array(layer.w)
  layer.b=new Float32Array(layer.b)
}
export const paleta=['111827','bd8b71','e5f7fe','2c9bdc','533577','ec6ec4','f55561','f9e589','662436','6c4938','29c5a3']
const tintas=paleta.map(h=>Buffer.from(h,'hex'))
const W=448,X=224,Y=136,D=160
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))
const ordenar=(a,b)=>a-b
function cuantil(a,t){return a[Math.floor(t*(a.length-1))]}
const media=v=>v.reduce((a,b)=>a+b,0)/v.length
export function clasificar(v,my){
  const buf=new Float32Array(112*112*6),mapa=new Uint8Array(W*W)
  for(let y=0;y<112;y++)for(let x=0;x<112;x++){
    const i=6*(y*112+x),j=3*(y*4*W+x*4)
    for(let k=0;k<3;k++){
      const n=j+k
      buf[i+k]=(v.rgb[n]+v.rgb[n+3]+v.rgb[n+3*W]+v.rgb[n+3*W+3])/510-1
    }
    buf[i+3]=Math.abs(x-56)/40
    buf[i+4]=(y-34)/40
    buf[i+5]=(4*y-my)/D
  }
  const scores=convoluciones(buf,modelo,6)
  const pred=new Uint8Array(112*112)
  for(let i=0;i<pred.length;i++)for(let k=1;k<11;k++)if(scores[11*i+k]>scores[11*i+pred[i]])pred[i]=k
  // Reconstrucción guiada por color para conservar los bordes de los dientes,
  // pestañas y comisuras sin interpolar los números de clase.
  for(let y=0;y<W;y++)for(let x=0;x<W;x++){
    const i=y*W+x
    if(!Number.isFinite(v.z[i]))continue
    let best=Infinity
    for(let b=y>>2;b<=Math.min(111,(y>>2)+1);b++)for(let a=x>>2;a<=Math.min(111,(x>>2)+1);a++){
      const j=112*b+a
      let q=(4*a-x)**2+(4*b-y)**2
      for(let k=0;k<3;k++)q+=12*(v.rgb[3*i+k]/127.5-1-buf[j*6+k])**2
      if(q<best){best=q;mapa[i]=pred[j]}
    }
  }
  return mapa
}

function ojo(v,p,mapa,side){
  const xs=[],ys=[],piel=[[],[],[]],filas=[]
  let cubierta=0,negro=0,iris=0,blanco=0
  for(let y=-66;y<=66;y++)for(let x=22;x<=146;x++){
    const u=X+side*x,j=W*(Y+y)+u,k=j*3
    if(!Number.isFinite(v.z[j]))continue
    const a=mapa[j],r=v.rgb[k],g=v.rgb[k+1],b=v.rgb[k+2]
    const lo=Math.min(r,g,b),hi=Math.max(r,g,b)
    if(a===1&&y>16&&y<55&&x>51&&x<122){
      for(let t=0;t<3;t++)piel[t].push(v.rgb[k+t])
    }
    if(((x-80)/67)**2+(y/58)**2>1)continue
    if(Math.abs(x-80)<28&&Math.abs(y)<22){
      if(a===10)cubierta++
      if((r+g+b)<252)negro++
    }
    const claro=lo>141&&hi-lo<48
    if(claro)blanco++
    if(a===3)iris++
    if(a===2||a===3||claro&&(a===1||a===5)){
      xs.push(u);ys.push(Y+y)
      ;(filas[u]??=[]).push(Y+y)
    }
  }
  const w=p.eyeWidth*v.px,h=p.eyeHeight*v.px
  const zona=p.eyeClosed!==true&&xs.length>465
  const centro=X+side*D/2
  let cx=centro,cy=Y,ancho=w,alto=h
  if(zona){
    xs.sort(ordenar);ys.sort(ordenar)
    const l=cuantil(xs,.014),r=cuantil(xs,.986),a=cuantil(ys,.018),b=cuantil(ys,.982)
    if(r-l>28&&b-a>14){
      cx=clamp((l+r)*.5,centro-19,centro+19)
      cy=clamp((a+b)*.5,Y-19,Y+19)
      ancho=clamp(Math.max(w*.83,1.115*(r-l)),41,122)
      alto=clamp(Math.max(h*.81,1.16*(b-a)),22,Math.min(103,ancho*1.3))
    }
  }
  const center=v.point(cx,cy)
  if(!Number.isFinite(center[2]))center[2]=p.eye[2]
  const region={side,center,width:ancho/v.px,height:alto/v.px,covered:false}
  if(piel[0].length>70)region.skin=piel.map(a=>(cuantil(a.sort(ordenar),.54)/255)**2.2)
  if(zona){
    const borde=(f,s)=>{
      const x=Math.round(cx+ancho*(f/16-.5)),puntos=[]
      for(let t=x-3;t<=x+3;t++)if(filas[t]?.length>4)puntos.push(cuantil(filas[t],s))
      const arco=Math.sqrt(Math.max(0,1-Math.abs(f/8-1)**3))
      const estimado=cy+(s-.5)*alto*arco*1.10
      // Regularizar los bordes escalonados sin imponer simetría entre ojos.
      const valor=estimado+(puntos.length>=3?.28*clamp(media(puntos)-estimado,-.19*alto,.19*alto):0)
      return v.top-valor/v.px
    }
    region.upper=Array.from({length:17},(_,j)=>borde(j,0))
    region.lower=Array.from({length:17},(_,j)=>borde(j,1))
  }
  return {region,iris,blanco,cubierta,negro,area:xs.length}
}

// Extraer una curva de contacto con apoyo local en ambos labios. El coste
// penaliza abandonar el centro previsto o saltar a otra capa de geometría.
// El esmalte exige una superficie clara, casi neutra y bajo la nariz.
// Las predicciones de sonrisa en los pliegues del cuello se descartan.
function consistencia(v,p,mapa,my){
  const w=p.mouthWidth*v.px
  for(let i=0;i<mapa.length;i++){
    const x=Math.abs(i%W-X),y=(i/W)|0,a=mapa[i]
    if(a>=6&&a<=8&&(x>.68*w||Math.abs(y-my)>.27*w+3))mapa[i]=y>my+.37*D?0:1
    else if(a===7){
      const k=i*3,lo=Math.min(v.rgb[k],v.rgb[k+1],v.rgb[k+2]),hi=Math.max(v.rgb[k],v.rgb[k+1],v.rgb[k+2])
      if(lo<127||hi-lo>69)mapa[i]=1
    }else if(a===9&&y>my+.54*D)mapa[i]=0
  }
}
function labial(v,p,mapa,my){
  const w=p.mouthWidth*v.px,radio=clamp(w/2,20,110),px=v.px
  const luces=(x,y)=>{
    const i=3*(Math.round(y)*W+Math.round(x))
    return (v.rgb[i]+2*v.rgb[i+1]+v.rgb[i+2])/4
  }
  let fijos=0,dientes=0,cavidad=0,labios=0,vello=0,tela=0
  const alturas=[]
  for(let y=Math.max(0,Math.round(my-.3*w));y<Math.min(W,my+.26*w);y++){
    let esmalte=0
    for(let x=Math.round(X-radio);x<=X+radio;x++){
      const i=y*W+x,z=mapa[i]
      if(z===9){vello++;continue}
      if(z===10)tela++
      if(Math.abs(x-X)<radio*.56){
        fijos++
        if(z===6)labios++
        if(z===7&&luces(x,y)>157){dientes++;esmalte++}
        if(z===8)cavidad++
      }
    }
    if(esmalte>radio*.56)alturas.push(y)
  }
  const mode=p.mode??'closed'
  const expuestos=alturas.length>=Math.max(4,.05*w)&&alturas.at(-1)-alturas[0]<alturas.length*1.35&&alturas.length<.35*w&&Math.abs(media(alturas)-my)<.2*w
  if(!['mask','open'].includes(mode)&&expuestos){
    p.mode='open';p.exposedTeeth=true;p.teeth=false
    p.mouthHeight=(alturas.length+.055*w)/px
    const centro=media(alturas),q=v.point(X,centro)
    if(q.every(Number.isFinite)){p.mouth=q;my=centro}
  }
  const anchoTapa=tela/(w*w)
  if(mode==='closed'&&!expuestos&&vello>w*w*.085&&labios+cavidad>8){
    p.mode='beard';p.teeth=false
  }
  if(mode==='closed'&&!expuestos&&anchoTapa>.35&&labios+cavidad<.009*fijos){
    p.mode='mask';p.teeth=false;p.mouthHeight=p.mouthWidth*.41
  }
  const line=[],support=[]
  for(let j=0;j<=24;j++){
    const u=j/12-1,x=X+radio*u
    const base=my-(p.curve??0)*px*u*u
    let best=0,borde=base
    const margen=clamp(.068*w,3,14)
    for(let y=Math.round(base-margen);y<base+margen;y++){
      if(y<8||y>W-9)continue
      const z=mapa[y*W+Math.round(x)]
      if(z!==6&&z!==8)continue
      const score=(luces(x,y-5)+luces(x,y+5))*.5-luces(x,y)-Math.abs(y-base)*1.8
      if(score>best){best=score;borde=y}
    }
    support.push(best>7)
    line.push(base+(best>7?clamp(borde-base,-margen,margen)*.88:0))
  }
  const fiable=support.filter(Boolean).length>=12&&['closed','beard'].includes(p.mode)
  const contact=fiable?line.map((y,j)=>v.top-(.5*y+.25*(line[j-1]??y)+.25*(line[j+1]??y))/px):undefined
  const gap=clamp((p.eye[1]-p.mouth[1])/p.mouthWidth,.45,1.4)
  const excursion=clamp(.61+.23*gap-(p.mode==='beard'?.06:0),.63,.93)
  return {contact,excursion,dientes,cavidad,labios,vello,tela,support:support.filter(Boolean).length}
}

export function segmentar(geo,perfil,{imagen=false,ajustar=true}={}){
  const p={...perfil}
  const dist=2*(p.eye[0]-p.mouth[0])
  const v=project(geo,{cx:p.mouth[0],top:p.eye[1]+Y*dist/D,span:W*dist/D,cols:W,rows:W})
  const my=(v.top-p.mouth[1])*v.px
  const surco=ajustar?contorno(v,p):null
  const mapa=clasificar(v,my)
  consistencia(v,p,mapa,my)
  const lados=[-1,1].map(s=>ojo(v,p,mapa,s))
  for(const [i,t] of lados.entries()){
    const otro=lados[1-i]
    t.region.covered=!p.eyeClosed&&otro.blanco>410&&t.blanco<64&&(t.cubierta>1100||t.negro>2100)
    if(t.region.covered){
      const x=X+t.region.side*D/2
      for(let y=Y-46;y<=Y+46;y++)for(let u=x-54;u<=x+54;u++){
        const j=y*W+u
        if(mapa[j]===3||mapa[j]===5||mapa[j]===4)mapa[j]=10
      }
    }
  }
  const mouth=labial(v,p,mapa,my)
  if(ajustar){
    p.regions={eyes:lados.map(t=>t.region),mouth}
    medirBanda(p,v,mapa)
    confirmar(v,p,mapa,surco)
  }
  const pixeles=Array(paleta.length).fill(0)
  const rgb=imagen?Buffer.alloc(W*W*3):null
  for(let j=0;j<mapa.length;j++){
    const k=mapa[j]
    pixeles[k]++
    if(rgb)rgb.set(tintas[k],3*j)
  }
  const segmentation={schema:modelo.schema,width:W,height:W,cx:v.cx,top:v.top,px:v.px,
    classes:modelo.labels.map((label,i)=>({label,color:'#'+paleta[i],pixels:pixeles[i]})),
    eyes:lados.map(({region,...s})=>({...s,side:region.side,covered:region.covered})),mouth:{...mouth,contact:!!mouth.contact}}
  return {profile:ajustar?p:perfil,segmentation,surface:{vista:v,mapa},mask:imagen?png(W,W,rgb):undefined}
}
