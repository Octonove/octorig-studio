import {BufferGeometry,BufferAttribute,Vector3} from 'three'
import {verificar} from './face-glb.js'
import {faceControls,suave} from './face-voice.js'
import {regiones,separarMalla,resumenMalla} from './face-mesh.js'
import {contactoFacial} from './face-contact.js'
import {reconstruir} from './face-cavity.js'
import {anatomia} from './face-anatomy.js'
import {crearParpados} from './face-lids.js'
import {integrarParpados} from './lid-skin.js'
export {ajustarCierre} from './face-deform.js'

export const orcFaceProfile=Object.freeze({
  mouth:[0,1.88355,.1595],eye:[.042,1.970,.118],scale:1,head:'Head',body:'idle',teeth:true
})
const suma=(a,b)=>a.map((x,i)=>x+b[i])
const escalar=(a,k)=>a.map(x=>x*k)
const mezclar=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
const normal=v=>escalar(v,1/(Math.hypot(...v)||1))
const tabla=()=>faceControls.map(()=>new Map())
function registrar(tabla,i,lista){
  for(let k=0;k<lista.length;k++){
    const v=lista[k]
    if(v&&v.some(x=>x!==0))tabla[k].set(i,v)
  }
}
function guardarFormas(io,tabla,n){
  return tabla.map(m=>({POSITION:io.forma(n,m)}))
}

