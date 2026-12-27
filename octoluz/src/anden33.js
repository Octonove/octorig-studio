// SPDX-License-Identifier: MIT
// Estación modular. Agrupar por acabado mantiene el número de llamadas independiente del número de piezas.
import {BoxGeometry,CylinderGeometry,TorusGeometry,SphereGeometry,Color,Matrix4,Euler} from 'three'
const pi=Math.PI
function taller(){
 const mats=new Map(),lotes=[]
 function tinte(color,metal=.12,rough=.52,luz=0){
  const k=[color,metal,rough,luz].join('/')
  if(mats.has(k))return mats.get(k)
  const c=new Color(color).toArray(),m={pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:metal,roughnessFactor:rough}}
  if(luz){m.emissiveFactor=c;m.extensions={KHR_materials_emissive_strength:{emissiveStrength:luz}}}
  const i=lotes.push({m,p:[],n:[],t:[]})-1;mats.set(k,i);return i
 }
 const cubo=new BoxGeometry(),tubo=new CylinderGeometry(1,1,1,16),bola=new SphereGeometry(1,18,12)
 function pieza(g,m,x,y,z,w,h,d,az=0,ax=0,ay=0){
  const a=lotes[m],k=a.p.length/3,mat=new Matrix4().makeRotationFromEuler(new Euler(ax,ay,az,'ZXY'))
  const v=g.clone().scale(w,h,d).applyMatrix4(mat).translate(x,y,z)
  a.p.push(...v.attributes.position.array);a.n.push(...v.attributes.normal.array)
  for(const t of v.index.array)a.t.push(t+k)
 }
 const caja=(m,...p)=>pieza(cubo,m,...p)
 const eje=(m,x,y,z,r,h,ax=0,az=0)=>pieza(tubo,m,x,y,z,r,h,r,az,ax)
 const aro=(m,x,y,z,r,a,arco=pi*2,rx=0)=>pieza(new TorusGeometry(r,a,7,Math.ceil(48*arco/pi),arco),m,x,y,z,1,1,1,0,rx)
 const esfera=(m,x,y,z,r)=>pieza(bola,m,x,y,z,r,r,r)
 function glb(){
  const buffers=[],accessors=[],bufferViews=[],materials=[],primitives=[]
  let count=0
  function campo(a,index=false){
    const b=Buffer.from((index?Uint32Array:Float32Array).from(a).buffer)
    const v=bufferViews.push({buffer:0,byteOffset:count,byteLength:b.length,target:index?34963:34962})-1
    count+=b.length;buffers.push(b)
    const acc={bufferView:v,componentType:index?5125:5126,type:index?'SCALAR':'VEC3',count:index?a.length:a.length/3}
    if(!index){
     const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x),val=new Float32Array(b.buffer,b.byteOffset,a.length)
     for(let i=0;i<val.length;i++){min[i%3]=Math.min(min[i%3],val[i]);max[i%3]=Math.max(max[i%3],val[i])}
     Object.assign(acc,{min,max})
    }
    return accessors.push(acc)-1
  }
  for(const {m,p,n,t}of lotes)if(t.length)primitives.push({material:materials.push(m)-1,attributes:{POSITION:campo(p),NORMAL:campo(n)},indices:campo(t,true)})
  const j=Buffer.from(JSON.stringify({asset:{version:'2.0',generator:'OctoLuz · Estación'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives}],materials,accessors,buffers:[{byteLength:count}],bufferViews,extensionsUsed:['KHR_materials_emissive_strength']}))
  const l=Math.ceil(j.length/4)*4
  return Buffer.concat([Buffer.from(Uint32Array.of(0x46546c67,2,28+l+count,l,0x4e4f534a).buffer),j,Buffer.alloc(l-j.length,32),Buffer.from(Uint32Array.of(count,0x004e4942).buffer),...buffers])
 }
 return {tinte,caja,eje,aro,esfera,glb}
}
export function anden(){
 const {tinte,caja,eje,aro,esfera,glb}=taller()
 const br=tinte('#be803f',.78,.26),or=tinte('#f3c477',.62,.29),hierro=tinte('#143236',.61,.3),pino=tinte('#114247',.4,.4)
 const sombra=tinte('#0d1b25'),nacar=tinte('#ffce87',.1,.38,.72),fuego=tinte('#ffbf56',.12,.25,5.3)
 const azul=tinte('#467492',.16,.5,.5),cristal=tinte('#6ea8bb',.32,.37,.31)
 const grises=['#344954','#31434c','#354551','#3e5156'].map(c=>tinte(c,.32,.32))
 // Terrazo, llagas e incrustaciones de latón.
 caja(sombra,0,-.116,1.5,26,.19,9)
 caja(sombra,0,1.1,-13,90,3.8,.09)
 caja(sombra,0,-.25,-8.25,36,.26,12)
 caja(hierro,0,.052,-2.14,25,.104,.14)
 for(let z of [-6.4,-5.1])caja(br,0,-.062,z,32,.115,.118)
 caja(pino,0,.125,-9.6,32,.31,.23)
 for(let i=-11;i<=11;i++)for(let j=-2;j<6;j++){
  const k=Math.abs(13*i+3*j+i*j)%4
  caja(grises[k],i*1.04,-.032,j+.26,1.035,.064,.995)
 }
 for(const z of [-2.06,-1.92,2.29,2.41,3.98])caja(br,0,.001,z,23,.002,.033)
 for(const x of [-3.23,3.23])caja(br,x,.001,1.1,.033,.002,6.1)
 for(let i=-26;i<=26;i++)caja(or,.19*i,.002,2.35,.034,.002,.034,0,0,.785)
 for(const r of [1.32,1.345,1.67])aro(br,0,-.004,.94,r,.009,2*pi,pi/2)
 for(let j=0;j<52;j++){
   const a=j*pi/26
   caja(br,1.5*Math.cos(a),.002,.94+1.5*Math.sin(a),j%13===0?.285:.088,.002,.02,0,0,-a)
 }
 // Galerías laterales y cristaleras.
 for(let i=-4;i<=4;i++){
   const x=i*3.48
   caja(i%2?azul:cristal,x,3.65,-13.1,3.46,7.3,.15)
   for(let j=0;j<7;j++)caja(hierro,x+(j-3)*.51,3.68,-12.95,.047,7.5,.1)
   for(let j=0;j<6;j++)caja(pino,x,1.21*j+.22,-12.94,3.48,.055,.12)
   for(let z of [-9.7,-2.36]){
    const r=1.74
    for(const [radio,grosor,m] of [[r,.116,hierro],[r-.16,.027,br],[r-.24,.034,pino]])aro(m,x,2.78,z,radio,grosor,pi)
    for(let k=1;k<16;k++){
      const a=k*pi/16
      caja(k===8?or:hierro,x+1.59*Math.cos(a),2.78+1.59*Math.sin(a),z,.29,.047,.115,a)
    }
    const u=x+r
    caja(hierro,u,2.6,z,.186,5.4,.25)
    for(const s of [-1,1])eje(br,u+s*.077,1.54,z+.135,.019,2.35)
    for(const [y,w,h,m]of [[.17,.392,.34,pino],[.044,.443,.071,hierro],[.39,.334,.07,br],[.452,.262,.064,hierro],[2.68,.275,.16,pino],[2.78,.355,.043,br],[2.85,.373,.057,hierro]])caja(m,u,y,z,w,h,w)
    if(z===-2.36){
     caja(br,u,2.21,z+.19,.1,.51,.08)
     eje(hierro,u,2.12,z+.293,.074,.21)
     esfera(nacar,u,2.32,z+.294,.134)
     eje(or,u,2.235,z+.294,.106,.045)
    }
    caja(hierro,x,4.765,z,3.5,.265,.31)
    for(const y of [4.6,4.83,4.95])caja(br,x,y,z+.18,3.5,.025,.038)
   }
 }
 // Friso y cubierta de vidrio.
 for(let j=-8;j<9;j++){
  const x=j*1.74
  caja(hierro,x,5.24,-3,.072,.135,17)
  caja(azul,x+.87,5.36,-3,1.71,.045,17)
 }
 for(const x of [-5.26,-3.48,3.48,5.26])for(const z of [-6.9,-1.44,.95,3.3]){
  eje(br,x,3.97,z,.016,2.45)
  for(let i=0;i<3;i++)eje(i===1?or:hierro,x,2.88-i*.081,z,.071+i*.047,.087)
  esfera(nacar,x,2.51,z,.24)
  aro(br,x,2.51,z,.245,.01,2*pi,pi/2)
  eje(br,x,2.263,z,.047,.041)
 }
 // Reloj de andén suspendido.
 const y=2.89,z=-2.055
 for(const x of [-.216,.216])eje(br,x,3.89,z,.025,1.46)
 for(const [dz,r,h,m] of [[0,.508,.187,hierro],[.069,.492,.095,br],[.121,.452,.009,nacar]])eje(m,0,y,z+dz,r,h,pi/2)
 for(const [r,m]of [[.425,hierro],[.455,br],[.497,or]])aro(m,0,y,z+.138,r,.009)
 for(let i=0;i<60;i++){
  const a=i*pi/30
  caja(hierro,.381*Math.sin(a),y+.381*Math.cos(a),z+.142,i%5?.005:.024,i%5?.032:.09,.013,-a)
 }
 for(const [a,l,w,m]of [[-.76,.274,.029,hierro],[.22,.354,.021,hierro],[2.5,.354,.009,br]])
  caja(m,l*.39*Math.sin(a),y+l*.39*Math.cos(a),z+.163,w,l*1.15,.011,-a)
 eje(br,0,y,z+.187,.035,.038,pi/2)
 // Puntos de luz en la otra orilla, cuyas líneas reflejará el suelo.
 for(let i=-21;i<=21;i++){
  caja(sombra,i*.69,1.1,-11,.67,2.2,.36)
  caja(i%6?fuego:nacar,i*.69,1.82,-10.78,.067,.1,.056)
 }
 return glb()
}
export function expreso(){
 const {tinte,caja,eje,aro,esfera,glb}=taller()
 const rojo=tinte('#842b25',.26,.54),azul=tinte('#082128',.48,.3),gris=tinte('#0c171c',.28,.45)
 const oro=tinte('#d69849',.76,.24),luz=tinte('#f5a85a',.11,.46,.91),faro=tinte('#ffe4a6',.1,.2,6)
 for(let v=0;v<3;v++){
  const x=v*10.48
  caja(rojo,x,1.27,0,10.36,2.5,2.4)
  caja(gris,x,.018,0,10.4,.285,2.37)
  for(const s of [-1,1]) for(let j=0;j<3;j++)eje(azul,x+s*(4.4-j*.51),.045,1.18,.233,.21,pi/2)
  caja(azul,x,1.62,0,10.39,1.21,2.43)
  caja(gris,x,2.59,0,10.31,.18,2.36)
  for(let j=-4;j<=4;j++){
    const u=x+j*1.036
    caja(oro,u,1.63,1.232,.855,1.005,.046)
    caja(azul,u,1.63,1.269,.81,.97,.033)
    caja(j===-1?azul:luz,u,1.63,1.293,.758,.887,.031)
    for(let l=0;l<2+(j+v+5)%4;l++)caja(oro,u,2.053-l*.038,1.317,.683,.016,.009)
    caja(oro,u,1.258,1.32,.732,.021,.035)
    caja(gris,u,1.84,1.322,.76,.042,.044)
    for(const s of [-1,1])caja(rojo,u+s*.34,1.63,1.321,.074,.898,.051)
  }
  for(const y of [.23,.86,.923,2.27,2.45])caja(oro,x,y,1.23,10.35,.027,.071)
  for(const s of [-1,1]){
    caja(gris,x+s*4.952,1.375,1.247,.362,2.15,.054)
    caja(luz,x+s*4.952,1.66,1.282,.313,.78,.024)
  }
 }
 for(const s of [-1,1])esfera(faro,-5.195,.94,s*.877,.167)
 eje(oro,-5.115,1.47,0,.391,.18,0,pi/2)
 eje(faro,-5.226,1.47,0,.321,.117,0,pi/2)
 return glb()
}
