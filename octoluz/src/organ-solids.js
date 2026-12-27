// SPDX-License-Identifier: MIT
// Hipótesis conservadoras para piezas lisas sin iris o hendidura visible.
// Se miden islas conectadas por índices y su ajuste al elipsoide de caja.
// Si las costuras de UV fragmentan la isla se omite la hipótesis.

function elipsoides({pos,tri},lado){
  const n=pos.length/3,grupo=new Int32Array(n).fill(-1)
  function raiz(i){
    while(grupo[i]>=0){
      if(grupo[grupo[i]]>=0)grupo[i]=grupo[grupo[i]]
      i=grupo[i]
    }
    return i
  }
  for(let i=0;i<tri.length;i+=3)for(let k=1;k<3;k++){
    let a=raiz(tri[i]),b=raiz(tri[i+k])
    if(a===b)continue
    if(grupo[b]<grupo[a])[a,b]=[b,a]
    grupo[a]+=grupo[b];grupo[b]=a
  }
  const piezas=new Map()
  for(let i=0;i<n;i++){
    const id=raiz(i)
    if(grupo[id]>-15)continue
    if(!piezas.has(id))piezas.set(id,{min:[Infinity,Infinity,Infinity],
      max:[-Infinity,-Infinity,-Infinity],error:0,octantes:0,n:-grupo[id]})
    const pieza=piezas.get(id)
    for(let k=0;k<3;k++){
      const v=pos[3*i+k]
      pieza.min[k]=Math.min(pieza.min[k],v)
      pieza.max[k]=Math.max(pieza.max[k],v)
    }
  }
  for(const [id,p] of piezas){
    const d=p.max.map((x,j)=>x-p.min[j])
    const [a,b,fondo]=d
    if(Math.min(...d)<.026*lado||Math.max(a,b)>1.01*lado){piezas.delete(id);continue}
    const [x,y,z]=d.map((w,j)=>p.min[j]+w*.5)
    Object.assign(p,{a,b,fondo,x,y,z})
  }
  for(let i=0;i<n;i++){
    const p=piezas.get(raiz(i))
    if(!p)continue
    const x=(pos[i*3]-p.x)*2/p.a,y=(pos[i*3+1]-p.y)*2/p.b,z=(pos[i*3+2]-p.z)*2/p.fondo
    p.error+=(Math.hypot(x,y,z)-1)**2
    p.octantes|=1<<((x>0?1:0)+(y>0?2:0)+(z>0?4:0))
  }
  const cuerpos=[]
  for(const p of piezas.values()){
    p.error=Math.sqrt(p.error/p.n)
    if(p.octantes===255&&p.error<.096)cuerpos.push(p)
  }
  return cuerpos
}

// Medir el centro visible en vez de proyectar el centro interno del globo.
// La superficie real debe alcanzar la profundidad esperada en una fracción
// suficiente del disco. Así se descartan piezas ocultas y botones traseros.
function huella(v,p){
  const a=p.a*v.px,b=p.b*v.px,x=(p.x-v.cx)*v.px+v.cols/2,y=(v.top-p.y)*v.px
  let total=0,n=0,X=0,Y=0
  const rgb=[0,0,0]
  for(let j=-12;j<=12;j++)for(let i=-12;i<=12;i++){
    const r=(i*i+j*j)/156.25
    if(r>1)continue
    total++
    const u=Math.round(x+a*i/25),w=Math.round(y+b*j/25),k=w*v.cols+u
    const frontal=p.z+.5*p.fondo*Math.sqrt(1-r)
    if(!Number.isFinite(v.z[k])||Math.abs(v.z[k]-frontal)>.097*p.fondo)continue
    n++;X+=u;Y+=w
    for(let d=0;d<3;d++)rgb[d]+=v.rgb[3*k+d]
  }
  if(n<total*.32)return
  const center=v.point(X/n,Y/n)
  if(!center.every(Number.isFinite)||center[2]<=p.z)return
  return {x:X/n,y:Y/n,a,b,center,visibility:n/total,rgb:rgb.map(t=>t/n)}
}

