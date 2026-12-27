// SPDX-License-Identifier: MIT
// Reconstrucción paramétrica a partir de las dos copias del borde de corte.
// Las paredes comparten posiciones, pesos de piel y deltas con los labios.
import {corona,denticion} from './face-reconstruct.js'
import {suave} from './face-voice.js'
const mezclar=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
export function reconstruir({bordes,contacto,unidad,ancho,perfil,rejilla,anadir,volumen,etiquetar}){
  const u=q=>q.map(v=>v*unidad)
  const {arco,dental,separarArcadas}=contacto
  const capas=perfil.exposedTeeth||perfil.mode==='beard'
  const alto=(perfil.eye[1]-perfil.mouth[1])/unidad
  const profundidad=Math.min(25,Math.max(14,.29*alto+6))*(capas?.69:1)
  const lengua=profundidad*.6
  const boca={profundidad:profundidad*unidad,secciones:bordes.length,arcadas:0,esmalteOriginal:!!perfil.exposedTeeth}
  // El perfil se estrecha al llegar a los extremos y forma un fondo cóncavo.
  // El primer y último anillo coinciden exactamente con el corte.
  etiquetar(8)
  for(const par of bordes){
    rejilla(1,16,(s,t)=>{
      const {q,piel,alto,bajo}=par[s]
      const x=q[0],radio=suave(ancho+.8,ancho*.5,Math.abs(x))
      const a=2*t-1,peso=radio*(1-Math.abs(a)**4)
      const z=q[2]-profundidad*peso
      const y=q[1]+a*peso*(a>0?8:9)
      const d=[]
      for(let k=0;k<11;k++)if(alto[k]||bajo[k])d[k]=mezclar(bajo[k]??[0,0,0],alto[k]??[0,0,0],t)
      const fondo=mezclar([.006,.001,.002],[.078,.011,.014],Math.abs(a)**5)
      const color=mezclar(fondo,[.097,.018,.021],suave(.25,.03,Math.abs(t-.82))*.38)
      etiquetar(t>.65&&t<.96?12:8)
      anadir([x,y,z],[0,-a,1],color,d,piel)
    })
  }
  const fila=x=>{
    const v=arco(x,2.4)
    return [v.reduce((n,q)=>n+q.y,0)/v.length,Math.max(...v.map(q=>q.z))]
  }
  const base=fila(0)
  const apertura=Math.max(6,Math.min(11,alto*.15))*(perfil.regions.mouth.excursion??1)
  // Los dientes pintados se comprimen en la malla original. Una segunda
  // dentadura en ese caso sobresaldría entre las capas de la sonrisa.
  if(perfil.teeth&&!capas){
    boca.arcadas=2
    const forma=denticion(fila)
    boca.anatomia={sagita:forma.sagita,clases:[...new Set(forma.piezas.map(p=>p.tipo))],piezas:16}
    for(const piezaArco of forma.piezas){
      const {x,y,z,indice:j,ancho:anchoPieza}=piezaArco
      const inferior={c:[x,y-4,z-4.9],r:[anchoPieza*.466,2.73+(j===2?.35:0),1.46+.085*j],d:[]}
      const superior={c:[x,y+1.86,z-3.2],r:[anchoPieza*.48,3.78+[.18,-.21,.23,-.27][j],1.53+.082*j],d:[]}
      inferior.d[0]=u([0,-apertura,-1.2])
      superior.d[0]=u([0,.57,0])
      inferior.d[1]=u([0,1.1,-.28])
      separarArcadas(superior,inferior)
      for(const pieza of [superior,inferior]){
        const {c,r,d}=pieza
        const signo=pieza===superior?1:-1
        dental(c,r,d,signo)
        etiquetar(7)
        corona(rejilla,anadir,c,r,d,signo,piezaArco)
        etiquetar(14)
        volumen([x,c[1]+signo*(r[1]+.62),c[2]-.88],[2.5,1.58,1.43],[.122,.023,.022],.57,d)
      }
    }
  }
  // Lengua ancha y móvil, contenida debajo del paladar. Se retira cuando
  // aumenta el sellado y sigue la mandíbula durante la apertura.
  etiquetar(13)
  const d=[]
  d[0]=u([0,-apertura*.81,-1.4])
  d[1]=u([0,-1.5,-1.2])
  d[5]=u([0,4.2,1.15])
  const centro=[0,base[0]-5.5,base[1]-lengua-2],radio=[13.2,4.25,profundidad*.26]
  centro[2]=Math.min(centro[2],contacto.envolvente(centro,radio)-radio[2]-1.5)
  volumen(centro,radio,[.154,.025,.037],.9,d)
  etiquetar(0)
  return boca
}
