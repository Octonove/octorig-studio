// SPDX-License-Identifier: MIT
// El Ciervo de Brasa. Escenografía original en metros. Y arriba, cámara al sur (+Z).
// Sólo Node. Todas las piezas se agrupan por acabado en una malla estática glTF 2.
import {deflateSync} from 'node:zlib'

const {sin,cos,hypot,PI:pi}=Math, tau=2*pi
const sumar=(a,b)=>a.map((v,k)=>v+b[k]),restar=(a,b)=>a.map((v,k)=>v-b[k])
const por=(a,f)=>a.map(v=>v*f), punto=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0)
const cruz=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const unidad=v=>por(v,1/hypot(...v))
const X=[1,0,0], Y=[0,1,0], Z=[0,0,1]
const rango=(x,a,b)=>Math.max(a,Math.min(x,b))
function dado(semilla){
 return (min=0,max=1)=>{
  semilla=(Math.imul(1664525,semilla)+1013904223)>>>0
  return min+(max-min)*semilla/4294967296
 }
}
function lineal(hex){
 if(typeof hex!=='string')return hex
 return hex.match(/[0-9a-f]{2}/gi).map(c=>{
  const u=parseInt(c,16)/255
  return u<.04045?u/12.92:((u+.055)/1.055)**2.4
 })
}
// PNG RGB sin dependencias; todos los mapas se almacenan dentro del GLB.
function png(n,datos){
 const uint=v=>{const b=Buffer.alloc(4);b.writeUInt32BE(v>>>0);return b}
 const tabla=Uint32Array.from({length:256},(_,c)=>{
  for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)
  return c
 })
 function bloque(tipo,b){
  const cuerpo=Buffer.concat([Buffer.from(tipo),b])
  let c=-1
  for(const x of cuerpo)c=(c>>>8)^tabla[(c^x)&255]
  return Buffer.concat([uint(b.length),cuerpo,uint(c^-1)])
 }
 const filas=Buffer.alloc(n*(1+n*3))
 for(let y=0;y<n;y++){
  const k=y*n*3,j=y*(1+n*3)
  filas[j]=1
  for(let x=0;x<n*3;x++)filas[j+1+x]=datos[k+x]-(x>=3?datos[k+x-3]:0)
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  bloque('IHDR',Buffer.concat([uint(n),uint(n),Buffer.from([8,2,0,0,0])])),
  bloque('IDAT',deflateSync(filas)),bloque('IEND',Buffer.alloc(0))])
}
// Ruido de valor periódico a varias escalas, deformado para simular los nudos de la madera.
function mapas(madera){
 const n=512,azar=dado(madera?1057:73)
 const tabla=Float32Array.from({length:n*n},()=>azar(-1,1))
 const interp=x=>x*x*(3-2*x)
 function ruido(x,y,w,h=w){
  x*=w;y*=h
  const i=Math.floor(x),j=Math.floor(y),f=interp(x-i),g=interp(y-j)
  const a=i&(w-1),b=(i+1)&(w-1),c=(j&(h-1))*n,d=((j+1)&(h-1))*n
  return (tabla[c+a]*(1-f)+tabla[c+b]*f)*(1-g)+(tabla[d+a]*(1-f)+tabla[d+b]*f)*g
 }
 const datos=Buffer.alloc(n*n*3),normal=Buffer.alloc(datos.length),alturas=new Float32Array(n*n)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=i/n,y=j/n,k=j*n+i
  let t
  if(madera){
   const v=y+.026*ruido(x,y,4,8)+.004*ruido(x,y,16,32)+.011*sin(tau*x)
   const anillo=sin(tau*24*v+3*ruido(x,v,2,16))
   const veta=ruido(x,v,8,128),rotura=ruido(x,v,32,256)
   t=205+21*ruido(x,v,4,16)+21*veta+13*rotura+9*anillo-34*Math.max(0,anillo)**8-47*Math.max(0,veta)**5
  }else{
   const grieta=ruido(x+.02*ruido(x,y,16),y,8)
   t=199+27*ruido(x,y,4)+19*grieta+17*ruido(x,y,16)+13*ruido(x,y,32)+12*ruido(x,y,64)+11*ruido(x,y,128)-31*Math.max(0,1-Math.abs(grieta)*20)
  }
  alturas[k]=t
  t+=azar(-8,8)
  datos[3*k]=rango(t+5,0,255);datos[3*k+1]=rango(t,0,255);datos[3*k+2]=rango(t-5,0,255)
 }
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=j*n+i,h=(x,y)=>alturas[(x&511)+(y&511)*n]
  const v=unidad([h(i-1,j)-h(i+1,j),h(i,j-1)-h(i,j+1),madera?143:91])
  for(let a=0;a<3;a++)normal[k*3+a]=Math.round(127.5+127.5*v[a])
 }
 return [png(n,datos),png(n,normal)]
}
export function taller(etiqueta='El Ciervo de Brasa',nodo='Posada'){
 const lotes=[],azar=dado(3023),mapasPBR=[...mapas(true),...mapas(false)]
 function acabado(nombre,aspereza,metal=0,mapa=-1,emision=null,potencia=0){
  const m={name:nombre,pbrMetallicRoughness:{metallicFactor:metal,roughnessFactor:aspereza}}
  if(mapa>=0){
   m.pbrMetallicRoughness.baseColorTexture={index:mapa}
   m.normalTexture={index:mapa+1,scale:mapa===0?.85:1.16}
  }
  if(emision==='cielo'){
   m.extensions={KHR_materials_unlit:{}}
   delete m.pbrMetallicRoughness
  }else if(emision){
   m.emissiveFactor=lineal(emision)
   m.extensions={KHR_materials_emissive_strength:{emissiveStrength:potencia}}
  }
  const lote={m,p:[],n:[],c:[],t:[],uv:mapa<0?null:[],tangentes:[],mapa}
  lotes.push(lote)
  return lote
 }
 let origen=[0,0,0],ejes=[X,Y,Z]
 function transformar(p){
  const [x,y,z]=p
  return ejes[0].map((v,i)=>x*v+y*ejes[1][i]+z*ejes[2][i])
 }
 function marco(p,base,fn){
  const o=origen,e=ejes
  origen=sumar(origen,transformar(p));ejes=base.map(transformar)
  fn()
  origen=o;ejes=e
 }
 const girar=(x,y,z,a,fn)=>marco([x,y,z],[[cos(a),0,-sin(a)],Y,[sin(a),0,cos(a)]],fn)
 // El eje U sigue la dirección más larga de la pieza salvo en el torneado.
 function cara(m,c,vs,normales=null,uvs=null){
  const inicio=m.p.length/3, a=restar(vs[1],vs[0]),b=restar(vs[2],vs[0])
  const n=unidad(cruz(a,b)),color=Array.isArray(c)&&Array.isArray(c[0])?c:null
  const tinte=color?null:lineal(c)
  if(!uvs&&m.uv){
   const otro=restar(vs.at(-1),vs[0]),u=unidad(hypot(...a)>hypot(...otro)?a:otro)
   const v=cruz(n,u),j=azar(),k=azar(),l=m.mapa===0?1.95:.73,h=m.mapa===0?.52:.73
   uvs=vs.map(p=>[j+punto(u,p)/l,k+punto(v,p)/h])
  }
  // Cada cara tiene sus propias UV. Ortogonalizar en cada vértice conserva el torneado suave.
  let tangente,signo
  if(m.uv){
   const [u,v]=restar(uvs[1],uvs[0]),[w,t]=restar(uvs[2],uvs[0])
   signo=Math.sign(u*t-w*v)
   if(!signo)throw Error('Proyección UV singular en '+m.m.name)
   tangente=por(restar(por(a,t),por(b,v)),signo)
  }
  for(let i=0;i<vs.length;i++){
   m.p.push(...sumar(origen,transformar(vs[i])))
   const normal=normales?normales[i]:n
   m.n.push(...transformar(normal))
   m.c.push(...(color?color[i]:tinte))
   if(m.uv){
    m.uv.push(...uvs[i])
    const t=unidad(restar(tangente,por(normal,punto(normal,tangente))))
    m.tangentes.push(...transformar(t),signo)
   }
   if(i>=2)m.t.push(inicio,inicio+i-1,inicio+i)
  }
 }
 function caja(m,c,x,y,z,w,h,d,bisel=0){
  const r=[w/2,h/2,d/2],b=Math.min(bisel,.85*Math.min(...r)),o=[x,y,z]
  const p=(s,k)=>s.map((v,j)=>o[j]+v*(r[j]-(j===k?0:b)))
  for(let k=0;k<3;k++)for(const f of [-1,1]){
   const v=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
    const s=[];s[k]=f;s[(k+1)%3]=i;s[(k+2)%3]=f*j
    return p(s,k)
   })
   cara(m,c,v)
  }
  if(!b)return
  for(const i of [-1,1])for(const j of [-1,1]){
   for(let k=0;k<3;k++){
    const u=(k+1)%3,v=(k+2)%3,s=[]
    s[k]=-i*j;s[u]=i;s[v]=j
    const a=[p(s,u),p(s,v)]
    s[k]=i*j
    cara(m,c,[...a,p(s,v),p(s,u)])
   }
   for(const k of [-1,1]){
    const s=[i,j,k],v=[p(s,0),p(s,1),p(s,2)]
    cara(m,c,i*j*k>0?v:v.reverse())
   }
  }
 }
 function enfilar(a,b,fn){
  const d=restar(b,a),v=unidad(d),u=unidad(cruz(v,Math.abs(v[2])>.94?X:Z))
  marco(por(sumar(a,b),.5),[u,v,cruz(u,v)],()=>fn(hypot(...d)))
 }
 const viga=(m,c,a,b,w,d=w,r=0)=>enfilar(a,b,l=>caja(m,c,0,0,0,w,l,d,r))
 // Perfil en pares [altura, radio]. Los radios pequeños de las tapas evitan polos degenerados.
 function torno(m,c,x,y,z,perfil,n=12,tapas=true,suave=true){
  const t=(i,j)=>[x+perfil[j][1]*cos(i*tau/n),y+perfil[j][0],z+perfil[j][1]*sin(i*tau/n)]
  for(let j=1;j<perfil.length;j++){
   const dr=perfil[j][1]-perfil[j-1][1],dy=perfil[j][0]-perfil[j-1][0]
   const normal=i=>unidad([dy*cos(i*tau/n),-dr,dy*sin(i*tau/n)])
   for(let i=0;i<n;i++)cara(m,c,[t(i,j-1),t(i,j),t(i+1,j),t(i+1,j-1)],
    suave?[normal(i),normal(i),normal(i+1),normal(i+1)]:null,
    [[perfil[j-1][0],i/n],[perfil[j][0],i/n],[perfil[j][0],(i+1)/n],[perfil[j-1][0],(i+1)/n]])
  }
  if(tapas){
   cara(m,c,Array.from({length:n},(_,i)=>t(i,0)))
   cara(m,c,Array.from({length:n},(_,i)=>t(n-i,perfil.length-1)))
  }
 }
 const cilindro=(m,c,x,y,z,r,h,n=12)=>torno(m,c,x,y,z,[[-h/2,r],[h/2,r]],n)
 const palo=(m,c,a,b,r,n=8,r2=r)=>enfilar(a,b,l=>torno(m,c,0,0,0,[[-l/2,r],[l/2,r2]],n))
 function aro(m,c,x,y,z,r,t,n=16,s=5){
  const perfil=Array.from({length:s+1},(_,i)=>[t*sin(i*tau/s),r+t*cos(i*tau/s)])
  marco([x,y,z],[X,Z,por(Y,-1)],()=>torno(m,c,0,0,0,perfil,n,false))
 }
 function glb(){
  const chunks=[],accessors=[],bufferViews=[],materials=[],primitives=[]
  let longitud=0
  function vista(buf,target){
   const indice=bufferViews.push({buffer:0,byteOffset:longitud,byteLength:buf.length,target})-1
   const relleno=(4-buf.length%4)%4
   chunks.push(buf,Buffer.alloc(relleno));longitud+=buf.length+relleno
   return indice
  }
  function campo(valores,n,pos=false){
   const a=(n===1?Uint32Array:Float32Array).from(valores)
   const descriptor={bufferView:vista(Buffer.from(a.buffer),n===1?34963:34962),componentType:n===1?5125:5126,
    type:n===1?'SCALAR':'VEC'+n,count:a.length/n}
   if(pos){
    const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
    for(let i=0;i<a.length;i++){min[i%3]=Math.min(min[i%3],a[i]);max[i%3]=Math.max(max[i%3],a[i])}
    Object.assign(descriptor,{min,max})
   }
   return accessors.push(descriptor)-1
  }
  let triangulos=0
  for(const {m,p,n,t,c,uv,tangentes} of lotes)if(t.length){
   const attributes={POSITION:campo(p,3,true),NORMAL:campo(n,3),COLOR_0:campo(c,3)}
   if(uv){attributes.TEXCOORD_0=campo(uv,2);attributes.TANGENT=campo(tangentes,4)}
   primitives.push({material:materials.push(m)-1,attributes,indices:campo(t,1)})
   triangulos+=t.length/3
  }
  if(triangulos>=80000)throw Error('Presupuesto de triángulos excedido ('+triangulos+')')
  const images=mapasPBR.map(buf=>({bufferView:vista(buf),mimeType:'image/png'}))
  const j=Buffer.from(JSON.stringify({asset:{version:'2.0',generator:'OctoLuz · '+etiqueta},
   scene:0,scenes:[{nodes:[0]}],nodes:[{name:nodo,mesh:0}],meshes:[{primitives}],
   materials,accessors,images,textures:images.map((_,source)=>({source})),buffers:[{byteLength:longitud}],
   bufferViews,extensionsUsed:['KHR_materials_emissive_strength','KHR_materials_unlit']}))
  const l=Math.ceil(j.length/4)*4
  return Buffer.concat([Buffer.from(Uint32Array.of(0x46546c67,2,28+l+longitud,l,0x4e4f534a).buffer),
   j,Buffer.alloc(l-j.length,32),Buffer.from(Uint32Array.of(longitud,0x004e4942).buffer),...chunks])
 }
 return {acabado,cara,caja,viga,torno,cilindro,palo,aro,girar,glb}
}

