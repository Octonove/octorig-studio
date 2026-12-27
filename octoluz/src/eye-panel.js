// SPDX-License-Identifier: MIT
import {arcoNecesario} from './ajuste-031.js'
// Cierre sobre globos elipsoidales desconectados. No se requiere que el
// iris, las pestañas, los reflejos y la piel formen una frontera común.
import {cavidad} from './eye-cuenca.js'
import {unirPiel} from './eye-union.js'
import {superficie} from './eye-support.js'
import {epidermis} from './eye-skin.js'
import {techoTriangulo} from './eye-clearance.js'

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const mezcla=(a,b,t)=>a+(b-a)*t
const unit=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d)}
const ancho=80,bandas=14

// En una cara vista en escorzo, el píxel frontal puede caer detrás del
// hocico al separarse unas décimas del eje. Elegir la vista de menor
// pendiente local que todavía observa el polo y los ocho puntos del limbo.
export function ejeDeApoyo(pos,tri,o,marco){
  const {center,width:w,height:h}=o
  let minimo=Infinity,elegido=0
  const oblicua=o.evidence?.semantic==='órbita en varias vistas'
  for(const a of (oblicua?[0,16,-16,34,-34,53,-53,74,-74,89,-89]:[0,16,34,53,74,89])){
    const yaw=oblicua?a:a*Math.sign(center[0]),e=marco(yaw)
    const [x,y,z]=e.local(center)
    const r=superficie(yaw?e.rotar(pos,3):pos,tri,pos.length/3,{x,y,z,w,h})
    if(!r)continue
    const base=r(0,0)?.d
    if(!(Math.abs(base-z)<.26*w))continue
    let costo=Math.abs(base-z)/w+.0004*Math.abs(a)
    for(let i=0;i<8;i++){
      const t=i*Math.PI/4,q=r(.51*Math.cos(t),.51*Math.sin(t))
      costo+=q?Math.min(1,Math.abs(q.d-base)/w)/8:.25
    }
    if(costo<minimo){minimo=costo;elegido=yaw}
  }
  return elegido
}

// La semilla debe pertenecer a un volumen local, no al cráneo o a un
// detalle plano. Medir su elipse frontal y la inclinación de las comisuras
// también cuando la detección sólo abarca el diámetro de la pupila.
export function medirLente(pos,tri,n,grupos,o){
  const {w,h,x,y,z}=o
  if(o.esfera||o.fijo||!Number.isFinite(w+h)||!(w>0&&h>0))return
  const proy=superficie(pos,tri,n,o,[],.31)
  if(!proy)return
  const muestras=new Map()
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const t=proy(i*.107,j*.107)
    if(!t||Math.abs(t.d-z)>.28*w)continue
    const id=grupos.grupo[t.a]
    muestras.set(id,(muestras.get(id)||0)+1)
  }
  const [id,apoyos]=[...muestras].sort((a,b)=>b[1]-a[1])[0]??[]
  if(id===undefined||apoyos<5)return
  const c=grupos.cajas.get(id)
  const W=c[3]-c[0],H=c[4]-c[1],D=c[5]-c[2],X=c[0]+W/2,Y=c[1]+H/2
  if(c[6]<24||W<.72*w||W>(o.completo?1.3:2.8)*w||H<.65*h||H>2.55*h||D<.15*W||D>1.43*W||
    W<.64*H||W>3.1*H||Math.abs(X-x)>.16*W||Math.abs(Y-y)>.18*H)return
  let xy=0,xx=0
  const ids=[]
  for(let i=0;i<n;i++)if(grupos.grupo[i]===id){
    ids.push(i)
    xy+=(pos[i*3]-X)*(pos[i*3+1]-Y)
    xx+=(pos[i*3]-X)**2
  }
  const pendiente=clamp(xy/(xx||1),-.42,.42)
  let alto=0
  for(const i of ids)alto=Math.max(alto,2*Math.abs(pos[3*i+1]-Y-pendiente*(pos[3*i]-X)))
  if(alto<.57*H||alto>1.28*H)return
  let excesos=0
  for(const i of ids){
    const u=pos[3*i]-X,v=pos[3*i+1]-Y-u*pendiente
    if(Math.hypot(u/W,v/alto)>.515)excesos++
  }
  if(excesos>.085*ids.length)return
  const frontal=proy(0,0)
  if(!frontal||Math.abs(frontal.d-z)>.1*W)return
  const volumen={center:[X,Y,(c[5]+c[2])/2],radii:[W/2,H/2,D/2],vertices:c[6]}
  return {x:X,y:Y,z,w:W,h:alto,rx:W*.555,ry:H*.563,pendiente,preserved:volumen,separado:true,
    aislado:i=>grupos.grupo[i]===id,componente:i=>grupos.grupo[i],id,apoyos}
}

