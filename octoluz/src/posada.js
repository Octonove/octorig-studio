// SPDX-License-Identifier: MIT
import {luces,mundo} from './taberna.js'
import {validate,normalized} from './scene.js'
export function planificar(orco, invitados, fondo,voice,frames){
 const keys=[], [a,b]=invitados
 if(a.perfil!=='bipedo'||b.perfil!=='cuadrupedo'||orco.habla!==65||a.habla!==220||b.habla!==320||frames<400)
   throw Error('Esta puesta en escena requiere el reparto y turnos de Con intereses')
 const situar=({file,marca,foco},id,x,z,giro)=>{
  const c=Math.cos(giro*Math.PI/180),s=Math.sin(giro*Math.PI/180)
  function mundo([u,v,w]){
   u-=marca[0];w-=marca[2]
   return [x+u*c+w*s,v-marca[1],z-u*s+w*c]
  }
  return {actor:{type:'glb',file,id,position:mundo([0,0,0]),rotation:[0,giro,0],clip:'actuacion'},cara:mundo(foco)}
 }
 const caballera=situar(a,'guardia',.82,3.38,194), lobo=situar(b,'norte',-.90,3.57,161)
 function plano(frame,position,target,fov){
  for(const [channel,value] of Object.entries({position,target,fov}))keys.push({id:'camera',channel,frame,value,ease:'linear'})
 }
 plano(0,[.18,1.04,3.28],[.01,1.105,-2.61],28)
 plano(29,[.24,.94,3.38],[.05,.99,-.24],40.2)
 plano(41,[.25,.97,3.37],[.06,1.017,-.04],41.5)
 plano(42,[-.64,1.68,1.96],[.137,1.797,.16],18.7)
 plano(124,[-.335,1.73,1.66],[.135,1.838,.19],17.7)
 plano(125,[1.52,1.54,2.35],[-.038,1.62,.29],23)
 plano(167,[1.32,1.52,2.12],[-.03,1.66,.25],22)
 plano(168,[.19,1.78,1.64],[.074,1.827,.19],17.7)
 plano(186,[.17,1.81,1.5],[.058,1.841,.18],16.8)
 plano(187,[-3.63,1.49,.08],[.02,1.04,2.085],40.8)
 plano(228,[-3.39,1.37,.17],[.06,1.02,2.085],42.4)
 const [x,y,z]=caballera.cara,[u,v,w]=lobo.cara
 plano(229,[x-.57,y-.045,z-1.42],[x-.11,y-.01,z],19.5)
 plano(291,[x-.31,y+.01,z-1.13],[x-.08,y+.01,z],19.8)
 plano(292,[.07,.75,.91],[u,.61,w+.33],34.7)
 plano(319,[.03,.71,1.03],[u,.61,w+.33],34.4)
 plano(320,[u+.70,v+.075,w-1.26],[u+.09,v+.003,w],22.7)
 plano(392,[u+.44,v+.045,w-1.09],[u+.075,v+.034,w],22.4)
 plano(393,[-.5,1.64,1.96],[.095,1.79,.16],20)
 plano(frames-1,[-.42,1.65,1.82],[.084,1.776,.16],19)
 const luz=(id,position,color,intensity)=>({type:'point',id,position,color,intensity})
 return validate({title:'Con intereses',format:'octoluz/1',fps:24,frames,voice,world:{...mundo,exposure:.98},
 camera:{position:keys[0].value,target:keys[1].value,fov:keys[2].value},keys,
 objects:[{id:'taberna',type:'glb',file:fondo},{id:'veterano',type:'glb',file:orco.file,clip:'taberna'},caballera.actor,lobo.actor,
 ...luces(),luz('contraluz',[.41,2.5,5.23],'#72bcff',13.5),luz('cuenta',[2.57,2.42,1.33],'#ffbb7a',6.9),
 luz('mirada',[-1.95,1.724,1.65],'#ffbc82',5.3),luz('hielo',[-2.65,1.678,4.85],'#88caff',6)].map(normalized)})
}