function esfera(v,cuerpo,p){
  const r=Math.max(p.a,p.b,p.fondo),escala=Math.max(cuerpo.a,cuerpo.b)
  if(r<.046*escala||r>.29*escala||r>1.3*Math.min(p.a,p.b,p.fondo)||p.error>.056)return
  const dx=2*(p.x-cuerpo.x)/cuerpo.a,dy=2*(p.y-cuerpo.y)/cuerpo.b,dz=2*(p.z-cuerpo.z)/cuerpo.fondo
  const radio=Math.hypot(dx,dy,dz)
  // En las coordenadas normalizadas del soporte, la esfera inscrita en
  // el globo tiene que atravesar la superficie. La tolerancia disminuye
  // para piezas pequeñas, donde una separación sería más significativa.
  const inscrito=Math.min(p.a/cuerpo.a,p.b/cuerpo.b,p.fondo/cuerpo.fondo)
  if(Math.abs(radio-1)>.91*inscrito||Math.abs(dx)<.51||dy<-.17||dz<.11)return
  const frente=huella(v,p)
  if(!frente||Math.max(...frente.rgb)>107)return
  const {x,y,a,b,center,visibility}=frente
  const yaw=Math.atan2(center[0]-p.x,center[2]-p.z)*180/Math.PI
  return {x,y,a,b,tam:Math.sqrt(a*b),center,valor:.61+.11*visibility,
    evidence:{semantic:'sphere',lateral:true,yaw,visibility,fit:1-p.error,attachment:radio,
      globeCenter:[p.x,p.y,p.z]}}
}

function pico(v,cuerpo,p){
  const ancho=Math.max(p.a,p.b),escala=Math.max(cuerpo.a,cuerpo.b)
  const extension=(p.max[2]-cuerpo.max[2])/escala
  if(ancho<.22*escala||ancho>.94*escala||p.fondo<ancho*1.35||extension<.38||
     p.min[2]>cuerpo.max[2]||p.z<=cuerpo.z||Math.abs(p.x-cuerpo.x)>.26*cuerpo.a||
     p.y>cuerpo.y+.075*cuerpo.b||p.y<cuerpo.y-.41*cuerpo.b)return
  const frente=huella(v,p)
  if(!frente||frente.visibility<.72)return
  const {x,y,a,b,center,visibility,rgb}=frente
  const croma=Math.max(...rgb)-Math.min(...rgb)
  if(croma<40)return
  const brillo=rgb.reduce((s,n)=>s+n,0)/3
  const fondo=[-1,1].map(s=>v.lum(x+s*.56*a,y,.025*a))
  if(fondo.some(l=>l<=0||Math.abs(l-brillo)<39))return
  return {x,y,a,b,center,valor:.57,kind:'beak',curve:0,gap:0,
    evidence:{semantic:'beak',axis:'longitudinal',estimated:true,extension,visibility,fit:1-p.error}}
}

export function reconocerSolidos(g,v){
  const ojos=[],bocas=[]
  if(!g.color&&!g.map)return {ojos,bocas}
  const {lado}=v
  const piezas=elipsoides(g,lado)
  // El soporte debe envolver la mayor parte del frente y tener profundidad
  // comparable. Ni una colección de esferas aisladas ni una placa bastan.
  const cuerpo=piezas.filter(p=>Math.min(p.a,p.b,p.fondo)>.48*lado&&p.fondo<1.46*lado)
    .sort((a,b)=>b.a*b.b-a.a*a.b)[0]
  if(cuerpo)for(const p of piezas){
    if(p===cuerpo)continue
    const ojo=esfera(v,cuerpo,p),boca=pico(v,cuerpo,p)
    if(ojo)ojos.push(ojo)
    if(boca)bocas.push(boca)
  }
  return {ojos,bocas}
}
