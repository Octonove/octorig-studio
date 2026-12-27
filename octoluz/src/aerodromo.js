// SPDX-License-Identifier: MIT
// Plataforma de correo aéreo entre dos cordilleras. La aproximación responde al diálogo.
export function rutaGlobo(turnos,f){
  const t=Math.max(0,Math.min(1,(f-turnos[1].habla+35)/(turnos[3].fin-turnos[1].habla+52)))
  const v=1-(1-t)**2
  return [14.2-14.2*v,4.27-3.68*v+.09*Math.sin(f/37),-13+7*v]
}
export function aerodromo({caja,disco,pieza,pista,grupo,crear,turnos,frames}){
  const azul='#162739',tapiz='#106473',rojo='#ca3624',oro='#ffc373',nacar='#ffeacc',bronce='#af642c'
  const pared=(x,y,z,profile,color,l=0)=>pieza('extrude',[x,y,z],{profile,depth:.11},color,l)
  const torno=(x,y,z,profile,color,l=0,parent)=>pieza('lathe',[x,y,z],{profile,segments:40},color,l,[0,0,0],parent)
  caja(0,-.17,.77,17,.322,8.05,azul)
  for(let i=0;i<30;i++){
    const z=-3.09+i*.269
    caja(0,-.007,z,17,.014,.265,['#664944','#75524a','#594443','#714940'][i%4])
    for(const s of [-1,1])caja(s*(2.9+i%3*.38),.001,z,.014,.002,.249,azul)
  }
  for(const s of [-1,1]){
    for(const x of [3.32,3.54])caja(s*x,.002,.5,.04,.004,7.17,oro,.16)
    for(let i=0;i<6;i++)caja(s*3.43,.004,-2.16+i*.96,.166,.003,.55,nacar,.32)
    for(let j=0;j<4;j++){
      const x=s*3.77,z=-2.56+j*1.65
      torno(x,0,z,[[0,0],[.19,0],[.19,.1],[.12,.15],[.095,.56],[.13,.63],[0,.63]],azul)
      torno(x,.62,z,[[0,0],[.099,0],[.097,.17],[0,.185]],oro,2.1)
      torno(x,.8,z,[[0,0],[.143,0],[.14,.033],[.04,.082],[0,.083]],bronce)
    }
    const x=4.51*s,z=-2.3
    caja(x,2.41,z,.12,4.82,.1,azul)
    for(let i=0;i<4;i++)caja(x,1.22+i*.68,z,.131,.299,.11,nacar)
    disco(x,4.69,z,.112,oro,3)
    const viento=grupo('manga'+(s===1?'D':'I'),[x,4.36,z])
    for(let k=0;k<6;k++){
      const r=.219-k*.018
      pieza('cylinder',[(.24+k*.22)*s,-k*k*.006,0],{radius:r,height:.235,segments:16},k%2?nacar:rojo,.15,[0,0,90-s*k*2],viento)
    }
    for(let f=0;f<frames;f+=7)pista(viento,'rotation',f,[0,14*Math.cos(f/22),s*5*Math.sin(f/11)])
    for(const j of [0,1,2]){
      const x=(4.63+j*1.37)*s
      caja(x,.54,-2.85,.13,1.08,.12,tapiz)
      caja(x-.6*s,.906,-2.85,1.39,.068,.084,bronce)
    }
  }
  disco(-6.5,4.17,-22,2.19,'#ffb78d',2.2)
  for(let j=0;j<3;j++){
    const l=[[-37,-9],[37,-9]]
    for(let i=25;i>=-25;i--)l.push([1.37*i,.49+1.24*Math.sin(i*1.13+j)+.85*Math.sin(i*2.7+j)+Math.abs(i)*.089])
    pared(0,1.8-1.42*j,-20+j*4,l,['#a7788e','#695a77','#273a56'][j],.24)
  }
  for(let j=0;j<24;j++){
    const x=13*Math.sin(j*13.39),y=3.2+4*Math.abs(Math.sin(j*11.31))
    disco(x,y,-17,.012+.005*(j%3),nacar,1.9)
  }
  // Envolvente de revolución con bandas y molduras. Los cables unen a la cesta.
  const g=grupo('correo')
  const bandas=[[.275,1.17],[.37,1.38],[.65,1.72],[.97,2.16],[1.22,2.61],[1.36,3.02],[1.37,3.41],[1.29,3.78],[1.1,4.11],[.82,4.38],[.47,4.55],[.13,4.63],[0,4.64]]
  const colores=[bronce,rojo,rojo,nacar,rojo,rojo,nacar,rojo,rojo,tapiz,tapiz,bronce]
  for(let i=0;i<colores.length;i++)torno(0,(bandas[i][1]+bandas[i+1][1])/2,0,bandas.slice(i,i+2),colores[i],i===0?1.6:.16,g)
  for(let i=0;i<14;i++){
    const a=2*Math.PI*i/14
    pieza('sphere',[1.363*Math.cos(a),3.22,1.363*Math.sin(a)],{radius:.065,segments:12},nacar,.58,[0,0,0],g)
  }
  caja(0,.243,0,.74,.473,.64,bronce,0,g)
  for(let i=0;i<5;i++)caja(0,.058+.092*i,0,.76,.024,.65,i===4?azul:'#754328',0,g)
  for(const s of [-1,1])for(const z of [-1,1])caja(.263*s,.803,z*.22,.025,.885,.027,azul,0,g,9*s)
  pieza('sphere',[0,1.12,0],{radius:.12,segments:16},oro,4,[0,0,0],g)
  for(let f=0;f<frames;f++){
    pista(g,'position',f,rutaGlobo(turnos,f),'linear')
    if(f%5===0)pista(g,'rotation',f,[0,-17+8*Math.sin(f/72),3.7*Math.sin(f/28)])
  }
}
