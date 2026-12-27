// SPDX-License-Identifier: MIT
import {componentes,distancia,saturar} from './organ-components.js'

const media=a=>a.reduce((s,x)=>s+x,0)/a.length
const mediana=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
const limitar=(x,a,b)=>Math.max(a,Math.min(x,b))

// Cada hueco puede tener su propia corona. Si no está rodeado de ojos,
// se exige una depresión palpable y continua en el borde del orificio.
function radiales(v,ojos,oscuros){
  const lista=[]
  for(const c of oscuros){
    if(c.a/c.b<.66||c.a/c.b>1.52||c.l>85||c.relleno<.43||c.sesgo>.115||c.a<11)continue
    if(ojos.some(o=>distancia(o,c)<Math.max(.66*o.tam,.55*c.a)))continue
    const corona=ojos.filter(o=>distancia(c,o)>.54*(c.a+o.tam)&&distancia(c,o)<4*Math.max(c.a,o.tam))
    const tam=mediana(corona.map(o=>o.tam))
    const escala=corona.length&&c.a>=.42*tam&&c.a<=3.1*tam
    const angulos=corona.map(o=>Math.atan2(o.y-c.y,o.x-c.x)).sort((a,b)=>a-b)
    const radios=corona.map(o=>distancia(o,c))
    const hueco=Math.max(...angulos.map((a,i)=>(angulos[i+1]??(angulos[0]+2*Math.PI))-a))
    const rodeada=angulos.length>=3&&hueco<Math.PI&&Math.min(...radios)>.44*Math.max(...radios)
    let dientes=0,hondo=0,opuestos=0,contraste=0
    const alturas=[],sectores=[]
    const centro=v.dep(c.x,c.y,c.a*.16)
    if(v.lum(c.x,c.y,c.a*.22)>95||v.mask(c.x,c.y,.52*c.a,.52*c.b)<.995)continue
    for(let i=0;i<24;i++){
      const dx=.58*c.a*Math.cos(i*Math.PI/12),dy=.58*c.b*Math.sin(i*Math.PI/12)
      const x=c.x+dx,y=c.y+dy
      const L=v.lum(x,y,1),borde=v.dep(x,y,1)
      alturas.push(borde)
      // Un diente puede interrumpir el lumen antes del labio y la caída
      // de profundidad. Se mide el primer margen en cada radio por separado.
      let limite=0
      for(let j=5;j<=14;j++){
        const u=c.x+dx*j/12,w=c.y+dy*j/12
        if(v.lum(u,w,.6)>c.l+68||v.dep(u,w,.6)>centro+.18*c.a){
          limite=j/12;break
        }
      }
      sectores.push(limite)
      if(L>155)dientes++
      if(L>c.l+40)contraste++
      if(borde-centro>.04*c.a)hondo++
      if((borde+v.dep(c.x-dx,c.y-dy,1))*.5-centro>.05*c.a)opuestos++
    }
    const continuidad=sectores.filter(Boolean).length/24
    const bordeZ=mediana(alturas)
    const local=hondo>=22&&opuestos>=22&&contraste>=19&&continuidad>=.88&&
      bordeZ-centro>.115*c.a&&c.l<70&&c.sesgo<.08&&v.mask(c.x,c.y,.68*c.a,.68*c.b)>.994
    if(!local&&!escala)continue
    if(!local&&!rodeada&&(hondo<15||opuestos<20||contraste<16||
      !corona.some(o=>Math.abs(v.dep(o.x,o.y,.08*o.tam)-centro)<1.36*Math.max(c.a,o.tam))))continue
    if(dientes<10&&hondo<15)continue
    const ajuste=saturar(1-5*Math.abs(mediana(sectores)-.86))
    const valor=.53+.25*dientes/24+.16*hondo/24+.05*Number(rodeada)+.09*Number(local)+.04*ajuste
    const margen=local?bordeZ/v.px:undefined
    lista.push({...c,kind:'radial',valor,curve:0,gap:c.b*Math.sqrt(c.relleno/.79),margen,
      evidence:{semantic:'radial',rim:dientes/24,recess:hondo/24,encircled:rodeada,
        sectors:sectores,continuity:continuidad,local,throatZ:centro/v.px,fit:ajuste}})
  }
  return lista
}

