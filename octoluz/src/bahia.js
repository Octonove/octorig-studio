// SPDX-License-Identifier: MIT
// Dársena al amanecer. Todos los elementos son objetos de la escena.
export function bahia({regata=false,marea=false,vigilia=false,caja,disco,pieza,pista,grupo,crear,turnos,frames}){
 const mar=regata?'#07869a':marea?'#0c6976':vigilia?'#092f54':'#104c67',hueso='#f5dfb6',teja='#b94432',luz='#ffcc78',azul='#173044',laton='#d28e4b'
 const extr=(x,y,z,profile,depth,c,l=0,id)=>pieza('extrude',[x,y,z],{profile,depth},c,l,[0,0,0],id)
 const cil=(x,y,z,radius,height,c,l=0,id)=>pieza('cylinder',[x,y,z],{radius,height,segments:40},c,l,[0,0,0],id)
 // Tarima, defensas y amarres.
 caja(0,-.17,1.3,12,.31,8.6,azul)
 for(let i=0;i<27;i++)caja(0,-.018,-2.62+.31*i,11.86,.035,.306,['#80513c','#915f43','#774934','#976948'][i%4])
 for(const lado of [-1,1]){
   for(let j=0;j<4;j++){
     const x=lado*(3.52+j*.76)
     cil(x,.332,-2.21,.102,.68,azul)
     cil(x,.63,-2.21,.109,.094,laton)
     cil(x,.721,-2.21,.063,.097,luz,2.1)
     if(j<3)caja(x+.38*lado,.5,-2.21,.76,.032,.066,hueso)
   }
   for(const z of [-1.4,1.34,4]){
     const x=lado*3.93
     cil(x,.117,z,.143,.24,mar)
     cil(x,.248,z,.184,.044,laton)
     pieza('torus',[x,.033,z],{radius:.245,tube:.023,segments:32},hueso,0,[90,0,0])
   }
 }
 // Agua con crestas de perfil fino y bandas de profundidad en el cabo.
 caja(0,-.54,-21,115,.14,42,mar)
 for(let j=0;j<23;j++){
   const x=Math.sin(6.88*j)*9.1,z=-3.6-(j*3.7)%9.8
   caja(x,-.462,z,.64+(j%5)*.443,.015,.05,j%4?'#5dabae':luz,.38)
 }
 for(let i=0;i<3;i++){
   const perfil=[[-35,-2],[35,-2]]
   for(let k=17;k>=-17;k--)perfil.push([k*2,.4+Math.abs(k)*.13+.56*Math.sin(k*1.72+i*3)+.49*Math.sin(k*.78+i*2)-.33*i])
   extr(0,0,-29+i*5,perfil,.2,(vigilia?['#544c77','#34446c','#172d4b']:['#9a8195','#595b7a','#284862'])[i],vigilia?.055:.19)
 }
 if(vigilia){
   disco(5.5,5.4,-23,1.31,'#fee6ba',2.45)
   for(let j=0;j<28;j++){
     const x=-17+((j*11.37)%34),y=2.65+((j*3.23)%6.8)
     if(Math.hypot(x-5.5,y-5.4)>1.64)disco(x,y,-22,.016+.022*(j%3),'#bfdfff',1.9)
   }
   for(let j=0;j<12;j++){
     const x=1.86+.68*Math.sin(j*3.71),z=-3.9-.83*j
     caja(x,-.455,z,.24+.075*(j%5),.016,.047,'#ffe5be',.67)
   }
   // Balizas de amarre y luz rasante sobre el borde de la tarima.
   for(const lado of [-1,1]){
     for(let j=0;j<3;j++){
       const x=lado*(3.25+j*.68)
       cil(x,.84,-1.69,.035,1.71,azul)
       cil(x,1.69,-1.69,.078,.164,luz,3.8)
       cil(x,1.79,-1.69,.104,.04,laton)
     }
     crear({id:lado<0?'babor':'estribor',type:'point',position:[3.35*lado,1.69,-1.55],color:'#ffc589',intensity:3})
   }
 }else disco(regata?3.9:6.5,regata?5.4:4.7,-23,regata?1.38:1.79,'#ffb96a',1.72)
 for(let j=0;j<7;j++){
    const x=-13.6+3.51*j,y=(vigilia?3.5:4.94)+.64*Math.cos(j*2.7)
    extr(x,y,-17.2,[[-1.88,0],[-.79,.138],[.17,.094],[.68,.22],[1.35,.055],[1.99,0]],.02,vigilia?'#877193':'#fbcca8',vigilia?.15:.52)
 }
 // El faro está sobre un espigón de roca. La luz gira con su óptica.
 const x=-5.85,z=-7.55
 extr(x,-.56,z-.32,[[-4,0],[3,0],[2.5,.38],[.73,.78],[-.4,.91],[-1.9,.65]],1.37,'#253d4c')
 const torre=(h,r,a,c,b=r)=>pieza('lathe',[x,h,z],{profile:[[0,0],[r,0],[b,a],[0,a]],segments:38},c)
 torre(.18,.79,1.05,hueso,.676)
 torre(1.23,.676,.68,teja,.604)
 torre(1.91,.604,.83,hueso,.514)
 torre(2.74,.72,.14,azul)
 cil(x,3.21,z,.417,.64,'#ffd57b',1.45)
 for(let k=0;k<8;k++)cil(x+.442*Math.sin(Math.PI*k/4),3.21,z+.442*Math.cos(Math.PI*k/4),.026,.67,azul)
 torre(3.54,.636,.336,teja,.066)
 cil(x,4.02,z,.024,.33,laton)
 for(const h of [.67,1.53,2.25])caja(x,h,z+.787-.102*h,.173,.27,.078,azul)
 const optica=grupo('optica',[x,3.21,z])
 pieza('sphere',[0,0,.49],{radius:.117,segments:16},luz,7,[0,0,0],optica)
 for(let k=0;k<=4;k++)pista(optica,'rotation',Math.round(k*(frames-1)/4),[0,-50+175*k,0],'linear')
 // Casitas escalonadas en la orilla opuesta.
 for(let j=0;j<5;j++){
   const x=6.9+1.54*j,h=1.5+(j%3)*.355,z=-10-.28*(j%2)
   caja(x,h/2-.53,z,1.51,h,2,[hueso,'#bd794f','#8cabb1'][j%3])
   extr(x,h-.54,z,[[-.86,0],[.86,0],[0,.66]],2.16,teja)
   for(const s of [-1,1])caja(x+.37*s,h-1.08,z+1.01,.22,.35,.05,luz,1.7)
 }
 // El velero bordea el faro. La aparición de la vela se rige por el diálogo.
 const barco=grupo('regreso')
 extr(0,0,0,[[-1.74,.33],[1.9,.38],[1.26,-.04],[-1.44,-.04]],.71,azul,0,barco)
 caja(0,.35,.39,3.58,.075,.08,teja,0,barco)
 cil(-.16,1.71,0,.034,2.78,laton,0,barco)
 extr(0,.52,0,[[-1.61,.12],[-.23,.04],[-.23,2.41]],.055,hueso,.34,barco)
 extr(0,.52,0,[[-.066,.03],[1.58,.27],[.98,.91],[.59,1.5],[-.066,2.28]],.049,'#ff994a',.28,barco)
 extr(-.14,3.04,0,[[0,0],[0,.27],[.62,.09]],.03,teja,.19,barco)
 for(let k=-2;k<=2;k++)disco(k*.394,.192,.4,.055,luz,2,barco)
 for(let f=0;f<=frames;f+=4){
    const t=Math.min(1,f/(frames-1)),u=f/24
    pista(barco,'position',f,[-12+16*t,-.426+.041*Math.sin(u*2.32),-10.9+4*t],'linear')
    pista(barco,'rotation',f,[0,3*Math.sin(u),2.1*Math.sin(u*1.68)],'linear')
 }
 if(regata){
    // Dos guirnaldas festivas. El viento mueve el perfil de las banderas.
    const paleta=['#ef4e36','#fff0be','#e9a926','#007581']
    for(const lado of [-1,1]){
      const x=lado*3.82,z=-2.56
      cil(x,1.94,z,.05,3.88,azul)
      cil(x,3.86,z,.082,.13,laton)
      for(let j=0;j<7;j++){
        const a=j/7,b=(j+1)/7
        const punto=t=>[x+lado*3.8*t,3.77-.8*Math.sin(t*Math.PI)-.2*t,z-6*t]
        const [u,v,w]=punto(a),[u1,v1,w1]=punto(b)
        const id=grupo('grimpola'+(lado<0?'B':'E')+j,[(u+u1)/2,(v+v1)/2,(w+w1)/2])
        caja(0,0,0,1.03,.013,.012,hueso,0,id)
        extr(0,0,0,[[-.23,0],[0,-.55],[.23,0]],.02,paleta[(j+1+lado)%4],.09,id)
        for(let f=0;f<frames;f+=12)pista(id,'rotation',f,[12+16*Math.sin(.11*f-1.6*j),58*lado,Math.atan2(v1-v,1.016)*57.3*lado])
      }
    }
    for(const [j,color] of ['#ad2a38','#12878a'].entries()){
      const id=grupo('velero'+j)
      extr(0,0,0,[[-1,.28],[1.22,.28],[.83,-.06],[-.81,-.06]],.52,azul,0,id)
      cil(0,1.24,0,.021,2.1,hueso,0,id)
      extr(0,.35,0,[[.05,.08],[1.02,.08],[.05,1.77]],.04,hueso,.2,id)
      extr(0,.35,0,[[-1.24,.11],[-.05,.03],[-.05,1.83],[-.8,1.04]],.04,color,.16,id)
      for(let f=0;f<frames;f+=8){
       const t=f/(frames-1)
       pista(id,'position',f,[-10+14*t-2.85*j,-.45+.03*Math.sin(f/8+j),-13+2*t-j*2.35],'linear')
       pista(id,'rotation',f,[0,8,2+2.7*Math.cos(j+f/12)],'linear')
      }
    }
 }
 if(marea){
   // La ola alcanza la boya antes de que asomen las aletas caudales.
   const boya=grupo('boya'),cola=grupo('aletas')
   const rojo='#e04828',lomo='#1a3e50',espuma='#cef5ef'
   cil(0,.17,0,.26,.38,rojo,0,boya)
   cil(0,.23,0,.263,.083,hueso,0,boya)
   cil(0,.53,0,.034,.42,azul,0,boya)
   cil(0,.78,0,.084,.144,'#ffb535',2,boya)
   pieza('lathe',[0,-.96,0],{profile:[[0,0],[.57,0],[.3,.7],[.27,1.02],[.45,1.29],[0,1.31]],segments:34},lomo,0,[0,0,0],cola)
   for(const lado of [-1,1]){
     const a=[[0,.13],[.38,.29],[.65,.35],[.93,.36],[1.21,.33],[1.42,.34],[1.72,.46],[1.58,.18],[1.4,.01],[1.16,-.16],[.73,-.37],[.33,-.55],[0,-.62]]
     const puntos=a.map(([x,y])=>[x*lado,y])
     extr(0,.32,0,lado===1?puntos.reverse():puntos,.16,lomo,0,cola)
   }
   const pico=turnos[3].habla
   for(let f=0;f<=frames;f+=2){
     const u=(f-pico)/24,t=f/24,k=Math.exp(-((u/.83)**2)),onda=.052*Math.sin(3*t)+.112*k*Math.sin(7*u)
     pista(boya,'position',f,[-1.77,-.471+onda,-5.75],'linear')
     pista(boya,'rotation',f,[4*Math.sin(3*t),0,9*Math.sin(2*t)+13*k],'linear')
     pista(cola,'position',f,[.69+.67*Math.tanh(u),-2.09+3.06*k,-7.31+.44*Math.tanh(u)],'linear')
     pista(cola,'rotation',f,[24*Math.tanh(2*u),-14,-12+20*Math.tanh(2*u)],'linear')
   }
   for(let j=0;j<12;j++){
     const x=Math.sin(3.85*j)*1.61,z=-6.66-.045*j
     const cresta=caja(.65+x,-.451,z,.22+(j%4)*.105,.019,.08,espuma,.24)
     for(const [f,v] of [[0,.01],[pico-22,.04],[pico+j,1],[pico+36,.05]])pista(cresta,'scale',f,[v,v,v])
   }
 }
 // Relleno frontal durante la intervención animal para revelar el hocico.
 crear({id:'marina',type:'sun',position:[.23,-.52,4.2],intensity:.52,color:'#ffe0c5'})
 for(const [f,v] of [[0,.5],[turnos[2].habla-7,.74],[turnos[2].habla+4,1.59],[turnos[3].fin-3,1.59],[frames-1,.54]])pista('marina','intensity',f,v)
}