// Distancias internas en milímetros de referencia, independientes del tamaño del personaje.
export function construirSuperficie(io,perfil,origenGLB,superficie3D,claves){
  const {doc,leer,atributo}=io
  const {mouth,eye,scale,head,teeth}=perfil
  const automatico=perfil.auto===true
  const unidad=automatico?perfil.mouthWidth/48:scale/1000
  const local=q=>escalar(q.map((x,i)=>x-mouth[i]),1/unidad)
  const mundo=q=>suma(mouth,escalar(q,unidad))
  const ojo=local(eye)
  const nodo=doc.nodes.findIndex(n=>n.mesh===0)
  const m=doc.meshes?.[0],p=m?.primitives?.[0]
  verificar(doc.meshes?.length===1&&m.primitives.length===1&&p.indices!==undefined&&
    !p.targets&&!m.weights&&(p.mode??4)===4&&doc.nodes.filter(n=>n.mesh===0).length===1,
    'Se requiere una sola malla de triángulos indexada sin gestos anteriores')
  const piel=doc.skins?.[doc.nodes[nodo].skin]
  const cabeza=piel?.joints.findIndex(id=>doc.nodes[id]?.name===head)
  verificar(cabeza>=0,'Falta la articulación de la cabeza')
  const tipos={POSITION:'VEC3',NORMAL:'VEC3',TEXCOORD_0:'VEC2',JOINTS_0:'VEC4',WEIGHTS_0:'VEC4'}
  if(automatico&&p.attributes.TEXCOORD_0===undefined)delete tipos.TEXCOORD_0
  if(automatico&&p.attributes.COLOR_0!==undefined)tipos.COLOR_0=doc.accessors[p.attributes.COLOR_0].type
  verificar(Object.keys(p.attributes).every(k=>Object.hasOwn(tipos,k)),'Atributos de malla no compatibles con la separación de labios')
  const datos={}
  for(const [k,tipo] of Object.entries(tipos)){
    const a=leer(p.attributes[k],tipo,k==='JOINTS_0'?[5121,5123]:[5126])
    datos[k]={a,d:Number(tipo.at(-1)),extra:[]}
  }
  const originales=datos.POSITION.a.length/3,origen=leer(p.indices,'SCALAR',[5121,5123,5125])
  verificar(originales<=1000000&&origen.length<=6000000&&origen.length%3===0&&origen.every(i=>i<originales)&&
    Object.values(datos).every(({a,d})=>a.length===d*originales),'Índices o atributos incompatibles')
  const auto=automatico?anatomia(perfil,datos,origen):null
  const pos=datos.POSITION.a,n=pos.length/3,indices=auto?.indices??origen
  const malla=superficie3D&&auto?separarMalla(datos,indices,perfil,auto.plano,superficie3D):null
  const contacto=malla?contactoFacial(perfil,unidad,claves,superficie3D.vista):null
  const plano=i=>auto?auto.plano(pos[3*i]):mouth[1]
  const punto=i=>[(pos[3*i]-mouth[0])/unidad,(pos[3*i+1]-mouth[1])/unidad,(pos[3*i+2]-mouth[2])/unidad]
  const lado=new Map(),vertices=new Map(),bordes=[]
  const cortar=auto?.boca.cortar??true
  const compacta=auto?.boca.compacta??false
  const caras=cortar?new Uint32Array(indices.length+60000):indices
  let cursor=cortar?0:indices.length
  const cache=new Map()
  // Cada intersección se comparte entre triángulos contiguos, pero tiene dos
  // copias independientes. Los labios pueden abrirse sin estirar la textura del surco.
  function linea(a,b){
    if(a>b)[a,b]=[b,a]
    const key=a*n+b
    if(cache.has(key))return cache.get(key)
    const A=punto(a),B=punto(b)
    const ya=auto?pos[3*a+1]-plano(a):A[1],yb=auto?pos[3*b+1]-plano(b):B[1]
    const u=ya/(ya-yb)
    const q=mezclar(A,B,u)
    if(!auto)q[1]=0
    const pesos=new Map()
    for(const [i,t] of [[a,1-u],[b,u]])for(let k=0;k<4;k++){
      const j=datos.JOINTS_0.a[4*i+k]
      pesos.set(j,(pesos.get(j)??0)+t*datos.WEIGHTS_0.a[4*i+k])
    }
    const mayores=[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,4)
    while(mayores.length<4)mayores.push([0,0])
    const total=mayores.reduce((s,j)=>s+j[1],0)
    const par={q}
    if(auto)par.piel={juntas:mayores.map(j=>j[0]),pesos:mayores.map(j=>j[1]/total)}
    for(const signo of [1,-1]){
      const i=n+vertices.size
      par[signo]=i
      lado.set(i,signo)
      vertices.set(i,q)
      for(const [k,dato] of Object.entries(datos)){
        const {a:val,d,extra}=dato
        if(k==='JOINTS_0')extra.push(...mayores.map(j=>j[0]))
        else if(k==='WEIGHTS_0')extra.push(...mayores.map(j=>j[1]/total))
        else {
          const vector=mezclar([...val.subarray(a*d,a*d+d)],[...val.subarray(b*d,b*d+d)],u)
          extra.push(...(k==='NORMAL'?normal(vector):vector))
        }
      }
    }
    cache.set(key,par)
    return par
  }
  if(cortar)for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    const ya=plano(a),yb=plano(b),yc=plano(c)
    if((pos[3*a+1]>=ya&&pos[3*b+1]>=yb&&pos[3*c+1]>=yc)||
       (pos[3*a+1]<ya&&pos[3*b+1]<yb&&pos[3*c+1]<yc)||
       ![a,b,c].some(i=>Math.abs(pos[3*i]-mouth[0])<(auto?27:25)*unidad&&
       pos[3*i+2]>mouth[2]-(auto?19:10)*unidad&&(!auto||pos[3*i+2]<mouth[2]+19*unidad))){
      caras[cursor++]=a;caras[cursor++]=b;caras[cursor++]=c
      continue
    }
    const superior=[],inferior=[],cortes=[]
    for(const [v,w] of [[a,b],[b,c],[c,a]]){
      const arriba=pos[3*v+1]>=plano(v)
      ;(arriba?superior:inferior).push(v)
      if(arriba!==(pos[3*w+1]>=plano(w))){
        const corte=linea(v,w)
        cortes.push(corte)
        superior.push(corte[1])
        inferior.push(corte[-1])
      }
    }
    verificar(cursor+9<=caras.length,'Demasiados cruces en la apertura')
    for(const poligono of [superior,inferior]){
      for(let k=2;k<poligono.length;k++){
        caras[cursor++]=poligono[0]
        caras[cursor++]=poligono[k-1]
        caras[cursor++]=poligono[k]
      }
    }
    bordes.push(cortes.sort((a,b)=>a.q[0]-b.q[0]))
  }
  let ancho=24
  if(cortar){
    verificar(bordes.length>=2,'No hay suficientes triángulos en la línea de labios')
    const maxX=Math.max(...Array.from(vertices.values(),v=>v[0]))
    const minX=Math.min(...Array.from(vertices.values(),v=>v[0]))
    verificar(maxX>17&&minX< -17,'Revisa el centro de labios, la escala y la orientación')
    ancho=Math.min(24,maxX-1,-minX-1)
  }

  // Las defensas nacen en la encía inferior. Se mantienen solidarias al giro
  // mandibular mientras el borde de la boca se relaja hacia las comisuras.
  function deformarManual([x,y,z],signo){
    const a=Math.abs(x)
    const mascara=suave(90,52,a)*suave(-103,-37,z)*suave(-97,-55,y)
    const boca=suave(ancho,ancho*.66,a)
    const labio=boca*suave(26,9,Math.abs(y))*suave(-18,-5,z)
    const superior=signo===1
    const colmillo=suave(18,27,a)*suave(72,58,a)*suave(-42,-17,z)*suave(48,28,y)
    // Los dos bordes se reúnen en cada extremo de la incisión. La transición
    // redondeada reparte parte del recorrido entre labio superior e inferior.
    const abertura=Math.max(0,1-(a/ancho)**2)**.71
    const union=.49+.51*suave(ancho-1,ancho+11,a)
    const borde=superior?union*(1-abertura):union+(1-union)*abertura
    const transicion=suave(19,1,Math.abs(y))*suave(-27,-9,z)
    const maxilar=(superior?colmillo:1)*(1-transicion)+borde*transicion
    const giro=.151
    const factor=mascara*maxilar
    const arriba=superior?1:0
    const apertura=labio*arriba*abertura
    const presion=suave(0,8,Math.abs(y))
    const dx=Math.abs(x)-ojo[0],dy=y-ojo[1]
    const cuenca=suave(33,13,Math.abs(dx))*suave(-22,-1,z-ojo[2])
    const parpado=cuenca*suave(30,8,Math.abs(dy))
    const frente=cuenca*suave(42,8,Math.abs(dy-24))
    const expresion=suave(-4,7,dy)
    const d=[
      [0,factor*((Math.cos(giro)-1)*(y-13)-Math.sin(giro)*(z+119))+apertura*2.7,
        factor*((y-13)*Math.sin(giro)+(Math.cos(giro)-1)*(z+119))-.55*labio],
      [0,labio*presion*(superior?-1.35:1.6),labio*1.6],
      [-x*labio*.24,labio*presion*(superior?.6:-.6),labio*7],
      [x*labio*.17,labio*suave(4,17,a)*2.3,-1.2*labio],
      [0,labio*(1-arriba)*1.6,labio*(1-arriba)*-3.1],
      null,
      [0,parpado*(3.3-11*expresion),parpado*2.3],
      [0,frente*6.4,frente*1.5],null,null,
      [0,frente*(x>0?6.4:-3.7),0]
    ]
    return d.map(v=>v&&escalar(v,unidad))
  }
  const deformar=auto?(q,lado)=>auto.deformar(q,lado,ancho):deformarManual
  const morfos=tabla()
  for(let i=0;i<n;i++){
    if(auto?!auto.cerca(...punto(i)):(Math.abs(pos[3*i]-mouth[0])>unidad*95||pos[3*i+2]<mouth[2]-unidad*105||
      pos[3*i+1]<mouth[1]-unidad*100||pos[3*i+1]>eye[1]+unidad*75))continue
    const q=punto(i),d=deformar(q,pos[3*i+1]>=plano(i)?1:-1)
    registrar(morfos,i,contacto?contacto.ajustar(q,d,malla.clase[i]):d)
  }
  if(contacto)for(const par of cache.values()){
    const q=par.q
    par.alto=contacto.ajustar(q,deformar(q,1),6)
    par.bajo=contacto.ajustar(q,deformar(q,-1),11)
    contacto.par(q,par.bajo,par.alto)
    registrar(morfos,par[1],par.alto)
    registrar(morfos,par[-1],par.bajo)
  }
  else for(const [i,q] of vertices)registrar(morfos,i,deformar(q,lado.get(i)))
  if(auto&&!cortar)verificar(morfos[0].size>3&&morfos[1].size>3,'No hay suficiente superficie móvil sobre el mentón')
  const superficie=new BufferGeometry()
  const necesitaTangentes=!!doc.materials?.[p.material]?.normalTexture
  for(const [k,{a,extra}] of Object.entries(datos)){
    const combinado=new a.constructor(a.length+extra.length)
    combinado.set(a)
    combinado.set(extra,a.length)
    const attr={POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv'}[k]
    if(necesitaTangentes&&attr)superficie.setAttribute(attr,new BufferAttribute(combinado,k==='TEXCOORD_0'?2:3))
    p.attributes[k]=atributo(combinado,tipos[k],{rango:k==='POSITION',target:34962,sustituir:p.attributes[k]})
  }
  p.indices=atributo(caras.subarray(0,cursor),'SCALAR',{target:34963,sustituir:p.indices})
  if(necesitaTangentes){
    superficie.setIndex(new BufferAttribute(caras.subarray(0,cursor),1))
    superficie.computeTangents()
    const {tangent,normal}=superficie.attributes,vector=new Vector3(),eje=new Vector3()
    for(let i=0;i<tangent.count;i++){
      vector.fromBufferAttribute(tangent,i)
      if(!(vector.lengthSq()>.5)){
        vector.fromBufferAttribute(normal,i)
        eje.set(0,1,0)
        if(Math.abs(vector.y)>.9)eje.set(1,0,0)
        vector.cross(eje).normalize()
        tangent.setXYZW(i,vector.x,vector.y,vector.z,1)
      }
    }
    p.attributes.TANGENT=atributo(tangent.array,'VEC4',{target:34962})
  }
  const integrados=auto?.lids?integrarParpados(perfil,superficie3D,pos,indices,morfos,claves):null
  p.targets=guardarFormas(io,morfos,n+vertices.size)

  // Interior de la cara. Colores lineales y una primitiva independiente de
  // la textura de piel, unida al mismo hueso y a los mismos pesos de gesto.
  const xyz=[],normales=[],colores=[],tri=[],juntas=[],pesos=[]
  const formas=tabla()
  let claseActiva=0,cavidad
  const ids=[]
  const etiquetar=id=>{claseActiva=id}
  function anadir(q,nor,rgb,delta,influencias){
    const i=xyz.length/3
    ids.push(claseActiva)
    xyz.push(...mundo(q))
    normales.push(...normal(nor))
    colores.push(...rgb.map(c=>Math.min(1,Math.max(0,c))))
    if(influencias){
      juntas.push(...influencias.juntas)
      pesos.push(...influencias.pesos)
    }else{
      juntas.push(cabeza,0,0,0)
      pesos.push(1,0,0,0)
    }
    registrar(formas,i,delta)
  }
  function rejilla(u,v,fn){
    const base=xyz.length/3
    for(let j=0;j<=v;j++)for(let i=0;i<=u;i++){
      fn(i/u,j/v)
      if(i&&j){
        const d=base+j*(u+1)+i
        tri.push(d-u-2,d-u-1,d,d-u-2,d,d-1)
      }
    }
  }
  if(contacto&&cortar){
    cavidad=reconstruir({bordes,contacto,unidad,ancho,perfil,rejilla,anadir,volumen,etiquetar})
  }else for(const par of bordes){
    rejilla(1,compacta?12:6,(s,t)=>{
      const q=par[s].q
      const a=deformar(q,-1),b=deformar(q,1)
      const borde=Math.abs(2*t-1)
      const profundidad=1-borde**4
      const curvatura=suave(ancho+1,ancho*.56,Math.abs(q[0]))
      const d=a.map((v,k)=>v&&mezclar(v,b[k],t))
      if(compacta){
        // En una barba o entre dientes ya pintados el hueco disponible
        // acaba en seguida. Un paladar poco profundo unido a la costura
        // evita mostrar la siguiente capa de piel al bajar la mandíbula.
        const lengua=suave(.57,.16,Math.abs(q[0]/ancho))*
          suave(.22,.015,Math.abs(t-.22))*curvatura*profundidad
        const tono=mezclar([.006,.0014,.002],[.11,.021,.028],lengua)
        const color=mezclar(tono,[.08,.015,.013],borde**8)
        const z=q[2]-curvatura*profundidad*(.93-.29*lengua)
        const punta=escalar([0,lengua*.82,lengua*.32],unidad)
        d[5]=d[5]?suma(d[5],punta):punta
        anadir([q[0],q[1],z],[0,.44-t,1],color,d,par[s].piel)
        return
      }
      const color=mezclar([.005,.0015,.0013],[.071,.015,.013],borde**6)
      const pos=[q[0],q[1]+(2*t-1)*curvatura*profundidad*6,q[2]-curvatura*profundidad*27]
      anadir(pos,[0,1-2*t,1],color,d,par[s].piel)
    })
  }
  function volumen(centro,radios,color,expo,delta){
    const pot=n=>Math.sign(n)*Math.abs(n)**expo
    rejilla(18,10,(u,v)=>{
      const a=2*Math.PI*u,h=(v-.5)*Math.PI
      const dir=[Math.cos(h)*Math.sin(a),Math.sin(h),Math.cos(h)*Math.cos(a)]
      const q=centro.map((x,k)=>x+radios[k]*pot(dir[k]))
      const nor=dir.map((x,k)=>Math.sign(x)*Math.abs(x)**(2-expo)/radios[k])
      anadir(q,nor,escalar(color,.84+.15*Math.max(0,dir[2])),delta)
    })
  }
  if(!contacto&&teeth&&cortar&&!compacta){
    for(let i=0;i<6;i++){
      const x=(i-2.5)*6.45
      const y=2.55+Math.abs(x)*.079+.32*Math.sin(i*1.77)
      const d=[]
      d[0]=[0,.9*unidad,0]
      if(auto){
        // Las comisuras profundas pueden quedar por detrás del arco dental.
        // Dejar margen hasta la piel en toda la anchura de cada incisivo.
        let z=-10.7-x*x*.018
        for(const q of vertices.values())if(Math.abs(q[0]-x)<3.5)z=Math.min(z,q[2]-8.5)
        volumen([x,y,z],[3.19,5.6+.17*Math.cos(i*2.35),2.7],[.58,.48,.35],.48,d)
      }
      else volumen([x,y,-10.7-x*x*.013],[3.12,6+.27*Math.cos(i*2.35),2.85],[.265,.188,.098],.56,d)
    }
  }
  if(!contacto&&cortar&&!compacta){
    const lengua=[]
    lengua[0]=escalar([0,auto?-10*auto.mandibula:-13,-2],unidad)
    lengua[5]=escalar([0,7,3.8],unidad)
    volumen([0,-5,-19],[16,5.3,7],[.115,.023,.027],.9,lengua)
  }
  if(auto)auto.crearOjos(rejilla,anadir)
  else for(const lado of [-1,1]){
    // La córnea se modela dentro de la abertura palpebral. El iris se mueve
    // con el centro mientras los extremos de la abertura permanecen sujetos.
    rejilla(72,28,(u,v)=>{
      const t=2*u-1,contorno=Math.pow(Math.max(0,1-t*t),.72)
      const x=t*15.3,y=(v-.5)*9.1*contorno
      const q=[lado*ojo[0]+x, ojo[1]+y+lado*x*.12, ojo[2]+8-7*t*t-.041*y*y-2*lado*t]
      const r=Math.hypot(x+lado*1.65,y-.78)
      const iris=mezclar([.49,.18,.025],[.061,.018,.002],suave(3.2,5.72,r))
      const esclerotica=escalar([.135,.098,.067],.24+.74*contorno)
      let color=mezclar(iris,esclerotica,suave(5.82,6.35,r))
      color=mezclar(color,[.005,.002,.001],suave(3.34,2.74,r))
      color=escalar(color,(.21+.79*suave(1,.55,v))*(.5+.5*suave(0,.13,v)))
      color=mezclar(color,[2.6,2.1,1.58],suave(.99,.31,Math.hypot(x+lado*1.65+1.7,y-1.86)))
      const d=[]
      d[6]=escalar([0,-y-1.6,-12],unidad)
      d[8]=escalar([2.35*contorno,0,0],unidad)
      d[9]=escalar([-2.35*contorno,0,0],unidad)
      anadir(q,[t*.8+lado*.22,y*.063,1],color,d)
    })
  }
  etiquetar(15)
  const lids=auto?.lids?integrados??crearParpados(perfil,origenGLB??{pos,tri:indices,color:datos.COLOR_0?.a,
    stride:datos.COLOR_0?.d,doc,p},rejilla,anadir,local):null
  if(tri.length){
    doc.materials??=[]
    const material=doc.materials.push({name:'Interior y mirada',doubleSided:true,
      pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.69}})-1
    const attr=(a,t,rango=false)=>atributo(new Float32Array(a),t,{rango,target:34962})
    m.primitives.push({material,indices:atributo(new Uint32Array(tri),'SCALAR',{target:34963}),
      attributes:{POSITION:attr(xyz,'VEC3',true),NORMAL:attr(normales,'VEC3'),COLOR_0:attr(colores,'VEC3'),
        JOINTS_0:atributo(new Uint16Array(juntas),'VEC4',{target:34962}),WEIGHTS_0:attr(pesos,'VEC4')},
      targets:guardarFormas(io,formas,xyz.length/3)})
  }
  let mesh
  if(malla){
    const labels=new Float32Array(n+vertices.size)
    labels.set(malla.clase)
    for(const [i,s] of lado)labels[i]=s===1?6:11
    const adjuntar=(primitiva,valores)=>{primitiva.attributes._OCTO_REGION=atributo(valores,'SCALAR',{target:34962})}
    adjuntar(p,labels)
    if(ids.length)adjuntar(m.primitives[1],new Float32Array(ids))
    mesh={...malla.medidas,etiquetas:regiones,exterior:resumenMalla(labels,caras.subarray(0,cursor)),interior:resumenMalla(ids,tri)}
    m.extras={...m.extras,octoluzRegions:regiones}
  }
  m.extras={...m.extras,targetNames:faceControls}
  m.weights=faceControls.map(()=>0)
  return {nodo,...mesh?{mesh,cavity:cavidad,contact:contacto.info}:{},verticesOriginales:originales,verticesLabios:vertices.size,verticesInterior:xyz.length/3,segmentosBoca:bordes.length,
    ...auto?{verticesRefinados:n-originales,ojos:auto.eyes,curvaLabios:perfil.curve??0,
      modoBoca:auto.boca.mode,aperturaNueva:cortar,verticesMandibula:morfos[0].size,...lids?{lids}:{}}:{}}
}