function vecindad(v,ojos,c,relieve=0){
  if(v.mask(c.x,c.y,c.a*.32,Math.max(c.a*.07,2))<.95)return
  const cercanos=ojos.filter(o=>Math.abs(o.x-c.x)<c.a*1.25+o.tam*1.74&&
    (c.y-o.y>o.b*.48||relieve>.68&&distancia(o,c)>.69*(o.tam+c.b))&&
    Math.abs(c.y-o.y)<Math.max(3.6*o.tam,c.a*1.86))
  if(!cercanos.length)return
  const tam=mediana(cercanos.map(o=>o.tam))
  if(c.a<tam*(relieve>.76?.24:.42)||c.a>tam*6.2)return
  const x=media(cercanos.map(o=>o.x)),y=media(cercanos.map(o=>o.y))
  const d=Math.max(tam*1.65,...cercanos.map(o=>Math.abs(o.x-x)*2))
  if(Math.abs(x-c.x)>Math.max(.81*d,c.a*.94)||Math.abs(c.y-y)>d*1.65)return
  const z=media(cercanos.map(o=>v.dep(o.x,o.y,o.tam*.13)))
  // La superficie de una cavidad queda detrás de su labio; el límite
  // de profundidad crece sólo si hay evidencia local de dicho relieve.
  if(v.dep(c.x,c.y,.07*c.a)<z-d*(.30+.34*relieve))return
  const centrado=1-saturar(Math.abs(c.x-x)/Math.max(d*.55,c.a))
  return {d,x,y,z,tam,centrado}
}

// Mide el trazo oscuro por secciones y ajusta y = y0 - curva * u².
// Se descartan manchas sin apoyo en ambos lados del centro.
function surco(v,c){
  const columnas=[]
  for(let i=-8;i<=8;i++){
    const u=i/9,x=Math.round(c.x+c.a*.5*u)
    let w=0,t=0,min=Infinity,max=-Infinity
    for(let y=c.y0;y<=c.y1;y++){
      const k=y*v.cols+x
      if(!Number.isFinite(v.z[k])||v.l[k]>=c.corte)continue
      const peso=(c.corte-v.l[k]+6)**2
      t+=y*peso;w+=peso;min=Math.min(min,y);max=Math.max(max,y)
    }
    if(w)columnas.push({u,x,y:t/w,e:max-min+1})
  }
  if(columnas.length<13)return
  const r=media(columnas.map(p=>p.u*p.u)),s=media(columnas.map(p=>p.y))
  const pendiente=columnas.reduce((n,p)=>n+(p.u*p.u-r)*(p.y-s),0)/columnas.reduce((n,p)=>n+(p.u*p.u-r)**2,0)
  const y=s-pendiente*r,curve=limitar(-pendiente,-.28*c.a,.37*c.a)
  const error=media(columnas.map(p=>Math.abs(p.y-y+curve*p.u*p.u)))
  if(Math.abs(y-c.y)>c.b*.62||error>.097*c.a)return
  const espesor=mediana(columnas.map(p=>p.e))
  const lado=Math.max(c.a*.12,espesor*.78+2),radio=Math.max(1,c.a*.012)
  const muestras=columnas.map(p=>{
    const centro=v.lum(p.x,p.y,radio)
    const arriba=v.lum(p.x,p.y-lado,radio),abajo=v.lum(p.x,p.y+lado,radio)
    const superior=v.dep(p.x,p.y-lado,radio),inferior=v.dep(p.x,p.y+lado,radio)
    const medio=v.dep(p.x,p.y,radio),canal=(superior+inferior)*.5-medio
    const luz=(Math.min(arriba,abajo)*.38+(arriba+abajo)*.31-centro)/(20+.065*(arriba+abajo))
    return {f:saturar(luz),g:saturar(canal/(c.a*.055)),u:p.u,
      fondo:Math.min(superior,inferior)>medio+.012*c.a}
  })
  const lados=[-1,1].map(s=>media(muestras.filter(p=>s*p.u>.13).map(p=>p.f)))
  const tinta=.52*media(muestras.map(p=>p.f))+.48*Math.min(...lados)
  const relieve=media(muestras.map(p=>p.g))
  const ajuste=saturar(1-error/(.07*c.a))
  if(tinta<.34&&relieve<.44||Math.min(...lados)<.14&&relieve<.6)return
  return {y,curve,tinta,relieve,ajuste,espesor,fondo:muestras.filter(m=>m.fondo).length/muestras.length}
}

