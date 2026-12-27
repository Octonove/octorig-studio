// SPDX-License-Identifier: MIT
import {taberna,luces,mundo} from './taberna.js'
import {validate,normalized} from './scene.js'
import {putAsset} from './files.js'
export function escenaOrco(actor,voice,{fps,frames,fin,habla},exposure=mundo.exposure){
 const fondo=putAsset(taberna(),'taberna').file,keys=[]
 function plano(frame,position,target,fov){
  for(const [channel,value] of Object.entries({position,target,fov}))keys.push({id:'camera',channel,frame,value,ease:'linear'})
 }
 const corte=Math.round(habla+(fin-habla)*.424),ultimo=Math.round(habla+(fin-habla)*.73)
 plano(0,[.61,1.04,3.98],[.01,1.105,-2.61],27)
 plano(29,[.51,.94,4.48],[.05,1.034,-.24],31.2)
 plano(41,[.49,.97,4.55],[.06,1.064,-.04],31.4)
 plano(42,[-.64,1.68,1.96],[.137,1.797,.16],18.7)
 plano(corte,[-.335,1.73,1.66],[.135,1.838,.19],17.7)
 plano(corte+1,[1.52,1.54,2.35],[-.038,1.62,.29],23)
 plano(ultimo,[1.32,1.52,2.12],[-.03,1.66,.25],22)
 plano(ultimo+1,[.19,1.78,1.64],[.074,1.827,.19],17.7)
 plano(frames-1,[.17,1.81,1.5],[.058,1.851,.18],16.8)
 return validate({title:'La última cuenta',format:'octoluz/1',fps,frames,...voice&&{voice},world:{...mundo,exposure},
 camera:{position:keys[0].value,target:keys[1].value,fov:keys[2].value},keys,
 objects:[{id:'taberna',type:'glb',file:fondo},{id:'rival',type:'glb',file:actor,clip:'taberna'},...luces()].map(normalized)})
}
