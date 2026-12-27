// SPDX-License-Identifier: MIT
import {validate,normalized} from './scene.js'
import {foco} from './reparto.js'
// Encajar personajes en la marca real de frenado. El giro conserva el punto de apoyo y rota también la marcha.
export function rodaje33(tomas,files,voice,plan,general=false){
 const {turnos,frames,fps}=plan,objetos=[],keys=[]
 const crear=o=>objetos.push(o)
 const clave=(id,channel,frame,value,ease='smooth')=>keys.push({id,channel,frame,value,ease})
 const focos=[]
 for(const [i,t] of turnos.entries()){
  const a=tomas[i],r=a.report,animal=r.perfil==='cuadrupedo'
  const alto=a.escala??(animal?(i===2?.71:.98):i===0?1:1.04)
  const giro=[9,-10,13,-11][i],s=Math.sin(giro*Math.PI/180),c=Math.cos(giro*Math.PI/180)
  const transformar=([x,y,z])=>[alto*(x*c+z*s),alto*y,alto*(-x*s+z*c)]
  const raiz=transformar(r.movimiento.raiz[48])
  const p=[t.x-raiz[0],0,t.z-raiz[2]]
  crear({type:'glb',file:files[i],clip:'viaje',id:'actor'+t.id,position:p,rotation:[0,giro,0],scale:[alto,alto,alto]})
  const origen=foco(a)??[0,r.rig.height*.9,r.movimiento.raiz[48][2]+.2]
  focos.push(transformar(origen).map((u,k)=>u+p[k]))
 }
 crear({type:'glb',id:'anden',file:'anden.glb'})
 crear({type:'glb',id:'expreso',file:'expreso.glb',position:[18,.02,-5.75]})
 const llegada=turnos[1].habla-26,salida=turnos[3].fin+26
 for(const [f,x] of [[0,18],[llegada,12],[llegada+47,4],[salida-38,-9],[salida,-11.2],[frames-1,-11.42]])clave('expreso','position',f,[x,.02,-5.75],'linear')
 // Fuentes de área próximas, con caída real por distancia.
 const luz=(id,position,color,intensity,type='point')=>crear({id,type,position,color,intensity})
 luz('seda',[-3.45,2.55,3.76],'#ffead2',48)
 luz('ambiente',[3.6,2.4,3.34],'#94cfff',31)
 luz('recorte',[.3,3.22,-1.7],'#ffe1ac',32)
 luz('contra',[-3,2.25,-1.62],'#75cfff',16)
 luz('ojos',[.35,1.85,3.72],'#ffe8cc',6.9)
 luz('paso',[0,1.32,-1.74],'#ffb25d',0)
 for(const [f,x,r]of [[llegada,4,0],[llegada+16,2.8,9],[llegada+26,.2,16],[llegada+39,-2,10],[llegada+50,-4,0]]){
   clave('paso','position',f,[x,1.3,-1.74]);clave('paso','intensity',f,r)
 }
 const planos=[]
 function plano(f,p,d,fov){
  planos.push({f,p,d,fov})
  for(const [channel,value] of Object.entries({position:p,target:d,fov}))clave('camera',channel,f,value,'linear')
 }
 const total=(f,z=0)=>plano(f,[1.23-2.46*f/frames,1.03,6.17+z*1.6],[0,1.42,z-.18],33.7)
 total(0,-.31)
 if(!general){
  total(32,-.05)
  // El contacto visual se conserva al cambiar de eje y se deja aire hacia donde mira el personaje.
  for(const [i,t] of turnos.entries()){
    const [x,y,z]=focos[i],lado=i%2?-1:1,animal=i>=2
    const corto=(f,g,ancho)=>{
     const h=(animal?(i===2?.51:.62):.552)*ancho,dx=(animal?.31:.565)*lado
     const aim=[x+lado*h*.20,y+(animal?.019:-.023),z]
     plano(f,[x+dx+g,y+(animal?.089:.046),z+2.01],aim,2*Math.atan(h/4.08)*180/Math.PI)
    }
    const a=i===0?33:t.habla-5,b=i===3?t.fin+6:turnos[i+1].habla-6
    if(i===0&&t.fin-t.habla>=12){
     plano(a,[1.36,1.29,3.12],[-.38,1.39,.06],26)
     plano(t.habla+6,[1.08,1.34,2.89],[-.41,1.46,.06],25)
     corto(t.habla+7,-.09,1.21)
    }else corto(a,-.08*lado,1.09)
    if(i===1&&t.fin-t.habla>46){
     corto(b-28,.08,1)
     plano(b-27,[-1.88,1.07,5.22],[.1,1.28,-.38],27)
     plano(b,[-1.64,1.11,5.39],[.1,1.27,-.28],27)
    }else corto(b,.1*lado,.962)
  }
  total(turnos[3].fin+7,.14)
 }
 total(frames-1,.8)
 return validate({title:'El último expreso',format:'octoluz/1',fps,frames,voice,
  world:{color:'#194061',exposure:.86,env:.54,fog:.034,tone:'ACES',bloom:.062},
  camera:{position:planos[0].p,target:planos[0].d,fov:planos[0].fov},keys,objects:objetos.map(normalized)})
}