function pliegues(v,ojos,oscuros){
  const candidatos=[]
  for(const c of oscuros){
    if(c.a<13||c.a/c.b<1.85||c.a/c.b>23||c.sesgo>.24||c.l>136)continue
    if(ojos.some(o=>distancia(c,o)<.61*o.tam+.25*c.b))continue
    const s=surco(v,c)
    if(!s||!Number.isFinite(v.point(c.x,s.y)[2]))continue
    // Los pelos y pliegues de cuello pueden producir sombras anchas. Un
    // surco irregular necesita profundidad en ambos márgenes o tinta neta.
    if(s.ajuste<.34&&s.fondo<.65||s.ajuste<.76&&s.tinta<.8&&c.l>69&&s.fondo<.5)continue
    const entorno=vecindad(v,ojos,c,s.relieve)
    if(!entorno||c.a<entorno.d*(s.fondo>.7&&s.ajuste>.7?.13:.24))continue
    if(c.y<=entorno.y&&(s.fondo<.7||s.ajuste<.58||c.relleno<.44))continue
    const ancho=saturar(c.a/entorno.d*1.6)
    const valor=.36*s.tinta+.12*s.relieve+.12*s.ajuste+.14*entorno.centrado+.15*ancho+
      .11*saturar((c.a/c.b-1.6)/2)+.055*saturar((73-c.l)/60)
    if(valor<.57)continue
    const saliente=(v.dep(c.x,s.y,2)-entorno.z)/entorno.d
    const kind=saliente>.43?'jaw':'lips'
    const b=Math.max(.16*c.a,Math.min(.53*c.a,s.espesor*1.43))
    const gap=s.espesor>.16*c.a&&c.l<64?s.espesor:0
    candidatos.push({...c,y:s.y,b,curve:s.curve,valor,kind,gap,
      evidence:{semantic:gap?'cavity':'groove',contrast:s.tinta,recess:s.relieve,fit:s.ajuste,
        bothBanks:s.fondo,projection:saliente}})
  }
  return candidatos
}

// Un labio dibujado en dos arcos conectados al tabique forma una sola
// componente. Buscar el último trazo de cada columna impide que la rama
// vertical arrastre el centro de la boca hacia la nariz.
function bifurcados(v,ojos,oscuros){
  const lista=[]
  for(const c of oscuros){
    if(c.a<22||c.a/c.b<1.38||c.a/c.b>3.9||c.relleno<.1||c.relleno>.39||
       c.l>94||c.corte>112||c.sesgo>.27)continue
    const columna=u=>{
      const x=Math.round(c.x+c.a*u)
      let arriba,abajo
      for(let y=c.y0;y<=c.y1;y++)if(v.l[y*v.cols+x]<c.corte){
        arriba??=y;abajo=y
      }
      if(arriba===undefined)return
      return {x,arriba,abajo}
    }
    const eje=columna(0)
    if(!eje||eje.abajo-eje.arriba<.45*c.b||eje.arriba>c.y0+.13*c.b)continue
    const trazos=[]
    for(let i=-6;i<=6;i++){
      if(!i)continue
      const p=columna(i*.074)
      if(!p||p.abajo-p.arriba>.23*c.a)continue
      const y=(p.arriba+p.abajo)*.5
      if(v.lum(p.x,y,1)+45>Math.min(v.lum(p.x,y-.13*c.a,1),v.lum(p.x,y+.13*c.a,1)))continue
      trazos.push({...p,i,y})
    }
    if(trazos.length<10)continue
    const cimas=[-1,1].map(s=>Math.max(...trazos.filter(p=>p.i*s>0).map(p=>p.y)))
    if(Math.abs(cimas[0]-cimas[1])>.1*c.a||Math.min(...cimas)<eje.abajo+.035*c.a)continue
    const y=media(cimas),entorno=vecindad(v,ojos,{...c,y})
    if(!entorno||entorno.centrado<.62||c.a<.2*entorno.d)continue
    const curve=limitar(y-media(trazos.filter(p=>Math.abs(p.i)>=5).map(p=>p.y)),0,.18*c.a)
    lista.push({...c,y,b:.19*c.a,valor:.71+.14*trazos.length/12,curve,kind:'lips',gap:0,
      evidence:{semantic:'fork',sections:trazos.length,branches:2}})
  }
  return lista
}

