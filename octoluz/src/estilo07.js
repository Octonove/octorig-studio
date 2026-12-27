// SPDX-License-Identifier: MIT
// Dirección de movimiento en coordenadas del torso y fracciones del alcance.
// El estilo no cambia la ruta, las anclas, el reloj ni las longitudes de hueso.
import {Quaternion} from 'three'
const {sin,cos,PI}=Math
const limitar=x=>Math.max(0,Math.min(1,x))
const r=(t,a,b)=>{const u=limitar((t-a)/(b-a));return u*u*u*(10-15*u+6*u*u)}
const arco=(t,a,b,c,d)=>r(t,a,b)*(1-r(t,c,d))
const mezclar=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
export const estilos=Object.freeze(['potencia','precision','impulso'])
// Amplitud de caja torácica, avance del balanceo, inclinación, caída de hombro,
// altura de recobro de talón y cierre de la mano.
const perfiles=[
 [18,-.34,6,5,.006,.82],
 [9,.18,-4,1,.018,.38],
 [23,.38,1,7,.060,.53]
]
export function partitura(plan,marcas){
 const {habla,fin,fps}=plan
 const sonido=(marcas?.mouthCues??[]).filter(p=>p.value!=='X')
 const a=sonido.length?habla+fps*sonido[0].start:habla
 const b=sonido.length?Math.min(fin,habla+fps*sonido.at(-1).end):fin
 if(!(a>=habla&&b>a&&b<=fin))throw Error('Marcas fuera de la réplica')
 const medios=sonido.filter(p=>/[CDEF]/.test(p.value)).map(p=>habla+fps*(p.start+p.end)/2)
 const acentos=[.23,.73].map(x=>{
  const ideal=a+x*(b-a)
  // Buscar de verdad el mínimo en cada mitad, sin introducir una marca
  // artificial retrasada si la vocal más próxima está lejos del centro.
  const zona=medios.filter(p=>x<.5?p<(a+b)/2:p>=(a+b)/2)
  return zona.length?zona.reduce((q,p)=>Math.abs(p-ideal)<Math.abs(q-ideal)?p:q):ideal
 })
 return {a,b,acentos:acentos.map((v,i)=>Math.min(b,Math.max(a,v)))}
}
export function interpretar(planes,apoyos,plan,marcas){
 const estilo=plan.estilo??'precision',e=estilos.indexOf(estilo)
 if(e<0)throw Error('Estilo corporal desconocido')
 const [torsion,adelanto,peso,ladeo,talon,puno]=perfiles[e]
 const voz=partitura(plan,marcas),[acento,remate]=voz.acentos
 const lados=['Left','Right']
 for(const [f,m] of planes.entries()){
  const A=(...args)=>arco(f,...args)
  const vuelo=A(24,30,36,44),voltereta=A(162,170,182,190),lateral=A(233,243,250,260)
  const carrera=A(-9,-1,15,23)+A(45,53,71,80)+A(101,109,124,132)+A(192,202,229,237)
  const recepciones=[[44,9],[99,8],[150,6],[189,12],[258,13]]
  const absorbe=recepciones.reduce((v,[t,w])=>v+A(t-4,t+1,t+2,t+w+[2,-1,0][e]),0)
  const previo=[24,80,133,164,237].reduce((v,t)=>v+A(t-10,t-5,t-4,t+2),0)
  const fase=(f-.5-(f>207?210:0))*PI/8
  const dinamica=sin(.108*f+e*1.6),ciclo=fase+adelanto+.125*dinamica
  const mirar=[24,80,133,164,237].reduce((v,t,j)=>v+(j%2?1:-1)*A(t-18,t-10,t-5,t+6),0)
  const anticipo=A(14,20,21,28)+A(152,158,159,165)
  // El cuello busca el destino antes de que el tronco entre en la curva.
  m.look[0]+=previo*[4,1,-3][e]+absorbe*[6,-3,2][e]-5*vuelo
  m.look[1]+=mirar*[9,6,13][e]+carrera*2.3*sin(ciclo-.4)
  m.look[2]+=ladeo*(.45*carrera*cos(ciclo)-.65*vuelo+.54*lateral)
  m.torso[0]+=peso*(carrera+.9*absorbe+.65*vuelo)+previo*[6,2,4][e]
  m.torso[1]+=carrera*(15*sin(fase)-torsion*sin(ciclo+.14))+
    vuelo*[-16,11,21][e]+voltereta*[0,-5,6][e]+absorbe*[6,-6,9][e]
  m.torso[2]+=carrera*(ladeo*cos(ciclo)-3*cos(fase))+vuelo*[-5,4,10][e]+lateral*[-3,1,5][e]
  m.hips[1]+=carrera*([8,4,9][e]*sin(ciclo)-6*sin(fase))+vuelo*[-4,3,6][e]
  for(const [i,h] of m.hands.entries()){
   const s=i?-1:1,libre=1-(h.pesoApoyo||0)
   const z=.5+.5*s*sin(ciclo-.46+.08*s),angulo=[-.46,-.08,-.41][e]+[1.65,1.51,2.01][e]*z
   const radio=[.72,.65,.78][e]*(1+.045*dinamica*s)
   const meta=(u,p)=>{h.target=mezclar(h.target,p,u*libre)}
   meta(carrera,[s*([.50,.27,.39][e]-[.23,.21,.33][e]*z),-radio*cos(angulo),radio*sin(angulo)])
   h.lift+=libre*(carrera*z*[7,2,9][e]+previo*4+absorbe*3)
   h.forward+=libre*(carrera*(z-.5)*[10,7,14][e]+5*vuelo)
   h.curl+=(puno-h.curl)*libre*(carrera+.8*vuelo)
   h.pole[0]+=s*([.26,-.16,.06][e])*carrera
   // Distinta preparación, forma en vuelo y forma de salir de cada maniobra.
   meta(anticipo*.62,[s*[.48,.29,.40][e],-.61,-.37])
   meta(vuelo,[
    i?[-.51,.24,.63]:[.57,-.49,-.26],
    i?[-.31,-.42,-.45]:[.21,.06,.69],
    i?[-.83,.23,.19]:[.79,.31,-.09]
   ][e])
   meta(A(157,163,165,170),[s*[.49,.22,.33][e],[.38,.68,.60][e],[.61,.48,.56][e]])
   meta(voltereta,[s*[.48,.18,.32][e],[-.61,-.56,-.52][e],[.30,.42,.49][e]+.05*s])
   if(!i)meta(lateral,[[.80,-.13,-.31],[.67,.43,-.29],[.51,.71,-.10]][e])
   meta(absorbe*.92,[s*[.70,.31,.66][e],[-.44,-.64,-.26][e]+s*[.06,.02,.22][e],[.18,.44,.44][e]])
   // El recobro se expresa con el reloj de cada pie, nunca durante el contacto.
   const anclas=apoyos.filter(p=>p.lado===lados[i])
   const a=anclas.filter(p=>p.fin<=f).at(-1)?.fin,b=anclas.find(p=>p.inicio>f)?.inicio
   if(a<=f&&b>f&&b-a<13&&!anclas.some(p=>f>=p.inicio&&f<p.fin)){
    const u=(f-a+1)/(b-a+1),onda=sin(u*PI)**2*carrera
    m.feet[i].p[1]+=(talon+(b-a<5?.04:0))*onda
    m.feet[i].p[0]+=s*[.024,-.017,.014][e]*onda
   }
   m.feet[i].p[2]+=vuelo*s*[.041,-.10,.128][e]
   m.feet[i].p[1]+=vuelo*[.016,.063,.029][e]
  }
  // Interpretación de la frase. Dos golpes de gesto cerca de las vocales,
  // distintos por idioma. Mantener manos por debajo de la línea de los ojos.
  if(f>266){
   const entra=r(f,266,280)
   const pregunta=A(acento-10,acento,acento+2,acento+13)
   const cierre=A(remate-11,remate,remate+3,remate+15)
   const habla=A(voz.a-6,voz.a+5,voz.b-3,voz.b+8)
   const t=(f-voz.a)/(voz.b-voz.a)
   const respiracion=sin(f*.157+e*2)
   m.torso=mezclar(m.torso,[
    4+2*respiracion+[8,1,6][e]*pregunta+[4,7,-4][e]*cierre,
    [9,-15,6][e]*habla+[9,8,-12][e]*cierre, [2,-4,6][e]*pregunta
   ],entra)
   m.look=mezclar(m.look,[3+[-7,5,-3][e]*pregunta+[7,-5,3][e]*cierre+1.4*respiracion,
    -4+[6,-5,12*sin(PI*(t-.48)*6)][e]*cierre,
    [-3,9,-7][e]*pregunta+[1,-5,4][e]*cierre],entra)
   m.root[0]+=entra*[.027,-.03,.024][e]*habla
   for(const [i,h]of m.hands.entries()){
    const s=i?-1:1
    let p=[s*.36,-.84,.18+.03*respiracion]
    if(e===0){
     p=mezclar(p,[s*.22,-.28,.53],pregunta*(i?1:.35))
     p=mezclar(p,[s*.66,-.08,.56],cierre)
    }else if(e===1){
     p=mezclar(p,[s*.30,-.60,.27],habla)
     if(!i)p=mezclar(p,[.09,-.13,.68],pregunta*.73+cierre)
    }else{
     p=mezclar(p,[s*.61,-.13,.51],pregunta)
     p=mezclar(p,[s*.47,-.66,.25],cierre)
    }
    h.target=mezclar(h.target,p,entra)
    h.curl+=entra*([.72-.43*cierre,.23,.21][e]-h.curl)
    h.palma=entra*[26*cierre,i?0:56*cierre,55*pregunta][e]
    h.lift+=entra*(pregunta*[3,3,11][e]+4*cierre)
   }
  }
 }
 return {metodo:'direccion-corporal/1',estilo,voz}
}

// Difusión simétrica de orientaciones locales sobre SO(3). Mantener intacta
// la cadena hasta la mano durante los apoyos. La proyección dinámica va después.
export function enlazar(giros,contactos){
 const datos=[]
 for(const {nombre,values:v} of giros){
  if(!/^(Spine[12]?|Head|Neck|(Left|Right)(Shoulder|Arm|ForeArm|Hand))$/.test(nombre))continue
  const lado=nombre.match(/^(Left|Right)/)?.[0]
  const usar=contactos.filter(p=>!lado||p.lado===lado)
  const n=v.length/4
  let cambio=0
  for(let j=0;j<(lado?5:3);j++){
   const q=Array.from({length:n},(_,i)=>new Quaternion().fromArray(v,i*4).normalize())
   for(let f=1;f<n-1;f++){
    if(usar.some(p=>f>=p.inicio&&f<p.fin))continue
    const medio=q[f-1].clone().slerp(q[f+1],.5)
    const giro=q[f].clone().slerp(medio,lado?.53:.43).normalize()
    cambio=Math.max(cambio,giro.angleTo(q[f]))
    giro.toArray(v,4*f)
   }
  }
  datos.push({nombre,cambioMaxGrados:cambio*180/PI})
 }
 return datos
}
