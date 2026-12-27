// SPDX-License-Identifier: MIT
// Terraza del observatorio. Coordenadas en metros, Y vertical.
export function meteorito(f,centro,segundo=false){
 const t=(f-centro)/24
 return segundo?[1+16*t,6.6-3.1*t,-13]:[.4+16*t,5.25-3.2*t,-12]
}
export function observatorio({caja,disco,pieza,pista,grupo,crear,turnos,frames}){
 const laton='#ce8842',tinta='#112438',alba='#ffecc2',luz='#febe69',verde='#226474'
 const poste=(x,y,z,r,h,c,l=0)=>pieza('cylinder',[x,y,z],{radius:r,height:h,segments:24},c,l)
 const bola=(x,y,z,r,c,l=0,g)=>pieza('sphere',[x,y,z],{radius:r,segments:16},c,l,[0,0,0],g)
 const aro=(x,y,z,r,t,c,l=0,p=0)=>pieza('torus',[x,y,z],{radius:r,tube:t,segments:64},c,l,[90-p,0,0])
 caja(0,-.17,.54,18,.32,9,tinta)
 for(let i=0;i<17;i++)caja((i-8)*.672,-.01,.57,.667,.02,8.94,i%2?'#294355':'#213949')
 for(const r of [2.91,3.04,3.84])aro(0,-.006,.42,r,.014,laton,.15,90)
 for(let i=0;i<32;i++){
   const a=i*Math.PI/16
   caja(3.43*Math.sin(a),.002,.42+3.43*Math.cos(a),.018,.003,i%4?.18:.61,laton,.09,undefined,0)
 }
 for(const s of [-1,1]){
   for(let j=0;j<5;j++){
     const x=3.73*s,z=1.65-j*1.22
     poste(x,.37,z,.048,.74,laton)
     poste(x,.65,z,.125,.11,tinta)
     poste(x,.81,z,.098,.21,alba,2.4)
     poste(x,.94,z,.136,.05,laton)
     bola(x,.99,z,.061,luz,.5)
   }
   for(const y of [.24,.49])caja(s*3.73,y,-.8,.038,.034,4.88,laton)
   const x=s*4.74
   poste(x,1.58,-3.4,.225,3.16,tinta)
   for(const y of [.28,2.93,3.04,3.18])poste(x,y,-3.4,.291,.058,laton)
   bola(x,3.71,-3.4,.31,alba,1.15)
   aro(x,3.71,-3.4,.61,.039,laton,.21)
   aro(x,3.71,-3.4,.71,.023,laton,.1,65)
 }
 for(const y of [.24,.48,.73])caja(0,y,-3.34,9.52,.033,.036,laton)
 for(let i=-6;i<=6;i++)poste(i*.731,.393,-3.34,.027,.79,tinta)
 // Costa a contraluz y dos cúpulas de observación.
 for(let k=0;k<2;k++){
   const l=[[-34,-7],[34,-7]]
   for(let i=23;i>=-23;i--)l.push([1.37*i,.57+.61*Math.sin(i*.68+k)+.44*Math.sin(i*1.95+k)+Math.abs(i)*.07])
   pieza('extrude',[0,-2.83-k*.61,-20+k*5],{profile:l,depth:.17},k?'#143144':'#3e4863',.21)
 }
 for(let i=0;i<2;i++){
   const x=i?-7.22:7.89,z=i?-10.42:-12.04,r=i?1.32:1.75,h=i?1.5:2.41
   poste(x,h/2-1,z,r,h+2,'#416478')
   bola(x,h,z,r,verde,.18)
   for(const y of [h-.32,h,h+.1])poste(x,y,z,r+.046,.08,laton)
   for(let j=-3;j<=3;j++)caja(x+r*Math.sin(j*.36),h-.71,z+r*Math.cos(j*.36),.12,.41,.13,luz,1.7)
   caja(x,h+r*.5,z+r*.88,.12,r,.31,tinta)
   pieza('cylinder',[x+.27,h+1.07*r,z+.36],{radius:.17,height:r*1.85,segments:18},laton,.12,[19,0,-38])
 }
 disco(-4.37,5.67,-22,1.34,'#ffe9c3',2.24)
 disco(-3.92,5.97,-21.89,1.19,'#193550',.47)
 for(let i=0;i<41;i++){
   const x=14.1*Math.sin(i*17.27),y=1.85+7.57*Math.abs(Math.sin(i*93.34))
   if(Math.hypot(x+4.37,y-5.67)<1.56)continue
   disco(x,y,-21,.01+.008*(i%4),i%3?alba:'#92dbff',2.25)
 }
 for(const j of [0,1]){
   const g=grupo('fugaz'+j),centro=j?turnos[3].fin+17:turnos[2].habla-1
   for(let k=0;k<10;k++)bola(-.17*k,.035*k,0,.084-.005*k,k<5?alba:'#7fe6fa',4-.27*k,g)
   for(const f of [0,centro-29,centro+29,frames-1]){
     if(f<0||f>=frames)continue
     pista(g,'position',f,meteorito(Math.max(centro-29,Math.min(centro+29,f)),centro,!!j),'linear')
   }
 }
}
