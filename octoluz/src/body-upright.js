// SPDX-License-Identifier: MIT
// Alternativa para ropa ancha y brazos casi verticales, sin hueco de axila.
// Secciones con cuantiles para omitir adornos y normalización por estatura.
export function erguido(p,h){
 const pts=[]
 for(let i=0;i<p.length;i+=3)pts.push([p[i]/h,p[i+1]/h,p[i+2]/h])
 const limitar=(v,a,b)=>Math.max(a,Math.min(v,b))
 function rango(a,d){
    const t=a.map(o=>o[d]).sort((a,b)=>a-b)
    const min=t[Math.floor(t.length*.04)],max=t[Math.floor(t.length*.96)]
    return {min,max,mid:(min+max)*.5}
 }
 function franja(a,y,r=.016){
   const b=a.filter(q=>Math.abs(q[1]-y)<r)
   return b.length>4?b:a.filter(q=>Math.abs(q[1]-y)<r*2.7)
 }
 const joints=[],regions={}
 const add=(name,parent,x,y,z)=>joints.push({name,parent,position:[x*h,y*h,z*h]})
 const tronco=pts.filter(o=>Math.abs(o[0])<.059)
 const z=y=>rango(franja(tronco,y),2).mid
 const perfil=Array.from({length:15},(_,j)=>{
   const y=.754+j*.008
   const banda=franja(pts,y,.007)
   return {y,ancho:rango(banda,0).max}
 })
 const sy=limitar((perfil.find((v,i)=>i>0&&v.ancho<.09)?.y??.846)-.037,.738,.828)
 if(![1,-1].every(s=>pts.some(a=>s*a[0]>.015&&a[1]<.04)))throw Error('Faltan dos apoyos')
 for(const [name,parent,y] of [['Hips',null,.519],['Spine','Hips',.598],['Spine1','Spine',.675],['Spine2','Spine1',sy-.039],['Neck','Spine2',sy+.034],['Head','Neck',sy+.071]])
   add(name,parent,0,y,z(y))
 for(const [lado,s] of [['Left',1],['Right',-1]]){
    const mitad=pts.filter(a=>a[0]*s>=0).map(([x,y,d])=>[x*s,y,d])
    const anchura=rango(franja(mitad,sy),0).max
    const sx=limitar(anchura-.032,.075,.132)
    const put=(n,p,x,y,d)=>add(lado+n,['Hips','Spine2'].includes(p)?p:lado+p,s*x,y,d)
    function extremo(y){
      const filas=franja(mitad,y,.021),xmax=rango(filas,0).max
      const x=limitar(xmax-.021,.113,.4)
      return [x,y,rango(filas.filter(a=>a[0]>=xmax-.045),2).mid]
    }
    const [ex,ey,ez]=extremo(sy-.166),[wx,wy,wz]=extremo(sy-.297)
    put('Shoulder','Spine2',sx*.4,sy+.008,z(sy))
    put('Arm','Shoulder',sx,sy,z(sy))
    put('ForeArm','Arm',ex,ey,ez);put('Hand','ForeArm',wx,wy,wz)
    for(const [j,n] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
      for(let k=1;k<=3;k++)put('Hand'+n+k,k===1?'Hand':'Hand'+n+(k-1),wx,wy-.032*k,wz+.013*(2-j))
    }
    for(const [n,p,y] of [['UpLeg','Hips',.46],['Leg','UpLeg',.266],['Foot','Leg',.072],['ToeBase','Foot',.032]]){
      const a=franja(mitad.filter(v=>v[0]<.16),y)
      const mid=rango(a,2)
      put(n,p,rango(a,0).mid,y,n==='ToeBase'?mid.min+.73*(mid.max-mid.min):mid.mid)
    }
    regions[lado]={shoulderX:sx,shoulderY:sy,elbowX:ex,elbowY:ey,wristX:wx,wristY:wy,horizontal:false,tipY:wy-.10,
      costado:[{x:sx*.81,y:sy},{x:ex-.031,y:ey},{x:wx-.033,y:wy}]}
 }
 if(!joints.every(j=>j.position.every(Number.isFinite)))throw Error('Secciones de bípedo insuficientes')
 return {joints,regions,palms:true,pose:'vertical',diagnostico:[{metodo:'franjas verticales',revisar:true}]}
}