// Pico ancho con dos vertientes en profundidad y material diferenciado.
// Una mancha de color plana o una nariz estrecha no bastan.
function picos(v,ojos){
  const lista=[]
  for(const corte of [48,72,92]){
    for(const c of componentes(v,corte,'calido')){
      if(c.a<18||c.a/c.b<1.64||c.a/c.b>5.6||c.relleno<.45||c.sesgo>.13)continue
      const e=vecindad(v,ojos,c)
      if(!e||c.a<.43*e.d||c.a>1.55*e.d||c.y-e.y>.95*e.d)continue
      const cimas=[]
      for(let i=-6;i<=6;i++){
        const x=c.x+c.a*i/16
        let z=-Infinity,y
        for(let j=c.y0;j<=c.y1;j++){
          const altura=v.dep(x,j,1)
          if(altura>z){z=altura;y=j}
        }
        const margen=Math.min(z-v.dep(x,c.y0,1),z-v.dep(x,c.y1,1))
        if(margen>.07*c.a&&z-e.z>.13*c.a)cimas.push({y,z})
      }
      if(cimas.length<8)continue
      const y=mediana(cimas.map(o=>o.y)),desvio=media(cimas.map(o=>Math.abs(o.y-y)))
      if(desvio>.16*c.b||Math.abs(c.y-y)>.3*c.b)continue
      const valor=.45+.21*cimas.length/13+.16*e.centrado+.13*saturar((media(cimas.map(o=>o.z))-e.z)/(.5*c.a))
      lista.push({...c,y,valor,kind:'beak',curve:0,gap:0,evidence:{semantic:'beak',ridge:cimas.length/13,axis:'horizontal'}})
    }
  }
  return lista
}

// Pico estrecho con arista vertical. Exigir sección triangular en varias
// alturas y separación clara de ambos flancos descarta rayas de pelaje.
function picosVerticales(v,ojos,oscuros){
  const lista=[]
  // La queratina y el plumaje pueden igualar en luminancia. Un segundo
  // corte independiente separa el material oscuro y de baja saturación.
  for(const c of [...oscuros,...componentes(v,13,'neutro')]){
    if(c.b<26||c.a<14||c.a/c.b<.24||c.a/c.b>.8||c.relleno<.32||c.sesgo>.13)continue
    const e=vecindad(v,ojos,c)
    if(!e||c.a<.19*e.d||c.a>.74*e.d||c.b>1.2*e.d||c.y-e.y>.95*e.d)continue
    let arista=0,saliente=0,altura=0
    for(let i=-5;i<=5;i++){
      const y=c.y+c.b*i/14
      const z=v.dep(c.x,y,1)
      const flanco=s=>v.dep(c.x+s*.46*c.a,y,1)
      const pendiente=Math.min(z-flanco(-1),z-flanco(1))/c.a
      if(pendiente>.195)arista++
      altura+=saturar(pendiente)/11
      saliente+=(z-e.z)/e.d/11
    }
    // Un globo saliente reduce la distancia entre la punta y el ojo.
    // En tal caso exigir un relieve marcado sobre los propios flancos.
    if(arista<8||saliente<.06||saliente<.28&&altura<.42||e.centrado<.5)continue
    const valor=.42+.31*arista/11+.13*e.centrado+.11*saturar(saliente)
    lista.push({...c,valor,kind:'beak',curve:0,gap:0,evidence:{semantic:'beak',ridge:arista/11,axis:'vertical',projection:saliente}})
  }
  return lista
}

