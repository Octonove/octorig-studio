// SPDX-License-Identifier: MIT
import {validate,normalized} from './scene.js'

// Andén al amanecer con marquesina, indicador de vía y dos líneas de seguridad.
// Los postes son también los volúmenes rígidos que recibe el solucionador.
export const postes=[-1,1].map((s,i)=>({id:'poste'+i,min:[s*.89-.06,0,.54],max:[s*.89+.06,1.08,.66]}))
export const anchos=postes.map((o,i)=>({...o,min:[(i?2:-2)-.06,0,.54],max:[(i?2:-2)+.06,1.08,.66]}))
export function estacion(file,voice,report,{title='Andén 20',general=false,obstaculos=report.movimiento.colisiones?.obstaculos??(report.rig.cabeza?anchos:postes)}={}){
  const q=report.rig.cabeza
  const {fps,frames,inicioVoz,finVoz}=report.tiempo,h=report.rig.height
  const raiz=report.movimiento.raiz,objetos=[{id:'viajero',type:'glb',file,clip:'actuacion',position:[0,0,0]}]
  const azul='#10282e',pizarra='#24434b',bronce='#bd8044',oro='#ffce86',aqua='#aeede1'
  const material=(color,glow=0)=>({color,roughness:.46,metalness:color===bronce?.67:.12,emissive:glow?color:'#000000',glow})
  function pieza(type,position,params,color,l=0,rotation=[0,0,0]){
    objetos.push({id:'pieza'+objetos.length,type,position,params,material:material(color,l),rotation})
  }
  const caja=(x,y,z,width,height,depth,c,l=0,rot=0)=>pieza('box',[x,y,z],{width,height,depth},c,l,[0,0,rot])
  const cilindro=(x,y,z,radius,height,c,l=0)=>pieza('cylinder',[x,y,z],{radius,height,segments:64},c,l,[90,0,0])
  caja(0,-.061,0,18,.12,18,'#333d3e')
  caja(0,2.4,-5.7,21,6,.22,'#3c536c',.19)
  // Sol entre cornisas. La línea del tren queda baja para dejar aire a las miradas.
  caja(0,.63,-5.56,21,1.26,.08,'#cd784d',.46)
  cilindro(-2.12,1.25,-5.36,.49,.048,'#ffda99',1.64)
  for(const s of [-1,1]){
    for(let i=0;i<14;i++){
      const a=i*Math.PI/28+Math.PI/56
      caja(s*2.35*Math.sin(a),.59+2.35*Math.cos(a),-1.715,.28,.085,.12,bronce,0,-s*a*180/Math.PI)
      if(i%2===1)caja(s*2.23*Math.sin(a),.59+2.23*Math.cos(a),-1.69,.041,.046,.048,oro,1.6)
    }
  }
  for(let i=0;i<13;i++){
    const x=(i-6)*.9,b=.42+(.4+.37*Math.sin(1.7*i))
    caja(x,b/2,-5,.87,b,.56,i%3?azul:pizarra)
    for(let k=0;k<3;k++)caja(x-.27+k*.26,b-.16,-4.71,.095,.075,.025,(k+i)%2?oro:aqua,.92)
  }
  for(const y of [.57,.64,2.65])caja(0,y,-1.7,9,.022,.028,bronce)
  for(const s of [-1,1])for(const x of [1.07,2.44]){
    caja(s*x,2.63,-1.19,.018,.77,.018,bronce)
    caja(s*x,2.26,-1.19,.235,.051,.23,azul)
    caja(s*x,2.12,-1.19,.165,.247,.165,oro,2.4)
    caja(s*x,1.98,-1.19,.22,.043,.22,bronce)
  }
  for(const s of [-1,1]){
    caja(s*.75,.0004,0,.018,.002,12,bronce)
    caja(s*.79,.0004,0,.009,.002,12,oro,.54)
    caja(s*1.61,.0003,0,.032,.002,12,aqua,.28)
    caja(s*2.7,.26,-1.68,3.98,.52,.24,azul)
    caja(s*2.7,.525,-1.665,4,.038,.265,bronce)
    for(let j=0;j<3;j++){
      const x=s*(1.08+.91*j)
      caja(x,1.7,-1.8,.081,3.4,.11,pizarra)
      caja(x,1.7,-1.735,.017,3.4,.022,bronce)
    }
    for(const z of [-1.6,.2,2.4]){
      const x=s*(q?4.7:2.36)
      caja(x,1.52,z,.25,3.04,.26,azul)
      caja(x,1.57,z+.14,.042,2.6,.01,oro,1.6)
      caja(s*1.93,2.58,z,.1,1.49,.12,bronce,0,s*-48)
      caja(s*1.51,2.91,z,1.95,.11,.14,azul)
    }
    for(let i=0;i<3;i++){
      const z=1.98-i*.89
      caja(s*(q?3.4:1.26),.205,z,.44,.41,.8,azul)
      caja(s*(q?3.4:1.26),.437,z,.48,.054,.82,bronce)
    }
  }
  for(const {min,max} of obstaculos){
    const c=min.map((x,i)=>(x+max[i])/2),t=max.map((x,i)=>x-min[i])
    caja(...c,...t,azul)
    caja(c[0],max[1]-.06,max[2]+.002,t[0]*.78,.036,.006,aqua,1.2)
  }
  for(let z=-2.7;z<4;z+=.78)caja(0,.0001,z,8,.001,.005,'#0e2230')
  caja(0,3.08,.1,9,.14,7,azul)
  caja(0,1.91,-1.94,9,.038,.044,pizarra)
  caja(0,2.85,-1.84,9,.17,.14,azul)
  const x=1.71,y=2.03
  caja(x,2.55,-1.48,.038,.68,.045,bronce)
  cilindro(x,y,-1.42,.385,.106,azul)
  cilindro(x,y,-1.354,.365,.036,bronce)
  cilindro(x,y,-1.329,.331,.033,'#f3d9ae',.48)
  for(let i=0;i<12;i++){
    const rad=Math.PI*i/6
    caja(x+Math.sin(rad)*.279,y+Math.cos(rad)*.279,-1.303,.017,i%3?.04:.071,.012,azul,0,-30*i)
  }
  caja(x+.053,y+.088,-1.29,.022,.23,.012,azul,0,-31)
  caja(x-.101,y+.061,-1.283,.017,.273,.014,azul,0,59)
  cilindro(x,y,-1.26,.028,.027,bronce)
  objetos.push({id:'clave',type:'sun',position:[-3.4,3.8,4.4],color:'#ffeacf',shadow:true,intensity:3.49},
    {id:'cielo',type:'sun',position:[3.8,1.8,2],color:'#b8e4ff',intensity:1.75},
    {id:'borde',type:'sun',position:[-2.5,2.1,-4],color:'#ffca85',intensity:4.22})
  const keys=[],an=report.cara?.anatomy
  const ys=an?[...an.eyes,...an.mouths].map(o=>o.center[1]):[]
  const cy=ys.length?Math.min(h*.91,Math.max(h*.74,(Math.min(...ys)+Math.max(...ys))/2)):h*.855
  const z=f=>raiz[Math.min(frames-1,f)][2]-raiz[0][2]
  const key=(frame,position,target,fov)=>{
    for(const [channel,value] of Object.entries({position,target,fov}))keys.push({id:'camera',frame,channel,value,ease:'smooth'})
  }
  const fov=2*Math.atan(h*(q ? .71:.603)/4.15)*180/Math.PI
  // Segunda cámara continua de tres cuartos. Los postes quedan a los lados.
  if(general){
    for(const f of [0,24,inicioVoz-1,finVoz,finVoz+24,frames-1]){
      const a=q?-.989+.18*f/frames:.393+.21*f/frames
      const d=q?4.22:4.01
      key(f,[d*Math.sin(a),h*(q?.83:.61),d*Math.cos(a)+z(f)],[0,h*.504,z(f)],fov)
    }
  }else{
  key(0,q?[-3.25,h*.96,3.55]:[-1.42,1.29,4.14],[0,h*.504,0],fov)
  key(29,q?[-3.26,h*.87,z(29)+3.19]:[-.56,1.17,z(29)+4.11],[0,h*.5,z(29)],fov)
  for(const f of [inicioVoz-1,finVoz]){
    if(q){
      const cr=report.ventanas?.craneo
      const profundidad=z(f)+(cr?.centro[2]??q.centro[2])
      const ang=(cr?.giro??0)*.92+(f<finVoz?-.09:.09),cx=cr?.centro[0]??0
      const objetivo=ys.length?(Math.max(...ys)+Math.min(...ys))*.5:q.centro[1]
      const campo=ys.length?Math.max(.39*h,Math.min(.6*h,(Math.max(...ys)-Math.min(...ys))*3.8)):.58*h
      key(f,[cx+Math.sin(ang)*2.55,objetivo+.065,profundidad+Math.cos(ang)*2.55],[cx,objetivo+.01,profundidad],2*Math.atan(campo/4.48)*180/Math.PI)
    }
    else key(f,[f<finVoz?-.09:.09,cy+.045,z(f)+2.57],[0,cy-.025,z(f)],Math.max(10.3,Math.min(22,2*Math.atan((h-cy+.064)/2.44)*180/Math.PI)))
  }
  key(finVoz+18,q?[2.9,h*.85,z(finVoz+18)+3.45]:[.75,1.09,z(finVoz+18)+4.16],[0,h*.50,z(finVoz+18)],fov)
  key(frames-1,q?[3.25,h*.88,z(frames-1)+3.42]:[1.92,1.31,z(frames-1)+3.92],[0,h*.5,z(frames-1)],fov)
  }
  return validate({format:'octoluz/1',title,fps,frames,voice,
    camera:{position:keys[0].value,target:keys[1].value,fov},keys,
    world:{color:'#3b5664',exposure:1.01,env:.75,fog:.019,tone:'ACES',bloom:.067},
    objects:objetos.map(normalized)})
}
