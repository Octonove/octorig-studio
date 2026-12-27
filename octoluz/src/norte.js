// SPDX-License-Identifier: MIT
// Estación de montaña, vía única, automotor de dos coches y reloj mecánico.
export function norte({caja,disco,pieza,pista,grupo,turnos,frames}){
 const noche='#10223c',pino='#0b3847',hielo='#a8d7e9',oro='#ffcd82',rojo='#a51e29',bronce='#c97e40'
 const perfil=(x,y,z,profile,color,l=0,depth=.085,parent)=>pieza('extrude',[x,y,z],{profile,depth},color,l,[0,0,0],parent)
 caja(0,-.17,1.3,18,.337,7.8,'#394d62')
 for(let j=0;j<21;j++)caja((j%3-1)*.52,-.001,-2.36+j*.36,17,.002,.354,['#36414a','#414854','#454b57'][j%3])
 for(const z of [-2.27,-2.16,2.77])caja(0,.001,z,17,.002,.043,bronce,.19)
 caja(0,-.49,-5,42,.13,5.9,'#122637')
 for(const z of [-3.32,-4.75])caja(0,-.38,z,36,.12,.08,bronce)
 // Siluetas de dos cordilleras, nieve y agujas sobre el collado.
 disco(6.13,3.54,-19,1.47,'#ffe9b7',1.45)
 for(let j=0;j<19;j++)disco(15*Math.sin(j*3.59),1.85+Math.abs(Math.sin(j*7.7))*6.22,-18,.016+.007*(j%3),hielo,2)
 for(let j=0;j<2;j++){
    const linea=[[-26,-4],[26,-4]]
    for(let i=12;i>=-12;i--)linea.push([2*i,.92+.49*Math.sin(i*1.14)+Math.sin(i*2.7+j)*.58+Math.abs(i)*.09])
    perfil(0,.4-.99*j,-16+4*j,linea,j?'#1a3551':'#59638a',.26)
 }
 for(let i=0;i<30;i++){
    const x=(i-14.5)*.81,z=-8.28+.86*Math.sin(i*3.1)
    const h=1.27+.66*(1+Math.sin(i*2.1))+.039*Math.abs(x)
    const rama=[[.43,0],[.22,.28],[.36,.27],[.18,.52],[.26,.49],[0,1],[-.26,.49],[-.18,.52],[-.36,.27],[-.22,.28],[-.43,0]]
    perfil(x,-.62,z,rama.map(([x,y])=>[x*h*.86,h*y]),i%3?pino:noche,.07)
 }
 for(const s of [-1,1]){
    for(const z of [-1.88,2.95]){
      const x=4.27*s
      caja(x,1.8,z,.18,3.6,.19,pino)
      caja(x,.21,z,.39,.42,.41,noche)
      for(const y of [.44,2.55,3.38])caja(x,y,z,.265,.064,.272,bronce)
      caja(x*.864,2.92,z,1.54,.088,.15,bronce,0,undefined,41*s)
    }
    for(const x of [1.73,3.39]){
      caja(s*x,3.17,-1.62,.02,.67,.02,bronce)
      caja(s*x,2.78,-1.62,.37,.09,.26,pino)
      caja(s*x,2.62,-1.62,.21,.23,.21,oro,2.3)
      caja(s*x,2.48,-1.62,.31,.06,.26,bronce)
    }
 }
 for(const z of [-1.89,2.95]){
    caja(0,3.57,z,12,.23,.37,pino)
    caja(0,3.45,z+.02,12,.04,.39,bronce)
 }
 caja(0,2.99,-1.75,.044,1,.05,bronce)
 for(const [j,c] of [noche,bronce,noche,oro].entries())disco(0,2.38,-1.74+.05*j,.445-j*.026,c,j===3?.61:0)
 for(let j=0;j<12;j++){
    const a=j*Math.PI/6
    caja(.304*Math.sin(a),2.38+.304*Math.cos(a),-1.54,.022,j%3?.04:.095,.02,pino,0,undefined,-30*j)
 }
 caja(-.072,2.314,-1.512,.032,.205,.013,noche,0,undefined,-46)
 caja(.075,2.51,-1.506,.024,.319,.013,noche,0,undefined,-30)
 grupo('minutero',[0,2.38,-1.485]);caja(0,.106,0,.013,.342,.022,rojo,0,'minutero')
 pista('minutero','rotation',0,[0,0,-103],'linear')
 pista('minutero','rotation',frames-1,[0,0,-103-(frames-1)/4],'linear')
 disco(0,2.38,-1.46,.032,bronce)
 const tren=grupo('aurora')
 for(const lado of [-1,1]){
    const x=lado*3.82
    const carro=[[-3.72,-.03],[3.72,-.03],[3.72,1.69],[3.59,1.87],[3.34,1.99],[-3.34,1.99],[-3.59,1.87],[-3.72,1.69]]
    perfil(x,.11,-.94,carro,rojo,0,1.87,tren)
    caja(x,1.97,0,7.21,.17,1.94,pino,0,tren)
    caja(x,1.34,.969,7.41,.915,.067,'#ddc69b',0,tren)
    for(const y of [.39,.69,1.83])caja(x,y,.99,7.44,.038,.045,bronce,0,tren)
    for(let k=-3;k<=3;k++){
      const u=x+k*.968
      caja(u,1.34,1.02,.779,.713,.067,noche,0,tren)
      caja(u,1.34,1.063,.672,.61,.038,k%2?oro:'#ffa352',k%2?.83:.55,tren)
      caja(u,1.51,1.091,.672,.033,.027,bronce,0,tren)
    }
    for(const k of [-2.67,-1.92,1.92,2.67]){
      disco(x+k,-.032,.841,.304,noche,0,tren)
      disco(x+k,-.032,.89,.152,bronce,0,tren)
    }
    disco(x+lado*3.47,.54,1.031,.109,oro,3,tren)
 }
 const llegada=turnos[2].habla-42,parada=turnos[3].habla+16
 // Distancia restante cuadrática en tiempo, velocidad cero al llegar.
 for(let f=0;f<frames;f++){
   const u=Math.max(0,Math.min(1,(parada-f)/(parada-llegada)))
   pista(tren,'position',f,[-20*u*u,.015,-4.21],'linear')
 }
}