// En un hocico prominente el surco puede unirse a la nariz en la textura.
// Rastrear mínimos de luminancia y relieve a través de secciones sagitales
// evita tratar toda esa región conectada como una boca enorme.
function lineaMandibular(v,x,punta,d,z0){
  const secciones=[]
  const radio=Math.max(1,d*.016),paso=Math.max(1,d*.011)
  for(let i=-6;i<=6;i++){
    const X=x+d*i*.058
    let mejor
    for(let y=punta+.29*d;y<=punta+.88*d;y+=paso){
      if(v.mask(X,y,radio,.13*d)<.998)continue
      const z=v.dep(X,y,radio)
      if(z<z0+.11*d)continue
      const antes=y-.113*d,despues=y+.113*d
      const arriba=v.dep(X,antes,radio)-z,abajo=v.dep(X,despues,radio)-z
      if(arriba<.035*d||abajo<-.09*d)continue
      const L=v.lum(X,y,radio),a=v.lum(X,antes,radio),b=v.lum(X,despues,radio)
      const tinta=saturar((.35*(a+b)+.3*Math.min(a,b)-L)/68)
      const valle=saturar((arriba+abajo)/(.135*d))
      const valor=.62*tinta+.38*valle
      if(valor>.54&&(!mejor||valor>mejor.valor))mejor={i,y,valor,tinta,valle}
    }
    if(mejor)secciones.push(mejor)
  }
  if(secciones.length<7)return
  const centro=mediana(secciones.map(p=>p.y))
  const pista=secciones.filter(p=>Math.abs(p.y-centro)<.085*d)
  if(pista.length<7||!pista.some(p=>Math.abs(p.i)<=1))return
  const tinta=media(pista.map(p=>p.tinta)),valle=media(pista.map(p=>p.valle))
  if(tinta<.45||valle<.48)return
  const y=mediana(pista.filter(p=>Math.abs(p.i)<=2).map(p=>p.y))
  const a=(1+pista.at(-1).i-pista[0].i)*.058*d
  const curve=limitar(1.7*(y-centro),-.15*a,.15*a)
  return {x,y,a,b:a*.19,curve,kind:'jaw',valor:.44+.24*tinta+.16*valle+.1*pista.length/13,
    gap:0,evidence:{semantic:'groove',contrast:tinta,recess:valle,sections:pista.length}}
}

// Si tampoco hay surco medible, devolver una estimación de confianza
// limitada a partir del borde inferior del hocico y marcar la incertidumbre.
function mandibula(v,ojos){
  const centro=media(ojos.map(o=>o.x)),y=media(ojos.map(o=>o.y))
  const d=Math.max(...ojos.map(o=>Math.max(1.7*o.tam,Math.abs(o.x-centro)*2)))
  const z0=media(ojos.map(o=>v.dep(o.x,o.y,.08*d)))
  let z=-Infinity,punta,x=centro
  for(let j=Math.ceil(y+.1*d);j<y+1.06*d;j++)for(let i=-6;i<=6;i++){
    const X=centro+i*.04*d
    if(v.mask(X,j,.045*d)<.995)continue
    const h=v.dep(X,j,.045*d)-d*.0005*i*i
    if(h>z){z=h;punta=j;x=X}
  }
  if(z-z0<.64*d)return
  const surco=lineaMandibular(v,x,punta,d,z0)
  if(surco)return surco
  let salto=0,base
  for(let j=Math.ceil(punta+.27*d);j<punta+1.02*d;j++){
    if(v.mask(x,j,.34*d,.1*d)<.99)continue
    const caida=t=>v.dep(x+t*d,j-.046*d,.019*d)-v.dep(x+t*d,j+.046*d,.019*d)
    const altura=Math.min(caida(-.11),caida(0),caida(.11))
    if(altura>salto){salto=altura;base=j}
  }
  if(!(salto>.24*d)||v.dep(x,base-.12*d,.04*d)-z0<d*.45)return
  let a=.22*d
  while(a<1.14*d){
    const profundidad=Math.min(...[-1,1].map(s=>v.dep(x+s*a*.5,base-.12*d,.025*d)))
    if(profundidad<z0+.21*d)break
    a+=.04*d
  }
  if(a<.37*d)return
  return {x,y:base-.064*d,a,b:a*.23,curve:0,kind:'jaw',valor:.51,estimada:true,gap:0,evidence:{semantic:'muzzle',estimated:true,projection:(z-z0)/d,drop:salto/d}}
}

export function bocas(v,ojos,oscuros){
  if(!ojos.length)return unicas(radiales(v,[],oscuros))
  const candidatas=[...radiales(v,ojos,oscuros),...picos(v,ojos),
    ...picosVerticales(v,ojos,oscuros),...pliegues(v,ojos,oscuros),...bifurcados(v,ojos,oscuros)]
  const salida=unicas(candidatas)
  if(!salida.length){
    const inferida=mandibula(v,ojos)
    if(inferida)salida.push(inferida)
  }
  return salida
}

function unicas(candidatas){
  const salida=[]
  for(const c of candidatas.sort((a,b)=>b.valor-a.valor)){
    // Sólo compiten hipótesis que cubren la misma abertura. Una segunda
    // cavidad claramente separada no necesita compartir tamaño ni clase.
    if(salida.some(o=>Math.abs(c.x-o.x)<.49*(o.a+c.a)&&
       Math.abs(c.y-o.y)<Math.max(.18*Math.max(o.a,c.a),.54*(c.b+o.b))))continue
    salida.push(c)
  }
  return salida
}
