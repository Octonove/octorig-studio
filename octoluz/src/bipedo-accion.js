// SPDX-License-Identifier: MIT
// La captura orienta la intención. Los pasos se recolocan sobre las
// suelas de la nueva anatomía antes del cálculo de presión e inercia.
import {check} from './motion-glb.js'
const {sin,cos,PI}=Math
const limitar=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const suave=x=>{const t=limitar(x);return t**3*(10+t*(6*t-15))}
const lados=['Left','Right']
export const accionesBipedo=['caminar','correr','girar','agacharse','saltar','escaleras','llevar','sentarse','apoyar']

export function seleccionarReferencia(ciclos,{accion,animo,intensidad=1}){
  if(accion==='correr')return ((animo==='alegre'||intensidad>.88)&&ciclos['09_03'])||ciclos['09_01']
  if(accion==='llevar'||animo==='atento')return ciclos['07_05']??ciclos['07_01']
  return ciclos[animo==='sereno'?'07_03':'07_01']
}

export function cicloHumano(ref){
  if(ref==null)return null
  const {paso,ciclo,curva,fuente,gestos}=ref
  check([paso,ciclo].every(x=>Number.isFinite(x)&&x>.1&&x<3)&&typeof fuente==='string'&&fuente.length<=500&&
    Array.isArray(curva)&&curva.length===32&&curva.every(q=>Array.isArray(q)&&q.length===3&&
    q.every(x=>Number.isFinite(x)&&Math.abs(x)<=4)),'Referencia corporal incompatible')
  // Muestreo circular cúbico. El cuadro cero corresponde al pie
  // izquierdo avanzado, que llega al suelo al terminar el primer paso.
  if(gestos!==undefined)check(Array.isArray(gestos)&&gestos.length===32&&gestos.every(q=>
    Array.isArray(q)&&q.length===6&&q.every(x=>Number.isFinite(x)&&Math.abs(x)<=Math.PI)),
  'Referencia de brazos incompatible')
  function muestra(fase,datos=curva){
    const t=16*(fase-1),k=Math.floor(t),u=t-k
    const [a,b,c,d]=[-1,0,1,2].map(j=>datos[((k+j)%32+32)%32])
    return b.map((v,i)=>v+.5*u*(c[i]-a[i]+u*(2*a[i]-5*v+4*c[i]-d[i]+u*(3*(v-c[i])+d[i]-a[i]))))
  }
  return {muestra,paso,ciclo,fuente,gestos:gestos?fase=>muestra(fase,gestos):null}
}
// Arranque y frenada con velocidad y aceleración continuas. En el tramo
// central no se concentra el desplazamiento del pie en un único instante.
export function avancePie(t){
  const r=.235,a=limitar(t)
  const inicio=x=>(x-r/PI*sin(PI*x/r))*.5/(1-r)
  return a<r?inicio(a):a>1-r?1-inicio(1-a):(a-.5*r)/(1-r)
}
function brazo(h,t,objetivo,polo,cierre){
  h.target=h.target.map((x,k)=>x+(objetivo[k]-x)*t)
  h.pole=h.pole.map((x,k)=>x+(polo[k]-x)*t)
  h.curl+=(cierre-h.curl)*t
  for(const a of ['muneca','palma','lift','forward'])h[a]*=1-t
}
// La aceleración de una muñeca se amplifica cerca del límite del codo.
// Filtrar direcciones y radios articulares antes de imponer las anclas.
export function suavizarBrazos(planes,fps){
  const radio=Math.max(2,Math.round(.17*fps))
  const ventana=Array.from({length:radio*2+1},(_,j)=>Math.exp(-2.2*((j-radio)/radio)**2))
  const suma=ventana.reduce((a,b)=>a+b)
  for(const i of [0,1]){
    const metas=planes.map(m=>m.hands[i].target),polos=planes.map(m=>m.hands[i].pole)
    const muestras=metas.map(q=>Math.acos(limitar(Math.hypot(...q),0,.966)))
    for(let f=0;f<planes.length;f++){
      const h=planes[f].hands[i]
      const a=[0,0,0],b=[0,0,0]
      let angulo=0
      for(const [j,w] of ventana.entries()){
        const k=limitar(f+j-radio,0,metas.length-1)
        angulo+=w*muestras[k]/suma
        for(let l=0;l<3;l++){
          a[l]+=w*metas[k][l]
          b[l]+=w*polos[k][l]/suma
        }
      }
      const factor=cos(angulo)/(Math.hypot(...a)||1)
      h.target=a.map(x=>factor*x)
      h.pole=b
    }
  }
}
function apoyosDe(rig,planes){
  const lista=[]
  for(let i=0;i<2;i++){
    let ventana
    for(const [f,m] of planes.entries()){
      const pie=m.feet[i]
      if(!pie.plantado){ventana=null;continue}
      if(!ventana){
        const ancla=rig.limbs[i].leg[2].rest.toArray().map((a,k)=>a+pie.p[k]*rig.scale)
        ventana={lado:lados[i],inicio:f,ancla,suelo:pie.suelo,rumbo:pie.yaw}
        lista.push(ventana)
      }
      ventana.fin=f+1
    }
  }
  return lista.sort((a,b)=>a.inicio-b.inicio)
}
// Una base corta no permite frenar con la misma velocidad de llegada.
// Conservar la cadencia y adecuar los apoyos extremos a la longitud real.
export function perfilDePisadas(modelo,paso){
  check(Number.isFinite(paso)&&paso>0,'Longitud de paso inválida')
  const fondo=Math.min(...modelo.suelas.map(indices=>{
    let a=Infinity,b=-Infinity
    for(const i of indices){
      const z=modelo.puntos[3*i+2]
      a=Math.min(a,z);b=Math.max(b,z)
    }
    return b-a
  }))
  // La distancia de frenado crece con el cuadrado de la velocidad.
  // El 66 % y el mínimo de 47 % son parámetros de planificación.
  // La aprobación depende después del contacto en el GLB exportado.
  const fin=limitar((fondo/(.66*paso))**2,.47,1)
  return [0,fin,.78+.22*fin,1,.78+.22*fin,fin,0]
}
export function escenificar(rig,plan,{accion,intensidad=1,giro,referencia,fps,inicioVoz:A,finVoz:B,modelo}){
  check(accionesBipedo.includes(accion),'Acción corporal desconocida')
  check(Number.isFinite(intensidad)&&intensidad>=.6&&intensidad<=1,'Intensidad fuera de rango')
  check(giro===undefined||Number.isFinite(giro)&&Math.abs(giro)<=45,'Giro fuera de rango')
  const ref=cicloHumano(referencia),{scale,prendas}=rig,{planes,direccion}=plan
  const carga=accion==='llevar',contacto=accion==='apoyar',silla=accion==='sentarse'
  const subir=accion==='escaleras',carrera=accion==='correr'
  const rumbo=subir?0:limitar(giro??(accion==='girar'?36:carga?16:0),prendas?.dobladillo?-13:-40,prendas?.dobladillo?13:40)
  const long=plan.paso/scale*(prendas?.dobladillo?1/.21:1/.415)
  const pasos=carrera?6:4,fin=pasos-1
  // La carrera conserva seis apoyos y dos vuelos por zancada. Al frenar,
  // reservar recorrido de rodilla para la recepción de cada pie.
  const paso=plan.paso/scale*(.47+.53*intensidad)*(carrera?.929:1)
  const ritmo=carrera&&modelo?perfilDePisadas(modelo,.929*plan.paso):null
  const distancia=ritmo?ritmo.reduce((a,b)=>a+b,0):fin
  const inicio=paso*distancia
  const escalon=.105*long
  const intervalo=Math.min(A,planes.length-B-1,Math.round(fps*(carrera||subir?2:limitar(.9+2*(ref?.paso??.48),1.75,1.94))))
  const cambiar=rumbo*PI/180
  // Durante la pausa el cuerpo sigue mirando al interlocutor.
  // El giro sigue la longitud de arco de la salida, sin pivotes fijos.
  function curva(x,z){
    if(z<=inicio||!rumbo)return [x,z,0]
    const ang=cambiar*(z-inicio)/inicio,r=inicio/cambiar
    return [x*cos(ang)+r*(1-cos(ang)),inicio+(r-x)*sin(ang),ang*180/PI]
  }
  for(const [f,m] of planes.entries()){
    const sale=f>=B,t=(f-A)/fps,resto=(f-B)/fps
    const u=limitar((sale?f-B:f)/intervalo)
    const fase=u*pasos+.04*sin(2*PI*u),base=sale?distancia:0
    const marcha=suave(fase/.82)*suave((pasos-fase)/.82)
    const avance=fase<1?fase*fase*.5:fase>fin?fin-(pasos-fase)**2*.5:fase-.5
    // Integrar los tramos lineales de velocidad sin saltos en la raíz.
    let acumulado=0
    if(ritmo)for(let k=0;k<pasos;k++){
      const v=limitar(fase-k)
      acumulado+=v*(ritmo[k]+.5*v*(ritmo[k+1]-ritmo[k]))
    }
    const pos=(base+(ritmo?acumulado:avance))*paso
    const [x,z,yaw]=curva(m.root[0],pos)
    m.root[0]=x;m.root[2]=z
    m.hips[1]+=yaw;m.look[1]+=yaw
    if(sale)m.look[1]+=rumbo*.33*suave(fase)*suave((pasos-fase)/2)
    const captura=ref?.gestos?.(fase)
    if(captura&&marcha>.95&&!carga&&!contacto&&!silla&&accion!=='saltar')m.captura=captura
    if(ref){
      const [y,pecho,codo]=ref.muestra(fase)
      m.root[1]+=marcha*long*.021*limitar(y,-1,1)
      m.torso[1]+=marcha*limitar(pecho*41,-9,9)
      if(captura){
        m.hips[2]+=marcha*limitar(captura[0]*16,-2.2,2.2)
        m.hips[1]-=marcha*limitar(captura[1]*18,-3,3)
      }else{
        m.hands[0].target[1]+=marcha*limitar(codo*.31,-.1,.1)
        m.hands[1].target[1]+=marcha*limitar(ref.muestra(fase+1)[2]*.31,-.1,.1)
      }
    }
    for(const [i,p] of m.feet.entries()){
      const s=i?-1:1
      let d=base,tramo=0
      for(let j=i;j<pasos;j+=2){
        const margen=carrera?.013:subir?.045:.077
        const local=limitar((fase-j-margen)/(1-2*margen))
        const v=avancePie(local)
        d+=(ritmo?ritmo[j]+ritmo[j+1]:j===0||j===fin?1:2)*v
        if(v>0&&v<1)tramo=v
      }
      const arco=sin(PI*tramo),altura=(carrera?.082:subir?.094:.076)-.024*tramo
      const tobillo=rig.limbs[i].leg[2].rest
      const [px,pz,g]=curva(tobillo.x/scale+s*.013*arco,d*paso)
      p.plantado=!tramo;p.yaw=g;p.suelo=subir?Math.round(d)*escalon*scale:0
      p.p=[px-tobillo.x/scale,long*altura*arco+(subir?d*escalon:0),pz]
      p.pitch=(carrera?16:10)*arco*(1-1.85*tramo)
      const h=m.hands[i]
      if(!rig.mangasUnidas.includes(lados[i])){
        h.target[0]-=s*.149
        h.target[1]-=.042
        // Al escuchar, la mano libre vuelve hacia la costura del pantalón.
        // Se conserva el acento de la otra mano y se evitan codos extendidos.
        const neutro=suave((t+.33)/.61)*suave((.35-resto)/.56)*(1-suave((h.target[1]+.795)/.21))
        h.target[1]-=.105*neutro
        h.target[2]-=.154*neutro
        h.curl+=.069*neutro
      }
      h.target[0]*=.8+.2*intensidad
      h.target[1]=-.85+(h.target[1]+.85)*intensidad
      h.target[2]*=intensidad
      h.palma*=intensidad;h.lift*=intensidad
      if(carrera){
        const osc=s*cos(PI*fase-.35)
        brazo(h,marcha,[s*.227,-.566+.212*osc,.287+.314*osc],[s*.46,-.72,-1],.54)
      }
      if(captura&&!rig.mangasUnidas.includes(lados[i])){
        // Convertir la flexión medida en radio de muñeca para ESTA longitud
        // de brazo. Así la captura no puede estirar un antebrazo corto.
        const [,b,c]=rig.limbs[i].arm,a=b.offset.length(),d=c.offset.length()
        const flexion=limitar(captura[3+2*i],carrera?.53:.47,carrera?2.08:1.04)
        const radio=Math.sqrt(a*a+d*d+2*a*d*cos(flexion))/(a+d)
        const x=s*(carrera?.192:.159)
        const z=limitar(captura[2+2*i]+(carrera?.11:0),-.4,.84*radio)
        const y=-Math.sqrt(Math.max(.02,radio*radio-z*z-x*x))
        // El brazo sigue la captura y la clavícula acompaña su avance.
        // La mano de carga recupera más adelante su restricción de agarre.
        const transferencia=marcha*(carrera?.51:.78)
        h.target=h.target.map((p,j)=>p+([x,y,z][j]-p)*transferencia)
        if(!carrera){
          h.forward+=transferencia*limitar(z*6,-2.5,3.8)
          h.lift+=transferencia*1.2*Math.abs(z)
          const meta=ref.gestos(fase-.145)[3+2*i]
          h.muneca+=transferencia*limitar((meta-.5)*8,-3.5,4.5)
        }
      }
    }
    for(const h of m.hands){
      const r=Math.hypot(...h.target)
      if(r>.968)h.target=h.target.map(x=>x*.968/r)
    }
    if(subir){
      m.root[1]+=(base+avance)*escalon
      m.torso[0]+=5*marcha
    }
    if(carrera){
      m.torso[0]+=8*marcha
      m.root[1]-=.067*marcha
      m.brincar=fase>0&&fase<pasos&&Math.round(fase)>0&&Math.round(fase)<pasos?
        Math.max(0,1-((fase-Math.round(fase))/.165)**2):0
    }
    if(accion==='agacharse'){
      const flexion=suave((t+.61)/.88)*suave((.63-resto)/.88)*intensidad
      m.root[1]-=long*.234*flexion
      m.torso[0]+=27*flexion;m.look[0]+=12*flexion
      for(const [i,h] of m.hands.entries())brazo(h,.83*flexion,[(i?-1:1)*.22,-.76,.46],[(i?-1:1)*.5,-.4,-1],.1)
    }
    if(silla){
      m.sentado=suave((t+.31)/1.01)*suave((.41-resto)/1.04)
      // Antes de que la pelvis toque el banco hay que conservar la
      // carga sobre las suelas. Adelantar pecho y aproximar el asiento.
      m.anticiparAsiento=.171*long*m.sentado
      m.torso[0]+=m.sentado*10+12*suave(m.sentado/.7)*(1-suave((m.sentado-.91)/.09))
      for(const [i,h] of m.hands.entries())brazo(h,.75*m.sentado,[(i?-1:1)*.19,-.52,.62],[(i?-1:1)*.43,-.65,-1],.21)
    }
    if(accion==='saltar'){
      const d=(f-Math.floor((A+B)/2))/fps
      // Reserva de rodilla centrada en impulso y aterrizaje.
      m.root[1]-=.042*long*Math.exp(-((d/.45)**2))
    }
    if((contacto||carga)&&!prendas?.manosJuntas){
      const foco=suave((t+.75)/.71)*(contacto?suave((.44-resto)/.62):1)
      const alzar=carga?suave((t-.04)/.60):0
      const soltar=carga?suave((resto+.28)/.68):0
      const radio=rig.mangasUnidas.includes('Right')?.76:1
      const h=m.hands[1]
      // El asa sale hacia fuera del cuerpo y se eleva antes de marchar.
      const objetivo=[-.307-.049*alzar,-.743+.226*alzar-.261*soltar,
        radio*(.453-.114*alzar-.236*soltar)+.047*marcha*sin(PI*fase)*soltar]
      brazo(h,foco,objetivo,[-.42,-.49,-1],carga?.053+.74*suave((t+.17)/.406):.045)
      const ver=suave((t+.72)/.37)*suave((.35-t)/.41)
      m.look[0]+=ver*14;m.look[1]-=ver*13
      m.torso[0]+=ver*3.6
      m.fijar=suave((t+.35)/.31)*(contacto?suave((.36-resto)/.36):suave((.41-t)/.325))
    }
  }
  // En las prendas continuas escaneadas se desplaza la costura del
  // torso al extender el codo hacia atrás. Mantener el codo próximo a
  // su posición natural y dejar la cadena de contacto bajo control IK.
  if(prendas?.escaneo)for(const m of planes)for(const [i,h] of m.hands.entries()){
    if(i===1&&(carga||contacto)||accion==='saltar')continue
    const [base,codo,mano]=rig.limbs[i].arm
    const alcance=codo.offset.length()+mano.offset.length()
    const reposo=mano.rest.clone().sub(base.rest).multiplyScalar(1/alcance).toArray()
    const amplitud=carrera?.16:.26
    h.target=h.target.map((x,k)=>x+amplitud*(reposo[k]-x))
  }
  suavizarBrazos(planes,fps)
  const intencion={accion,intensidad,giro:rumbo,pasosPorTramo:pasos,intervalo,
    referencia:ref?{fuente:ref.fuente,paso:ref.paso,ciclo:ref.ciclo,canales:ref.gestos?9:3}:null}
  if(ritmo)intencion.longitudes=ritmo.slice(1,-1).map(x=>x*paso*scale)
  if(subir)intencion.escaleras={altura:escalon*scale,fondo:paso*scale,numero:2*fin}
  Object.assign(direccion,intencion)
  plan.apoyos=apoyosDe(rig,planes)
  plan.paso=paso*scale
  return {carga,contacto,silla,accion,rig,planes,A,B,fps,long,plan,intensidad}
}
