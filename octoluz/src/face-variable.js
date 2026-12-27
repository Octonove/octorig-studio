// SPDX-License-Identifier: MIT
// Deformación en el espacio de reposo. La cantidad de órganos determina los canales.
import {abrirGLB,verificar,copiarCuerpo} from './face-glb.js'
import {actuacion,faceControls} from './face-voice.js'
import {reconstruirOjos} from './eye-tissue.js'
import {centrarIris} from './eye-centrado.js'
import {geometry} from './face-view.js'
import {refinar} from './face-anatomy.js'
import {retratoFrontal,separarTejidos} from './face-tissues.js'
import {revisarCostura} from './reconstruir-boca.js'
import {labios,construirBoca} from './oral-tejido.js'
import {arcadas,abrirArcadas} from './arcadas.js'
import {buscarCoronas,actuarCoronas} from './oral-coronas.js'
import {mandibulaNativa} from './oral-natural.js'
import {abrirHocico} from './boca-animal.js'
import {contrasteIris} from './eye-skin.js'
import {ajustarSuperficies} from './eye-pigmento.js'
const clamp=x=>Math.max(0,Math.min(1,x))
const suave=x=>{x=clamp(x);return x*x*(3-2*x)}
const pesos=(x,y)=>x.map((v,i)=>v+y[i])
const nulo=[0,0,0]
const validar=o=>o.center?.length===3&&o.center.every(Number.isFinite)&&o.width>0&&o.height>0&&Number.isFinite(o.width+o.height)
export function canalesAnatomicos({eyes,mouths,oralOnly=false}){
  verificar(mouths.length>0&&(eyes.length>0||oralOnly===true)&&[...mouths,...eyes].every(validar),'Faltan rasgos medibles')
  const canales=[...mouths.flatMap((m,i)=>['Apertura'+(i+1),'Redondeo'+(i+1)]),...eyes.map((o,i)=>'Parpadeo'+(i+1))]
  verificar(canales.length<=128,'Presupuesto máximo de 128 canales de deformación')
  return canales
}
function calcular(m,p){
  const [x,y,z]=m.center,w=m.width,u=(p[0]-x)*2/w
  return [u,(p[1]-y-(m.curve||0)*Math.min(u*u,1))/w,(p[2]-z)/w]
}
// Partición local con interpolación de UV, normales y pesos. Una copia en cada
// lado deja que se abra la costura, manteniendo solidarias las comisuras.
export function separarLabios(datos,tri,m,signos){
  const p=datos.POSITION.a,antes=p.length/3,caras=[],bordes=[],cache=new Map()
  if(m.kind==='radial'||m.evidence?.semantic==='lengua expuesta')return {tri,bordes}
  const plano=i=>p[3*i+1]-m.center[1]-(m.curve||0)*Math.min(1,((p[3*i]-m.center[0])*2/m.width)**2)
  function cortar(a,b){
    if(a>b)[a,b]=[b,a]
    const clave=a*antes+b
    if(cache.has(clave))return cache.get(clave)
    const t=plano(a)/(plano(a)-plano(b))
    const [alto,bajo]=[p.length/3,p.length/3+1]
    let piel
    if(datos.JOINTS_0){
      const suma=new Map()
      for(const [id,peso] of [[a,1-t],[b,t]])for(let k=0;k<4;k++){
        const j=datos.JOINTS_0.a[4*id+k]
        suma.set(j,(suma.get(j)||0)+peso*datos.WEIGHTS_0.a[4*id+k])
      }
      const arr=[...suma].sort((a,b)=>b[1]-a[1]).slice(0,4)
      while(arr.length<4)arr.push([0,0])
      const total=arr.reduce((s,x)=>s+x[1],0)
      piel={JOINTS_0:arr.map(x=>x[0]),WEIGHTS_0:arr.map(x=>x[1]/total)}
    }
    for(const [k,{a:v,d}] of Object.entries(datos)){
      let s=piel?.[k]??Array.from({length:d},(_,j)=>v[a*d+j]*(1-t)+v[b*d+j]*t)
      if(k==='NORMAL'){
        const largo=Math.hypot(...s)
        s=largo>1e-6?s.map(x=>x/largo):v.slice(a*d,a*d+3)
      }
      v.push(...s,...s)
    }
    signos.set(alto,1);signos.set(bajo,-1)
    const par=[alto,bajo]
    cache.set(clave,par)
    return par
  }
  const [cx,cy,cz]=m.center,w=m.width
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(Math.min(p[3*a],p[3*b],p[3*c])>cx+w*.5||Math.max(p[3*a],p[3*b],p[3*c])<cx-w*.5||
       Math.max(p[a*3+2],p[b*3+2],p[c*3+2])<cz-w*.26||
       Math.min(p[a*3+2],p[b*3+2],p[c*3+2])>cz+w*.34){caras.push(a,b,c);continue}
    const t=[a,b,c],lado=t.map(j=>plano(j)>=0)
    if(lado.every(x=>x===lado[0])){caras.push(a,b,c);continue}
    const extremos=[]
    for(let j=0;j<3;j++){
      const s=t[j],e=t[(j+1)%3]
      if(lado[j]===lado[(j+1)%3])continue
      const u=plano(s)/(plano(s)-plano(e))
      extremos.push([p[3*s]*(1-u)+p[3*e]*u,p[3*s+2]*(1-u)+p[3*e+2]*u])
    }
    if(extremos.some(([x,z])=>Math.abs(z-cz)>.35*w)||extremos.every(([x])=>Math.abs(x-cx)>=w*.5)){
      caras.push(a,b,c);continue
    }
    const pol=[[],[]],borde=[]
    for(let j=0;j<3;j++){
      const k=(j+1)%3
      pol[lado[j]?0:1].push(t[j])
      if(lado[j]!==lado[k]){
        const par=cortar(t[j],t[k])
        pol[0].push(par[0]);pol[1].push(par[1]);borde.push(par)
      }
    }
    for(const grupo of pol)for(let k=2;k<grupo.length;k++)caras.push(grupo[0],grupo[k-1],grupo[k])
    bordes.push(borde)
    verificar(bordes.length<32000,'Costura oral demasiado densa')
  }
  return {tri:caras,bordes}
}
export function deltaBoca(m,p,signo){
  const [u,v,z]=calcular(m,p),w=m.width,frente=suave((.48-Math.abs(z))/.22)
  if(m.kind==='radial'){
    const r=Math.hypot(u,v*2),f=frente*suave((2.64-r)/1.44)
    const fuera=f/Math.max(.94,r)
    return [[u*w*.27*fuera,v*w*.54*fuera,-w*.04*f],[-u*w*.115*fuera,-v*w*.23*fuera,w*.045*f]]
  }
  const pico=m.kind==='beak',du=Math.abs(u),a=Math.abs(v)
  const lado=signo??(v>=0?1:-1)
  const k=frente*suave((1-du)/.52)*suave((.62-a)/.45)
  const r=frente*suave((1.38-du)/.62)*suave((.56-a)/.4)
  const d=lado>0?(pico?.02:.047):pico?-.186:-.165
  return [[0,d*w*k,-w*k*(lado<0?.038:.006)],[-u*w*r*(pico?.012:.075),0,w*r*(pico?.009:.059)]]
}
// Campo local de 0.12 conservado para consumidores de la API. El rig nuevo
// usa la incisión orbital. Nunca aplasta el globo como sustituto del cierre.
export function deltaOjo(o,p,aislado=false){
  const w=o.width,h=o.height,x=(p[0]-o.center[0])*2/w,y=(p[1]-o.center[1])*2/h,z=(p[2]-o.center[2])/w
  const pliegue=-.1*Math.max(0,1-x*x)
  if(aislado)return [0,.5*h*(pliegue-y)*.975,-w*.055]
  const borde=suave((1.36-Math.abs(x))/.35)*suave((.92-Math.abs(z))/.48)
  const alrededor=suave((1.57-Math.abs(y))/.46)
  const f=borde*alrededor
  return [0,.5*h*(pliegue-y)*.962*f,-w*.032*f*(1-Math.min(1,Math.abs(y)))]
}
// El lector de glTF interpola pesos linealmente. La cuerda de la parábola
// 4t(1-t) queda por debajo de su arco en 4(diferencia)^2·u(1-u).
// Repartir el déficit entre las dos claves manteniendo reposo y cierre.
export function curvaDeContacto(parpadeos){
  const ideal=parpadeos.map(t=>4*t*(1-t)),curva=ideal.slice()
  let sinMargen=0
  for(let j=1;j<ideal.length;j++){
    const distancia=2*Math.abs(parpadeos[j]-parpadeos[j-1]),tolerancia=.075
    if(distancia<=2*Math.sqrt(tolerancia))continue
    const a=Math.sqrt(ideal[j-1]),b=Math.sqrt(ideal[j])
    if(a+b===0){sinMargen++;continue}
    // (1-u)A²+uB² >= u(1-u)(A+B)². Reservar un margen normalizado
    // permite limitar la expansión justo al comenzar el descenso.
    const extra=(distancia-2*Math.sqrt(tolerancia))/(a+b)
    for(const [k,f] of [[j-1,a],[j,b]])curva[k]=Math.max(curva[k],
      ideal[k]+(Math.sqrt(tolerancia)+extra*f)**2-tolerancia)
  }
  const escala=Math.max(1,...curva)
  return {pesos:curva.map(x=>Math.max(0,x)/escala),escala,sinMargen}
}
export function variable(b,anatomy,{cues,fps,ajusteFacial={}}){
  const {apertura=1,radioOcular=1,margenOcular=0}=ajusteFacial
  verificar([apertura,radioOcular,margenOcular].every(Number.isFinite)&&apertura>=.75&&apertura<=1.35&&
    radioOcular>=.85&&radioOcular<=1.25&&margenOcular>=0&&margenOcular<=.035,'Ajuste facial fuera de rango')
  const {eyes,mouths}=anatomy,controls=canalesAnatomicos(anatomy)
  const io=abrirGLB(b),{doc,atributo,leer,forma}=io,m=doc.meshes[0],p=m.primitives[0],a=p.attributes
  const nodo=doc.nodes.findIndex(n=>n.mesh===0)
  verificar(nodo>=0&&!doc.animations?.some(a=>a.name==='dialogo')&&!p.targets&&!m.weights,'Se necesita un modelo sin expresiones')
  const {tiempos,valores,duracion}=actuacion(cues,fps)
  const datos={}
  for(const [nombre,id] of Object.entries(a)){
    verificar(['POSITION','NORMAL','TEXCOORD_0','COLOR_0','JOINTS_0','WEIGHTS_0','TANGENT'].includes(nombre),'Atributo no compatible con la incisión')
    const tipo=doc.accessors[id].type,v=leer(id,tipo,nombre==='JOINTS_0'?[5121,5123]:[5126])
    datos[nombre]={a:Array.from(v),d:Number(tipo.at(-1)),Clase:v.constructor,tipo}
  }
  const pos=datos.POSITION.a
  verificar(pos.length*controls.length<=75000000,'Exceso de memoria para estos canales')
  let indices=leer(p.indices,'SCALAR',[5121,5123,5125])
  const mapa=a.TEXCOORD_0!==undefined?geometry(b).map:null
  const original=pos.length/3
  // El iris pintado puede estar en el centro de una sola cara. Aumentar
  // la resolución local antes del corte, conservando UV, normales y pesos.
  const retrato=!!(mapa&&datos.WEIGHTS_0&&retratoFrontal(anatomy))
  const centrados=retrato&&centrarIris(datos,indices,mapa,eyes)
  const oblicua=!!(mapa&&datos.WEIGHTS_0&&eyes.some(o=>o.evidence?.semantic==='órbita en varias vistas'))
  const superficies=oblicua?ajustarSuperficies(datos,indices,mapa,eyes,mouths,ajusteFacial):[]
  if(centrados)eyes.forEach((o,i)=>superficies.push({ojo:i+1,tipo:'contraste bilateral',
    centroAnterior:o.evidence.centrado.previo,centro:o.center}))
  // Detectar las piezas independientes antes del refinado. No subdividir
  // esmalte ni cortar una segunda cavidad sobre la boca ya modelada.
  const dentada=datos.WEIGHTS_0&&eyes.some(o=>o.evidence?.semantic==='órbita en varias vistas')&&
    mouths.length===1&&mouths[0].kind==='lips'&&
    buscarCoronas({...datos,map:mapa},indices,mouths[0])
  if(retrato||oblicua){
    const zonas=eyes.filter(o=>!o.covered).map(({center,width:w,height:h})=>
      [...center,.54*w,.59*h,(oblicua?.56:.34)*w,Math.min(.101*w,.22*h)])
    for(const {center,width:w,kind} of mouths)if(!dentada&&kind==='lips')zonas.push([...center,.58*w,.34*w,.32*w,.069*w])
    for(const d of Object.values(datos))d.extra=[]
    if(zonas.length)indices=refinar(datos,indices,zonas)
  }
  const gazeLimit=pos.length/3
  const cortes=[],existentes=new Map()
  for(const boca of mouths){
    if(dentada){
      existentes.set(boca,dentada)
      cortes.push({signos:new Map(),bordes:[]})
      continue
    }
    if((ajusteFacial.oral??ajusteFacial.rescate)&&oblicua&&boca.kind==='lips'&&mouths.length===1){
      const conjunto=arcadas({...datos,map:mapa},indices,boca)
      if(conjunto){
        existentes.set(boca,conjunto)
        cortes.push({signos:new Map(),bordes:[]})
        continue
      }
    }
    // Un hocico cerrado y sin dentadura propia se abre por el surco que ya separa sus labios.
    const hocico=ajusteFacial.animal&&boca.kind==='lips'&&mouths.length===1&&boca.evidence?.semantic!=='lengua expuesta'&&
      !arcadas({...datos,map:mapa},indices,boca)&&abrirHocico(datos,indices,{ojos:eyes,boca,mapa,apertura})
    if(hocico){
      indices=hocico.tri
      existentes.set(boca,hocico)
      cortes.push(hocico)
      continue
    }
    const signos=new Map(),res=separarLabios(datos,indices,boca,signos)
    indices=res.tri;cortes.push({signos,bordes:res.bordes})
  }
  const presupuesto=Math.min(128,controls.length+eyes.length)
  const tejidos=separarTejidos(datos,indices,anatomy,mapa)
  const orbitas=reconstruirOjos(datos,indices,eyes,mouths,Math.min(1300000,25000000/presupuesto),mapa,retrato||oblicua,{radioOcular,margenOcular,rescate:ajusteFacial.rescate})
  const contraste=retrato?contrasteIris(datos,indices,gazeLimit,eyes,mapa,orbitas.oclusores):[]
  indices=orbitas.tri
  const n=pos.length/3,formas=controls.map(()=>new Map()),orbits=[]
  const arcs=[],contacto=curvaDeContacto(Array.from(tiempos,(_,f)=>valores[f*faceControls.length+6]))
  for(const [j,{mov,arco,info}] of orbitas.salidas.entries()){
    formas[mouths.length*2+j]=mov
    orbits.push(info)
    if(arco.size){
      verificar(controls.length<128,'Presupuesto insuficiente para el arco de contacto ocular')
      info.corrective='ArcoOcular'+(j+1)
      info.arcScale=contacto.escala
      info.unresolvedIntervals=contacto.sinMargen
      if(contacto.escala!==1)for(const d of arco.values())for(let i=0;i<3;i++)d[i]*=contacto.escala
      controls.push(info.corrective)
      formas.push(arco)
      arcs.push(j)
    }
  }
  const orales=new Map()
  for(const [j,m] of mouths.entries()){
    const conjunto=existentes.get(m),nativa=!!conjunto||m.evidence?.semantic==='lengua expuesta'
    if(!datos.WEIGHTS_0||(!nativa&&(m.kind!=='lips'||!cortes[j].bordes.length))||controls.length>126)continue
    const arco=controls.length,lengua=arco+1
    controls.push('ArcoMandibula'+(j+1),(conjunto?.coronas?'CierreMandibula':'Lengua')+(j+1))
    formas.push(new Map(),new Map())
    orales.set(j,{arco,lengua,nativa:conjunto?.hocico?conjunto:conjunto?.coronas?actuarCoronas(datos,m,conjunto,apertura,j):conjunto?abrirArcadas(datos,m,conjunto,apertura,j):nativa?mandibulaNativa({...datos,map:mapa},indices,m,apertura,j):null})
  }
  verificar(pos.length*controls.length<=75000000,'Exceso de memoria después de la reconstrucción')
  const guardar=(j,i,d)=>{if(d.some(x=>Math.abs(x)>1e-10))formas[j].set(i,d)}
  const recorrido={}
  for(let i=0;i<n;i++){
    const v=pos.slice(i*3,i*3+3)
    mouths.forEach((boca,j)=>{
      const propia=existentes.get(boca),pieza=orales.get(j)?.nativa?.contiene?.(i)
      const menton=!propia&&oblicua&&boca.evidence?.semantic==='borde maxilar'&&boca.width<Math.abs(eyes[0].center[0]-eyes.at(-1).center[0])*.58
      if(!pieza&&Math.abs(v[0]-boca.center[0])>(propia?.ancho??boca.width)*(menton?1.52:1))return
      const disponible=pieza?1:orbitas.libertad(i,v,boca)
      if(!disponible)return
      const libre=pieza?1:disponible*(tejidos?.factor[i]??1)
      const oral=orales.get(j),signo=cortes[j].signos.get(i)
      const [abrir,redondear,arco,punta]=oral?.nativa?oral.nativa.mover(i,v):oral?labios(boca,v,signo,apertura):deltaBoca(boca,v,signo)
      if(punta)guardar(oral.lengua,i,punta.map(x=>x*libre))
      if(oral&&menton){
        // El gesto se propaga por la barbilla aunque la costura no
        // pueda ampliarse. Inmovilizar la raíz y el borde de la incisión.
        const [u,y,z]=calcular(boca,v)
        const f=suave((-y-.06)/.28)*(1-suave((-y-.48)/1.08))*
          (1-suave((Math.abs(u)-.56)/2.46))*suave((z+1.79)/1.12)*(1-suave((z-.25)/.3))
        abrir[1]-=.134*boca.width*f*apertura
        abrir[2]-=.046*boca.width*f*apertura
      }
      if(oral)guardar(oral.arco,i,arco.map(x=>x*libre))
      if(tejidos&&i<gazeLimit){
        const distancia=1000*Math.hypot(...abrir)
        if(distancia>1e-6){
          const grupo=tejidos.clases[tejidos.etiqueta[i]]
          const d=recorrido[grupo]??={n:0,sinFiltro:0,conFiltro:0}
          d.n++;d.sinFiltro+=distancia*disponible;d.conFiltro+=distancia*libre
        }
      }
      guardar(2*j,i,abrir.map(x=>x*libre));guardar(2*j+1,i,redondear.map(x=>x*libre))
    })
  }
  if(tejidos)tejidos.informe.aperturaMaximaMM=Object.fromEntries(Object.entries(recorrido).map(([k,d])=>
    [k,{vertices:d.n,mediaSinFiltro:d.sinFiltro/d.n,mediaConFiltro:d.conFiltro/d.n}]))
  // Las entradas sin pesos o sin labios conservan la cavidad original.
  const interior={xyz:[],tri:[],color:[],pesos:[],juntas:[],norm:[],delta:controls.map(()=>new Map())}
  const oral=[],conexiones=[]
  for(const [j,canales] of orales){
    if(canales.nativa){
      oral.push(canales.nativa.info)
      for(const c of canales.nativa.interior?.(interior,{iA:2*j,iR:2*j+1,...canales})??[])conexiones.push(c)
      continue
    }
    const res=construirBoca({datos,bordes:cortes[j].bordes,m:mouths[j],formas,j,interior,...canales,apertura})
    res.info.control=revisarCostura(datos,cortes[j].bordes,mouths[j],formas,j,interior,res.info,canales.arco)
    oral.push(res.info)
    for(const c of res.conexiones)conexiones.push(c)
  }
  for(const [j,{bordes}] of cortes.entries())for(const borde of bordes){
    if(orales.has(j))continue
    const base=interior.xyz.length/3,w=mouths[j].width
    for(let k=0;k<=4;k++)for(const [alto,bajo] of borde){
      const u=k/4,curva=4*u*(1-u),idx=interior.xyz.length/3
      const v=pos.slice(3*alto,3*alto+3)
      interior.xyz.push(v[0],v[1],v[2]-w*.009*curva)
      interior.color.push(.029+.048*u,.003+.006*u,.009+.019*u)
      interior.norm.push(0,0,1)
      if(a.JOINTS_0!==undefined){
        interior.juntas.push(...datos.JOINTS_0.a.slice(alto*4,alto*4+4))
        interior.pesos.push(...datos.WEIGHTS_0.a.slice(alto*4,alto*4+4))
      }
      for(const d of [2*j,2*j+1]){
        const inf=formas[d].get(bajo)||nulo,sup=formas[d].get(alto)||nulo
        const delta=pesos(inf.map(x=>u*x),sup.map(x=>(1-u)*x))
        if(d===2*j)delta[2]-=curva*w*.078*suave((1-Math.abs(v[0]-mouths[j].center[0])*2/w)/.48)
        if(delta.some(x=>x))interior.delta[d].set(idx,delta)
      }
    }
    for(let k=base;k<base+8;k+=2)interior.tri.push(k,k+1,k+3,k,k+3,k+2)
  }
  // Conservar los índices anatómicos en el nombre, incluso si un ojo anterior
  // no admite incisión. Un control sin desplazamiento no debe aparecer en el GLB.
  const activos=[],omitidos=[]
  for(const [i,nombre] of controls.entries()){
    if(formas[i].size||interior.delta[i].size)activos.push(i)
    else omitidos.push(nombre)
  }
  verificar(activos.length>0,'Ningún canal facial tiene desplazamiento local')
  const disponibles=activos.map(i=>controls[i])
  if(interior.tri.length||orbits.some(o=>o.count)||gazeLimit>original){
    for(const [nombre,r] of Object.entries(datos))a[nombre]=atributo(new r.Clase(r.a),r.tipo,{target:34962,rango:nombre==='POSITION',sustituir:a[nombre]})
    p.indices=atributo(new Uint32Array(indices),'SCALAR',{target:34963,sustituir:p.indices})
  }
  if(interior.tri.length){
    const campo=(x,tipo='VEC3',rango=false)=>atributo(new Float32Array(x),tipo,{target:34962,rango})
    const attributes={POSITION:campo(interior.xyz,'VEC3',true),NORMAL:campo(interior.norm),COLOR_0:campo(interior.color)}
    if(interior.juntas.length){
      attributes.JOINTS_0=atributo(new Uint16Array(interior.juntas),'VEC4',{target:34962})
      attributes.WEIGHTS_0=campo(interior.pesos,'VEC4')
    }
    doc.materials??=[]
    const material=doc.materials.push({name:'Interior oral',doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:oral.some(o=>o.metodo==='hocico/1')?.42:.87}})-1
    m.primitives.push({attributes,material,...(oral.length?{extras:{octoluzOral:oral,anclajes:conexiones}}:{}),indices:atributo(new Uint32Array(interior.tri),'SCALAR',{target:34963}),
      targets:activos.map(i=>({POSITION:forma(interior.xyz.length/3,interior.delta[i])}))})
  }
  p.targets=activos.map(i=>({POSITION:forma(n,formas[i])}))
  m.weights=disponibles.map(()=>0);m.extras={...m.extras,targetNames:disponibles,octoluzOrbits:orbits}
  if(dentada&&orales.get(0)?.nativa?.dientes)m.extras.octoluzDientes=[...orales.get(0).nativa.dientes]
  if(tejidos)m.extras.octoluzTissues=tejidos.mascara
  if(orbitas.oclusores?.size)m.extras.octoluzOclusion=[...orbitas.oclusores]
  const input=atributo(tiempos,'SCALAR',{rango:true}),w=[]
  doc.animations??=[]
  const clip=copiarCuerpo(io,doc.animations.find(c=>c.name==='idle'),input,tiempos)
  for(let f=0;f<tiempos.length;f++){
    const k=f*faceControls.length,fila=[]
    for(const boca of mouths)fila.push(valores[k]*(1-valores[k+1]),valores[k+2])
    for(const ojo of eyes)fila.push(valores[k+6])
    for(const j of arcs)fila.push(contacto.pesos[f])
    for(const [j,{arco,lengua}] of orales){
      // La marca de cierre prevalece sobre la energía. La componente
      // acústica refuerza sílabas sonoras sin abrir una pausa o una /p/.
      const energia=cues.energy?.[f],a=fila[2*j]
      const t=energia===undefined?a:clamp(.75*a+.25*energia*suave(a/.13)*(1-valores[k+1]))
      // En una boca corta respecto a las órbitas la rotación útil se
      // agota antes. Conservar ceros de cierre y límites de la cavidad.
      const estrecha=!existentes.get(mouths[j])?.hocico&&oblicua&&eyes.length===2&&mouths[j].kind==='lips'&&
        mouths[j].width<.56*Math.abs(eyes[0].center[0]-eyes[1].center[0])
      const abierta=estrecha?t+.66*t*(1-t)*suave(t/.24):t
      fila[2*j]=abierta
      fila[arco]=4*abierta*(1-abierta)
      fila[lengua]=orales.get(j).nativa?.cierre?1-abierta:valores[k+5]*suave(t/.32)
    }
    for(const i of activos)w.push(fila[i])
  }
  clip.name='dialogo'
  clip.channels.push({sampler:clip.samplers.length,target:{node:nodo,path:'weights'}})
  clip.samplers.push({input,output:atributo(new Float32Array(w),'SCALAR'),interpolation:'LINEAR'})
  doc.animations.push(clip)
  const bytes=io.cerrar()
  return {bytes,report:{anatomy,controls:disponibles,omittedControls:omitidos,orbits,gazeLimit,refined:gazeLimit-original,nodo,clip:'dialogo',clips:doc.animations.map(c=>c.name),frames:tiempos.length,
    oral,campos:existentes.get(mouths[0])?.campos,contraste,superficies,ajusteFacial:{apertura,radioOcular,margenOcular},oclusores:orbitas.oclusores?.size??0,
    tissues:tejidos?.informe,duration:duracion,fps,bytes:bytes.length,energy:!!cues.energy,cuts:cortes.map(c=>c.bordes.length),affected:activos.map(i=>formas[i].size+interior.delta[i].size)}}
}