export function taberna(contraplano=false){
 const {acabado,cara,caja,viga,torno,cilindro,palo,aro,girar,glb}=taller()
 const azar=dado(127),elegir=a=>a[Math.floor(azar(0,a.length))]
 const roble=acabado('Roble aceitado',.44,.015,0),piedra=acabado('Caliza',.88,0,2)
 const metal=acabado('Forja bruñida',.33,.68),oro=acabado('Latón viejo',.31,.65)
 const vidrio=acabado('Vidrio soplado',.17,.23),barro=acabado('Cerámica',.42,.015)
 const tela=acabado('Paño',.86),cielo=acabado('Noche',1,0,-1,'cielo')
 const luz=(nombre,c,k)=>acabado(nombre,.5,0,-1,c,k)
 const fuego=luz('Lumbre','#ff9e38',3.6),mecha=luz('Candela','#ffe398',6.5)
 const ascua=luz('Brasa','#fd5916',1.45),miel=luz('Farol','#ffa340',1.63)
 const negro='#251816',hierro='#453e3b',bronce='#c4904a',pan='#efc26e'
 const traviesa='#72442b',toston='#8e5030',barniz='#b66f39'
 const veta=()=>elegir(['#98613c','#995934','#9c5e33','#865330','#ac693e','#8d5430'])
 const sillar=()=>elegir(['#afa191','#91867b','#9e8976','#b6a08b','#8c8173','#b2a898'])
 const lados=[-1,1]
 // El valle se compone de planos espaciados. La parte central queda libre de ramas y astros.
 const franjas=[[-4,'#5794ba'],[1,'#5589b0'],[3.5,'#3f72a7'],[7,'#234987'],[16,'#101d4a']]
 for(let i=1;i<franjas.length;i++){
  const [a,c]=franjas[i-1],[b,d]=franjas[i]
  cara(cielo,[c,c,d,d].map(lineal),[[-24,a,-23],[24,a,-23],[24,b,-23],[-24,b,-23]])
 }
 for(let i=0;i<78;i++){
  const x=azar(-11,11),y=azar(2.4,9),r=azar(.007,.028)
  cara(cielo,'#a9d2ea',[[x-r,y,-22],[x,y-r,-22],[x+r,y,-22],[x,y+r,-22]])
 }
 for(let j=0;j<3;j++){
  const z=-18+3.1*j
  const contorno=Array.from({length:81},(_,i)=>{
   const x=(i-40)*.32
   const y=.83+.41*Math.abs(x)+.34*sin(x*2+j)+azar(-.14,.14)-.38*j
   return [x,y,z]
  })
  for(let i=1;i<contorno.length;i++){
   const a=contorno[i-1],b=contorno[i]
   cara(cielo,['#345c85','#214469','#122f51'][j],[[a[0],-2,z],[b[0],-2,z],b,a])
  }
 }
 for(const s of lados)for(let k=0;k<8;k++){
  const x=s*(1.15+.46*k),z=azar(-11,-7.2),h=azar(1.45,3.8)*Math.min(1,Math.abs(x)/2.45)
  const c=z<-9?'#173856':'#0a1f37'
  caja(cielo,c,x,h*.43,z,.035,h*.99,.03)
  for(let j=0;j<10;j++){
   const y=h*(.12+j*.077),r=h*(.19-j*.017)
   for(const f of lados){
    const borde=[x+f*r*azar(.72,1.15),y,z+.035]
    const t=[[x,y+h*.19,z+.033],borde,[x,y+h*.034,z+.033]]
    cara(cielo,c,f<0?t:t.reverse())
   }
  }
 }
 caja(piedra,'#5d7180',0,-.106,-9,24,.16,10.6)
 for(let i=0;i<86;i++){
  const x=azar(-3.5,3.5),y=azar(.23,4),z=azar(-9,-5.7)
  const r=azar(.001,.008)
  cara(cielo,'#7fa6c3',[[x-r,y,z],[x,y-r,z],[x+r,y,z],[x,y+r,z]])
 }
 // Tablones con juntas desplazadas, bisel, clavos, cambios de tinte y vetas.
 caja(roble,negro,0,-.116,1.8,11,.12,11.7)
 for(let i=-16;i<=16;i++){
  const x=.317*i
  let z=-3.87
  while(z<7){
   const d=azar(1.7,3.7)
   caja(roble,veta(),x,-.04,z+d/2,.314,.08,d-.004,.006)
   if(Math.abs(x)<3&&z<3&&z>-3.75)
    for(const s of lados)cilindro(metal,hierro,x+s*.098,.0005,z+.049,.009,.002,6)
   z+=d
  }
 }
 // Las dovelas se encajan en el paramento del portal.
 const fond=-3.88,r=1.505,depart=2.26
 function voussoir(m,c,a,b,ri,ro,y,z,ep){
  const pt=(t,u,f)=>[u*cos(t),y+u*sin(t),z+ep*f/2]
  const face=f=>[pt(a,ri,f),pt(a,ro,f),pt(b,ro,f),pt(b,ri,f)]
  const avant=face(1),arriere=face(-1)
  cara(m,c,avant);cara(m,c,[...arriere].reverse())
  for(let i=0;i<4;i++){const j=(i+1)%4;cara(m,c,[avant[i],arriere[i],arriere[j],avant[j]])}
 }
 for(let i=0;i<21;i++){
  const a=i*pi/21,b=(i+1)*pi/21
  const p=t=>[r*cos(t),depart+r*sin(t),fond-.086]
  const top=t=>[r*cos(t),4.56,fond-.086]
  cara(piedra,'#887361',[p(b),p(a),top(a),top(b)])
  voussoir(piedra,i===10?'#d8b891':sillar(),a+.003,b-.003,r,1.797+(i===10?.096:azar(-.015,.009)),depart,fond,.43+azar(.01,.08))
  voussoir(roble,barniz,a,b,r-.028,r+.026,depart,fond+.22,.093)
 }
 for(const s of lados){
  const x=s*3.345
  caja(piedra,'#695848',x,2.25,fond-.16,3.70,4.52,.23)
  for(let i=0;i<7;i++)caja(piedra,sillar(),s*1.656,depart*(i+.5)/7,fond,.302,depart/7-.005,.48+azar(-.02,.04),.019)
  caja(piedra,'#c7af91',s*1.67,depart,fond,.388,.092,.61,.017)
  caja(roble,traviesa,x,3.6,fond+.137,3.46,.21,.23,.012)
  caja(roble,traviesa,x,1.35,fond+.13,3.46,.15,.19)
  caja(roble,traviesa,s*2.15,2.24,fond+.07,.185,4.48,.21,.016)
  // Portones abiertos hacia dentro. Remaches, cerrojos y aldabas en las caras interiores.
  girar(1.604*s,0,fond+.22,-s*1.102,()=>{
   for(let i=0;i<10;i++){
    const u=(i+.5)/10
    const h=depart+Math.sqrt(1-(1-u)**2)*1.47
    caja(roble,veta(),s*u*1.5,h*.5+.021,0,.149,h-.03,.123,.007)
   }
   for(const y of [.29,1.55,2.21]){
    const l=y>2?1.32:1.503
    caja(roble,traviesa,s*(1.5-l/2),y,.085,l,.159,.079,.011)
    caja(metal,hierro,s*(1.5-l/2),y,.129,l,.066,.021)
    for(let i=0;i<5;i++){
     const x=s*(1.435-i*l/4.5)
     palo(oro,bronce,[x,y,.139],[x,y,.162],.021,7,.011)
    }
   }
   viga(roble,traviesa,[s*.05,.37,.09],[s*1.44,1.47,.09],.107,.068,.011)
   caja(metal,negro,s*1.22,1.154,.128,.116,.178,.055,.011)
   aro(oro,bronce,s*1.22,1.065,.194,.099,.016)
   palo(oro,bronce,[s*1.22,1.167,.14],[s*1.22,1.167,.21],.029)
  })
  // Muros laterales, zócalo de mampostería, pilares y tornapuntas.
  girar(s*5,0,0,-s*pi/2,()=>{
   caja(piedra,'#b49a7b',0,2.3,-.17,10.8,4.6,.27)
   for(let i=0;i<5;i++)for(let j=-5;j<=6;j++)
    caja(piedra,sillar(),j*.84-.42*(i%2),.128+i*.256,.012,.834,.243,.142,.019)
   for(let j=-2;j<=2;j++){
    caja(roble,traviesa,j*2.07,2.2,.092,.18,4.4,.205)
    viga(roble,traviesa,[j*2.07,2.52,.105],[j*2.07+1.04,3.68,.105],.14,.168)
   }
   for(const y of [1.32,3.7])caja(roble,toston,0,y,.086,10.8,.16,.17,.011)
  })
  for(const z of [-2.025,1.79,4.62]){
   const x=s*(z<0?2.585:3.85)
   caja(roble,traviesa,x,2.15,z,.28,4.3,.28,.029)
   for(const [y,w,h,m,c] of [[.135,.425,.27,piedra,'#837263'],[.32,.36,.15,roble,toston],[.408,.348,.052,metal,hierro],
    [2.83,.347,.091,roble,toston],[2.938,.364,.099,metal,hierro],[3.57,.385,.24,roble,toston],[3.726,.452,.084,roble,barniz]]){
    caja(m,c,x,y,z,w,h,w,.01)
   }
   for(const d of lados){
    viga(roble,toston,[x,2.99,z],[x+1.02*d,3.818,z],.173,.215,.012)
    palo(oro,bronce,[x+d*.162,3.124,z+.103],[x+d*.162,3.124,z+.133],.027,6)
   }
   caja(roble,traviesa,x,3.915,1.15,.22,.33,10.53,.014)
   if(s===1)caja(roble,toston,0,3.83,z,10.18,.261,.29,.016)
  }
 }
 caja(roble,traviesa,0,4.291,1.51,10.33,.21,11.36)
 for(let i=-7;i<=7;i++)caja(roble,traviesa,i*.711,4.084,1.51,.135,.18,11.36)


 // Objetos de la posada. Las botellas y las jarras usan perfiles de revolución.
 function botella(x,y,z,k=1){
  const c=elegir(['#27644c','#1d4b44','#564425','#572723','#21505b']),r=k*azar(.036,.054),h=k*azar(.198,.33)
  torno(vidrio,c,x,y,z,[[0,r*.78],[.012,r],[.56*h,r],[.69*h,.86*r],[.772*h,.41*r],[.975*h,.38*r],[h,.49*r]],10)
  cilindro(barro,'#bc8651',x,y+h+.009,z,.31*r,.021,7)
  if(azar()>.5)cilindro(tela,'#d7ad71',x,y+.354*h,z,r+.001,.223*h,10)
 }
 function jarra(x,y,z){
  torno(roble,barniz,x,y,z,[[0,.054],[.077,.06],[.144,.054],[.146,.05],[.101,.049]],12)
  for(const dy of [.014,.132])cilindro(metal,'#9b8a78',x,y+dy,z,.057,.014)
  aro(metal,'#98897c',x+.054,y+.074,z,.041,.009,12)
  cilindro(barro,'#cca773',x,y+.144,z,.049,.004)
 }
 function vela(x,y,z,h){
  cilindro(oro,bronce,x,y+.012,z,.058,.024,10)
  cilindro(barro,'#ffdea2',x,y+h*.5,z,.03,h,10)
  cilindro(roble,negro,x,y+h+.005,z,.003,.022,5)
  torno(mecha,pan,x,y+h+.012,z,[[0,.008],[.018,.014],[.064,.001]],7)
 }
 function barril(x,z,k=1){
  const h=.88*k
  torno(roble,'#a3612f',x,0,z,[[.008,.282*k],[.24*h,.33*k],[.5*h,.343*k],[.775*h,.326*k],[h,.281*k]],16,true,false)
  for(let i=0;i<16;i++){
   const a=tau*i/16
   const pt=(y,r)=>[x+r*k*cos(a),y*h,z+r*k*sin(a)]
   const borde=[pt(.02,.285),pt(.24,.331),pt(.5,.344),pt(.775,.327),pt(.997,.283)]
   for(let j=1;j<borde.length;j++)viga(roble,negro,borde[j-1],borde[j],.004,.003)
  }
  for(const [dy,r] of [[.055,.3],[.315,.342],[.732,.34],[.945,.301]])
   cilindro(metal,hierro,x,h*dy,z,r*k,.049*k,16)
  cilindro(roble,toston,x,h+.012,z,.289*k,.023,16)
 }
 function farol(x,y,z){
  const r=.124
  caja(metal,negro,x,y+.222,z-.194,.109,.39,.06,.008)
  viga(metal,hierro,[x,y+.355,z-.19],[x,y+.355,z+.043],.028)
  aro(oro,bronce,x,y+.294,z,.062,.012,12)
  torno(metal,hierro,x,y,z,[[-.309,.022],[-.254,.061],[-.198,.142],[-.173,.137],[.145,.156],[.186,.168],[.249,.055],[.257,.02]],6,true,false)
  torno(miel,pan,x,y,z,[[-.179,.143],[.166,.164]],6,true,false)
  for(let i=0;i<6;i++){
   const a=tau*i/6
   palo(metal,negro,[x+.139*cos(a),y-.187,z+.139*sin(a)],[x+.164*cos(a),y+.176,z+.164*sin(a)],.012,5)
  }
  for(const [dy,r] of [[-.18,.155],[.157,.179]])cilindro(oro,bronce,x,y+dy,z,r,.038,6)
 }
 // Emblema de la casa. Dos astas de latón y un hocico tallado, sobre paño de granate.
 function ciervo(x,y,z,k){
  const p=(u,v,d=0)=>[x+u*k,y+v*k,z+d*k]
  for(const s of lados){
   const astas=[[[.061,.132],[.244,.236],[.314,.409],[.308,.569]],
    [[.192,.21],[.168,.371],[.216,.481]],[[.256,.259],[.417,.415],[.423,.51]],
    [[.078,.109],[.244,.154]]]
   for(const puntos of astas)for(let j=1;j<puntos.length;j++)
    palo(oro,pan,p(s*puntos[j-1][0],puntos[j-1][1]),p(s*puntos[j][0],puntos[j][1]),(.032-.006*j)*k,6,(j===puntos.length-1?.004:.02)*k)
   const frente=[p(0,.165),p(s*.123,.117),p(s*.097,-.037),p(s*.042,-.193),p(0,-.213)]
   for(let j=1;j<frente.length;j++){
    const t=[frente[j-1],frente[j],p(0,.022,.11)]
    cara(oro,bronce,s<0?t:t.reverse())
   }
  }
  for(const u of [-.35,.35])caja(oro,pan,x+u*k,y+.025*k,z-.034*k,.019*k,1.103*k,.017)
 }
 function tapiz(x,y,z,k){
  const c='#94202a'
  caja(tela,c,x,y+.052*k,z,.775*k,1.162*k,.034)
  cara(tela,c,[[x-.387*k,y-.524*k,z+.015],[x,y-.781*k,z+.015],[x+.387*k,y-.524*k,z+.015]])
  palo(oro,bronce,[x-.482*k,y+.641*k,z],[x+.482*k,y+.641*k,z],.024*k)
  ciervo(x,y-.054*k,z+.063,k)
  for(const s of lados)viga(oro,pan,[x,y-.722*k,z+.023],[x+s*.345*k,y-.502*k,z+.023],.016)
 }
 for(const s of lados)farol(s*2.585,2.067,-1.66)
 // Chimenea occidental con campana, dintel, repisa, tizones y lenguas de fuego.
 girar(-3.748,0,-2.62,.26,()=>{
  caja(piedra,'#3c2922',0,.778,-.369,1.89,1.566,.172)
  caja(piedra,'#78655a',0,.078,.068,2.11,.156,1.23,.035)
  for(const s of lados)for(let i=0;i<5;i++)
   caja(piedra,sillar(),s*.846,.266+i*.231,.016,.372,.226,.88+azar(-.04,.04),.026)
  caja(piedra,'#968373',0,1.434,.034,2.012,.258,.859,.022)
  caja(roble,barniz,0,1.615,.014,2.163,.126,1.021,.021)
  caja(piedra,'#ba9b79',0,2.89,-.218,1.48,2.456,.65,.028)
  for(let i=0;i<10;i++)for(let j=0;j<3;j++)
   caja(piedra,sillar(),(j-1)*.477,1.789+i*.229,.106,.472,.224,.119,.012)
  tapiz(0,2.695,.214,1.23)
  for(const x of [-.828,.855,.688,-.666])vela(x,1.678,.364,azar(.11,.29))
  for(let i=0;i<10;i++)palo(roble,negro,[azar(-.64,-.18),.21,azar(-.15,.38)],[azar(.21,.62),azar(.21,.47),azar(-.18,.37)],.064,8)
  for(let i=0;i<33;i++){
   const x=azar(-.546,.546),z=azar(-.05,.383),h=azar(.29,.83)*(1-.59*Math.abs(x))
   const r=azar(.025,.109),sesgo=azar(-.18,.18)
   const m=i<14?ascua:i<25?fuego:mecha
   const filas=[[x,.255,r],[x-sesgo*.32,.26+h*.32,r*.83],[x+sesgo*.47,.269+h*.69,r*.389],[x+sesgo,.268+h,.001]]
   for(let j=1;j<filas.length;j++){
    const p=(n,l)=>[filas[n][0]+filas[n][2]*l,filas[n][1],z+.02*n]
    cara(m,pan,[p(j-1,-1),p(j-1,1),p(j,1),p(j,-1)])
   }
  }
  for(let i=0;i<41;i++){
   const x=azar(-.58,.58),y=azar(.24,1.179),z=azar(.057,.404)
   cara(fuego,pan,[[x-.006,y,z],[x+.006,y,z],[x,y+.024,z]])
  }
  for(const i of [-2,-1,0,1,2])palo(metal,hierro,[i*.252,.161,.46],[i*.252,.451,.46],.017,6)
  caja(metal,hierro,0,.405,.46,1.35,.032,.041)
 })
 // Barra oriental y anaqueles.
 girar(3.784,0,-2.125,-.15,()=>{
  caja(roble,traviesa,0,1.882,-1.157,2.018,2.486,.138)
  for(let j=0;j<4;j++){
   const h=1.201+j*.468
   caja(roble,barniz,0,h,-.973,2.08,.088,.366,.009)
   for(let i=0;i<9;i++)if(azar()>.16)botella((i-4)*.201+azar(-.03,.03),h+.044,-.94,azar(.827,1.216))
  }
  for(const s of lados)caja(roble,toston,s*1.024,1.964,-.909,.103,2.196,.434,.011)
  caja(roble,traviesa,0,.516,0,2.113,.984,.724)
  for(let i=0;i<10;i++)caja(roble,veta(),(i-4.5)*.204,.482,.383,.201,.917,.072,.012)
  caja(roble,barniz,0,1.031,0,2.23,.099,.865,.023)
  caja(oro,bronce,0,.955,.43,2.181,.037,.039)
  palo(oro,bronce,[-1.031,.22,.519],[1.031,.22,.519],.029)
  for(const x of [-.94,-.77,.44,.69])botella(x,1.08,-.113)
  jarra(-.119,1.08,.175)
  vela(.84,1.08,.269,.306)
 })
 // Mesas, taburetes y toneles próximos a la cámara.
 barril(-2.024,-1.554,1.14);barril(-2.674,-1.206,.96)
 botella(-2,.88*1.14+.024,-1.48,1.15)
 barril(2.42,-1.366,1.04);barril(1.882,-1.094,.738)
 for(const s of lados){
  const x=s*2.896
  girar(x,0,s===1?.604:.773,s*.177,()=>{
   for(const d of lados){
    for(const f of lados)caja(roble,traviesa,d*.764,.386,f*.389,.146,.771,.149,.019)
    caja(roble,toston,d*.764,.243,0,.103,.119,.888,.008)
    caja(roble,traviesa,0,.684,d*.387,1.658,.185,.117,.011)
   }
   caja(roble,barniz,0,.258,0,1.767,.102,.127,.014)
   for(let i=-2;i<=2;i++)caja(roble,veta(),0,.817,i*.229,2.116,.104,.225,.011)
   for(const [u,v] of [[-.518,-.352],[.658,.304],[-.683,.188]])jarra(u,.869,v)
   for(const [u,v,k] of [[.167,-.172,1.382],[.338,-.251,.981],[.43,-.151,1.128]])
    botella(s*u,.869,v,k)
   for(const [u,v,h] of [[-.307,-.091,.267],[-.426,-.063,.163],[-.404,.05,.101]])
    vela(s*u,.869,v,h)
   torno(barro,'#99532b',-.104,.869,.282,[[0,.096],[.067,.169],[.076,.173],[.078,.147],[.026,.117]],15)
   for(const f of lados){
    const u=f*.53
    cilindro(roble,barniz,u,.478,.907,.244,.082,12)
    for(let i=0;i<3;i++){
     const a=tau*i/3
     palo(roble,toston,[u+.176*cos(a),0,.907+.176*sin(a)],[u+.12*cos(a),.451,.907+.12*sin(a)],.034,7,.046)
    }
   }
  })
 }
 if(contraplano){
  // Segundo frente del salón. Ventanas emplomadas ante el bosque y banco corrido.
  const cristal=luz('Claros de luna','#4476aa',.87)
  girar(0,0,6.17,pi,()=>{
   caja(piedra,'#837266',0,2.1,-.35,10.48,4.55,.29)
   for(let j=0;j<5;j++)for(let i=-6;i<=6;i++){
    caja(piedra,sillar(),i*.83+.37*(j%2),j*.191+.095,0,.82,.188,.23,.012)
   }
   for(let j=-5;j<=5;j++){
    const x=j*1.012
    caja(roble,traviesa,x,2.1,.053,.155,4.2,.226,.018)
    if(j%2!==0){
     for(const s of lados)viga(roble,barniz,[x,2.7,.103],[x+s*.81,3.6,.103],.108,.155,.012)
    }
   }
   for(const y of [.89,3.69])caja(roble,barniz,0,y,.112,10.21,.153,.211,.008)
   for(const x of [-3.526,-1.521,1.521,3.526]){
    caja(roble,negro,x,2.06,0,.894,2.08,.192,.019)
    caja(cristal,'#78abe4',x,2.08,.099,.797,1.873,.042)
    for(const s of lados){
     caja(roble,toston,x+s*.407,2.081,.169,.059,1.984,.232,.012)
     for(let j=0;j<11;j++){
      const lo=Math.max(0,j-7),hi=Math.min(j+1,4)
      if(lo>=hi)continue
      palo(metal,hierro,[x+s*(lo-2)*.19,1.16+(j+1-lo)*.23,.139],[x+s*(hi-2)*.19,1.16+(j+1-hi)*.23,.139],.009,6)
     }
    }
    caja(roble,traviesa,x,2.092,.148,.037,1.938,.052)
    for(const y of [1.124,2.086,3.051])caja(roble,barniz,x,y,.158,.849,.076,.157,.008)
    caja(roble,barniz,x,1.03,.187,.99,.106,.498,.014)
    for(let i=0;i<4;i++)if(i<2||azar()<.65)botella(x+(i-1.6)*.171,1.083,.315,azar(.74,1.22))
   }
   for(const x of [-2.526,-.505,.505,2.526]){
    tapiz(x,2.396,.123,.94)
    caja(roble,toston,x,1.084,.124,.932,.114,.559,.017)
    for(let i=-1;i<=1;i++)vela(x+i*.136,1.141,.272,i===0?.296:.182)
   }
   for(const s of lados){
    barril(s*2.636,.855);barril(s*3.579,.638,.816)
    caja(roble,traviesa,s*.915,.46,.81,1.768,.138,.495,.016)
    for(const k of lados)caja(roble,toston,s*.91+k*.72,.205,.817,.139,.41,.38,.012)
   }
  })
  for(const s of lados){
   caja(piedra,'#947760',5.04*s,2.065,5.752,.29,4.3,1.18)
   caja(roble,toston,4.92*s,1.32,5.752,.21,.17,1.21,.008)
  }
 }
 return glb()
}
export const mundo={color:'#16273c',exposure:.86,env:.39,fog:.029,tone:'ACES',bloom:.083}
export function luces(){
 const punto=(id,position,color,intensity)=>({type:'point',id,position,color,intensity})
 return [
  punto('seda',[-2.64,2.947,2.97],'#ffd5a1',41.3),
  punto('relleno',[3.18,2.426,2.853],'#a0ceff',19.7),
  punto('ojos',[.245,1.948,3.717],'#fff0cc',6.9),
  punto('luna',[.39,2.716,-5.585],'#67b6ff',49.2),
  punto('recorte',[1.295,2.979,-1.884],'#7ebeff',10.7),
  punto('hogar',[-3.548,.804,-1.929],'#ff8532',6.07),
  punto('farolOeste',[-2.42,2.071,-1.41],'#ffae53',1.65),
  punto('farolEste',[2.42,2.071,-1.41],'#ffae53',1.65),
  punto('barra',[3.741,2.114,-2.132],'#ffb25d',2.52),
  punto('velasOeste',[-2.449,1.205,.749],'#ffad54',.872),
  punto('velasEste',[2.449,1.205,.573],'#ffad54',.872)
 ]
}