// Para cada meridiano se ajustan dos parábolas que comparten una sutura.
// Los datos se muestrean en la escena total (incluidas pestañas y brillos).
// La profundidad cuadrática se puede representar con solo dos morphs, sin
// reemplazar la superficie ni el color del globo durante la actuación.
export function cerrarLente(datos,tri,n,o,mapa,insertar){
  const {x,y,z,w,h,pendiente,aislado}=o
  const omitir=(motivo,valor)=>{o.diagnostico?.push({motivo,valor})}
  const proyeccion=[]
  const rayo=superficie(datos.POSITION.a,tri,n,o,proyeccion,.88)
  if(!rayo)return omitir('presupuesto')
  const color=epidermis(datos,tri,n,o,mapa)
  if((datos.COLOR_0||mapa)&&!color)return omitir('material')
  const anclados=new Set(),filas=[]
  let costuras=0
  const muestrear=(u,v)=>{
    let t=rayo(u,v)
    // Una isla con UV partidos puede perder el rayo exactamente sobre una
    // arista. Solo aceptar una costura submilimétrica si hay dos planos
    // de apoyo coincidentes a ambos lados, en dos diámetros distintos.
    if(!t&&(o.irregular||o.adaptada)&&costuras<24){
      for(const r of [.00008,.00075,.003]){
        const testigos=[]
        for(let i=0;i<4;i++){
          const x=r*Math.cos(i*Math.PI/4),y=r*Math.sin(i*Math.PI/4)
          const a=rayo(u+x,v+y),b=rayo(u-x,v-y)
          if(a&&b&&Math.abs(a.d-b.d)<.018*w)testigos.push(a,b)
        }
        if(testigos.length<4)continue
        const z=testigos.map(a=>a.d)
        if(Math.max(...z)-Math.min(...z)>.024*w)continue
        t=testigos.sort((a,b)=>b.d-a.d)[0];costuras++;break
      }
    }
    if(!t)return null
    for(const k of [t.a,t.b,t.c])anclados.add(k)
    return t
  }
  const lados=[-1,1]
  const adaptada=o.adaptada,radio=adaptada?.608:.55
  const texturizada=(o.continua||o.irregular||o.preserved)&&!!mapa
  const recorte=o.recorte,margen=o.margenOcular??0
  const cuenca=o.alivio?cavidad(datos,tri,n,mapa,rayo,o):undefined
  const aliviar=o.alivio&&(!!cuenca||o.irregular)
  // El puente exterior rebaja el escalón. Conservar el margen del arco en movimiento.
  const extra=margen
  let superficieVisible=0,ocupadas=0
  for(let i=0;i<=ancho;i++){
    const a=-Math.cos(i*Math.PI/ancho),u=recorte?mezcla(recorte.izq,recorte.der,(a+1)*.5):radio*a,r=Math.sqrt(1-a*a)
    let b=u*w/h*pendiente,raiz=(adaptada?.625:.561)*r
    if(recorte){
      const maximo=recorte.leer(u),base=-(o.inferior??.585)*r
      const tope=Math.max(base+.124*r,Math.min(maximo,.59*r))
      b=(base+tope)*.5;raiz=(tope-base)*.5
    }
    const sutura=b-(recorte?.138*raiz:(adaptada?.116:.067)*r*r)
    const columna={u,b,r,sutura,lados:[]}
    const centro=muestrear(u,sutura)
    if(!centro||Math.abs(centro.d-z)>1.04*w)return omitir('centro')
    columna.z=(centro.d-z)/w+(adaptada?.016:.022)+extra
    for(const lado of lados){
      const borde=b+lado*raiz
      const alcance=borde-sutura
      const puntos=[]
      for(let j=0;j<=32;j++){
        const s=j/32,v=sutura+s*alcance
        const hit=muestrear(u,v)
        if(!hit||Math.abs(hit.d-z)>1.12*w)return omitir('borde',[u,v,hit?(hit.d-z)/w:null])
        const d=(hit.d-z)/w
        if(aislado(hit.a))superficieVisible++
        ocupadas++
        puntos.push({s,v,d,hit})
      }
      const base=(adaptada?puntos.at(-1).d+.006:Math.max(...puntos.slice(-4).map(q=>q.d))+.015)+extra
      const zona={lado,alcance,borde,puntos,base}
      columna.lados.push(zona)
    }
    if(adaptada&&r>0){
      // Si el escaneo hunde el centro del ojo, la piel cerrada tiende
      // un puente entre las dos raíces. Evita introducir el pliegue en
      // el hueco. El iris original no cambia de posición ni de volumen.
      const [abajo,arriba]=columna.lados
      const proporcion=-abajo.alcance/(arriba.alcance-abajo.alcance)
      const secante=mezcla(abajo.base,arriba.base,proporcion)
      columna.puente=Math.max(0,secante-columna.z)
      if(columna.puente>.32)return omitir('puente',columna.puente)
      columna.z+=columna.puente
    }
    filas.push(columna)
  }
  if(!o.continua&&superficieVisible<.18*ocupadas)return omitir('visibilidad',superficieVisible/ocupadas)
  // Cota conservadora en las columnas adyacentes. La caída permitida se
  // expresa en unidades del ancho físico, también en mallas reducidas.
  const cerca=(i,f)=>Math.max(...filas.slice(Math.max(0,i-2),i+3).map(f))
  const datosIniciales=filas.map((col,i)=>({
    centro:Math.max(col.z,cerca(i,q=>q.z)-.017),
    lados:col.lados.map((p,j)=>Math.max(p.base,cerca(i,q=>q.lados[j].base)-.026))
  }))
  let maxArco=0,elevacion=0
  for(const [i,col] of filas.entries()){
    col.z=datosIniciales[i].centro
    for(const [j,l] of col.lados.entries()){
      l.base=datosIniciales[i].lados[j]
      if(adaptada){
        // Acotar la variación de pendiente del arco. Si un pliegue abrupto
        // obligase a doblar el paño contra sí mismo, repartir su altura
        // mínima entre raíz y sutura por proyección sobre cada restricción.
        const radioArco=(cuenca?.075:.12)*Math.abs(l.alcance)*h/w
        for(const {s,d} of l.puntos){
          const margen=.006+.009*(1-s*s)
          const falta=d+margen-mezcla(col.z,l.base,s)-4*radioArco*s*(1-s)
          if(falta<=0)continue
          const ajuste=falta/(s*s+(1-s)**2)
          l.base+=ajuste*s
          col.z+=ajuste*(1-s)
        }
        elevacion=Math.max(elevacion,l.base-l.puntos.at(-1).d,col.z-(col.puente||0)-l.puntos[0].d)
        if(elevacion>.085)return omitir('alzado',elevacion)
        l.arco=o.rescate?arcoNecesario(l.puntos,col.z,l.base,radioArco):radioArco
        maxArco=Math.max(maxArco,l.arco)
        continue
      }
      // Descartar los extremos en el cociente, acotar la esquina aumentando
      // en su lugar la profundidad común. Evita un vértice puntiagudo.
      for(const q of l.puntos.slice(0,4))
        col.z=Math.max(col.z,(q.d+.013-q.s*l.base-.094*4*q.s*(1-q.s))/(1-q.s))
      let arco=0
      for(const {s,d} of l.puntos.slice(1,-1))
        arco=Math.max(arco,(d+.014-mezcla(col.z,l.base,s))/(4*s*(1-s)))
      maxArco=Math.max(maxArco,arco)
      l.arco=arco
    }
  }
  if(maxArco>.43)return omitir('arco',maxArco)
  const cota=filas.map((c,i)=>c.lados.map((l,j)=>Math.max(l.arco,cerca(i,q=>q.lados[j].arco)-.025)))
  // Las dos últimas cuñas laterales son solidarias y quedan cerradas en
  // reposo. Elevar ambas raíces al máximo exacto de la geometría incluida.
  let margenLateral=0
  for(let i=0;i<ancho;i++){
    if(!o.envolvente&&i>=3&&i<ancho-3)continue
    const a=filas[i],b=filas[i+1]
    const [p,q,t,u]=[a,b].flatMap(c=>c.lados.map(l=>({x:c.u,y:l.borde})))
    const techo=(Math.max(techoTriangulo(p,q,t,proyeccion,datos.POSITION.a),
      techoTriangulo(t,u,q,proyeccion,datos.POSITION.a))-z)/w+(o.envolvente?.006:.005)
    for(const col of [a,b]){
      margenLateral=Math.max(margenLateral,techo-col.z)
      col.z=Math.max(col.z,techo)
      for(const l of col.lados)l.base=Math.max(l.base,techo)
    }
  }
  // Limitar las estrías verticales conservando las cotas del obstáculo.
  // El promedio ponderado amortigua un punto alto hacia sus vecinos, pero
  // no permite que la nueva curva perfore la envolvente ya ajustada.
  function suavizar(leer,escribir){
    let valores=filas.map(leer)
    for(let k=0;k<12;k++)valores=valores.map((v,i)=>{
      if(!i||i===ancho)return v
      const t=(filas[i].u-filas[i-1].u)/(filas[i+1].u-filas[i-1].u)
      return Math.max(v,.48*v+.52*mezcla(valores[i-1],valores[i+1],t))
    })
    valores.forEach((v,i)=>escribir(filas[i],i,v))
  }
  suavizar(c=>c.z,(c,i,v)=>{c.z=v})
  for(const j of [0,1]){
    suavizar(c=>c.lados[j].base,(c,i,v)=>{c.lados[j].base=v})
    suavizar((c,i)=>cota[i][j],(c,i,v)=>{cota[i][j]=v})
  }
  const primero=datos.POSITION.a.length/3,mov=new Map(),arco=new Map()
  const caras=Array.from(tri),rejilla=[[],[]]
  const altura=(a,b,c,t)=>mezcla(a,b,t)+4*c*t*(1-t)
  for(const [i,col] of filas.entries()){
    for(const [j,l] of col.lados.entries()){
      const {u,r,sutura}=col,angulo=Math.atan2(l.lado*r,u/radio)
      const hit=l.puntos.at(-1).hit
      const fila=[],R=o.envolvente?Math.min(.008,cota[i][j]):cota[i][j]
      const abertura=recorte?clamp((.96-Math.abs(Math.cos(i*Math.PI/ancho)))/.08,0,1):
        clamp((radio-.004-Math.abs(u))/.02,0,1)
      for(let k=0;k<=bandas;k++){
        if(!r&&(k||j)){fila.push(j?rejilla[0][i][0]:fila[0]);continue}
        const f=k/bandas,s=1-f*(1-.985*abertura),t=1-f
        const v=sutura+s*l.alcance,d=altura(col.z,l.base,R,s)
        const vFin=sutura+t*l.alcance,dFin=altura(col.z,l.base,R,t)
        const xyz=[x+u*w,y+v*h,z+d*w]
        const dzdy=(l.base-col.z+4*R*(1-2*s))*w/((l.alcance||l.lado*.16)*h)
        const vecinos=[Math.max(0,i-1),Math.min(ancho,i+1)]
        const a=vecinos.map(q=>altura(filas[q].z,filas[q].lados[j].base,cota[q][j],s))
        const dzdx=(a[1]-a[0])/(filas[vecinos[1]].u-filas[vecinos[0]].u)
        const normal=unit([-clamp(dzdx,-1.7,1.7),-clamp(dzdy,-1.7,1.7),1])
        const id=insertar(datos,hit.a,hit.b,hit.j/Math.max(1e-8,hit.i+hit.j),xyz,normal)
        if(color){
          color.aplicar(id,angulo)
          if(texturizada&&datos.COLOR_0){
            color.transferir(id,u,l.lado,f)
            const {a,d}=datos.COLOR_0
            // En la piel continua el pliegue se oscurece gradualmente hacia
            // la sutura. Evitar una línea opaca del ancho de la pupila.
            const peso=(o.continua||o.preserved)?(l.lado>0?.49:.31):(l.lado>0?.77:.51)
            const surco=1-peso*(f**(o.preserved?16:11))*Math.sqrt(r)
            for(let c=0;c<3;c++)a[id*d+c]*=surco
          }else if(datos.COLOR_0&&k>=bandas-1){
            const {a,d}=datos.COLOR_0
            for(let c=0;c<3;c++)a[id*d+c]*=k===bandas?.32:.84
          }
        }
        fila.push(id)
        if(k&&r>0&&abertura){
          mov.set(id,o.inclinacion?[0,(vFin-v)*h,(dFin-d)*w]:[0,Math.fround(y+vFin*h)-Math.fround(xyz[1]),Math.fround(z+dFin*w)-Math.fround(xyz[2])])
          if(R>0)arco.set(id,[0,0,w*R*(s-t)**2])
        }
      }
      if(i){
        const prev=rejilla[j][i-1]
        const unir=(a,b,c)=>l.lado<0?caras.push(a,b,c):caras.push(a,c,b)
        for(let k=0;k<bandas;k++){
          if(i>1)unir(prev[k],fila[k],prev[k+1])
          if(i<ancho)unir(fila[k],fila[k+1],prev[k+1])
        }
      }
      rejilla[j].push(fila)
    }
  }
  // Las dos posiciones extremas delimitan la rotación máxima de un panel
  // que pasa por encima de un labio de malla muy inclinado. Volver a la
  // incisión clásica si el giro incoherente alcanza el 2 % del área.
  const invertida=areaInvertida(datos.POSITION.a,caras,tri.length,mov)
  if(invertida>.02){
    for(const {a,d} of Object.values(datos))a.length=primero*d
    return omitir('inversion',invertida)
  }
  if(datos.COLOR_0){
    // Interpolar los cambios de material a lo largo de la sutura. En la
    // raíz se conserva el tono del donante exterior, sin mover los UV.
    const {a,d}=datos.COLOR_0
    for(const lado of rejilla)for(let k=1;k<=bandas;k++){
      const c=lado.map(f=>a.slice(f[k]*d,f[k]*d+3))
      for(let i=1;i<ancho;i++){
        const s=c.slice(Math.max(1,i-6),Math.min(ancho,i+7))
        for(let l=0;l<3;l++)a[lado[i][k]*d+l]=mezcla(c[i][l],s.reduce((p,v)=>p+v[l],0)/s.length,k/bandas*(texturizada?.18:1))
      }
    }
  }
  const union=o.rescate&&(!o.continua||aliviar)?unirPiel(datos,o,rejilla,caras,proyeccion,rayo,color,anclados,insertar):undefined
  const info={union,cuenca,alivio:aliviar?{margenPrevio:margen,radio:cuenca?.075:undefined}:undefined,mode:o.continua?'surface-lids':'detached-lids',first:primero,count:datos.POSITION.a.length/3-primero,layers:bandas,
    anchors:2*(ancho+1),maxArc:maxArco*w,preserved:o.preserved,material:color?.info,
    support:{method:recorte?'occlusion-clipped/1':o.irregular?'component-meridians/1':adaptada?'bounded-meridians/2':'vertical-meridians/1',
      clipped:recorte?.cubiertos,margin:extra,columns:ancho+1,rows:33,visibleHits:superficieVisible,endpointLift:elevacion,costuras,
      envolvente:!!o.envolvente,bridge:Math.max(...filas.map(c=>c.puente||0)),samples:ocupadas,slope:pendiente,rays:ocupadas,cornerLift:margenLateral,closedTurn:invertida}}
  return {caras,mov,arco,info,anclados}
}

function areaInvertida(pos,caras,inicio,mov){
  const punto=(k,fin)=>{
    const i=caras[k],d=fin?mov.get(i):null
    return [pos[3*i]+(d?.[0]??0),pos[3*i+1]+(d?.[1]??0),pos[3*i+2]+(d?.[2]??0)]
  }
  const normal=(k,fin)=>{
    const a=punto(k,fin)
    const [x,y,z]=punto(k+1,fin).map((v,i)=>v-a[i])
    const [u,v,w]=punto(k+2,fin).map((v,i)=>v-a[i])
    return [y*w-z*v,z*u-x*w,x*v-y*u]
  }
  let area=0,invertida=0
  for(let k=inicio;k<caras.length;k+=3){
    const a=normal(k,false),b=normal(k,true),s=Math.hypot(...a)
    area+=s
    if(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]<=0)invertida+=s
  }
  return invertida/(area||1)
}
