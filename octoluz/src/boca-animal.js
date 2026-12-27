// SPDX-License-Identifier: MIT
// Boca de un hocico cerrado. La piel se corta por el surco que ya separa los labios, así que en reposo no
// cambia nada. La mandíbula gira con la mejilla cediendo tras la comisura, y el hueco se rellena con lo que
// el modelo no trae: borde del labio, encías, paladar, dientes y lengua.
import {refinar} from './face-anatomy.js'
import {project} from './face-view.js'
import {trazarHocico,paso,rejilla} from './hocico-trazo.js'

const lerp=(a,b,t)=>a+(b-a)*t
const mezclar=(a,b,t)=>a.map((v,k)=>lerp(v,b[k],t))
const recortar=(x,a,b)=>Math.max(a,Math.min(x,b))
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const unidad=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n)}

// El supervisor repite la cara con otros ajustes de ojos. El trazo solo depende de la malla.
const guardados=[]
function trazo(g,op){
  let h=0
  for(let i=0;i<g.pos.length;i+=997)h=(h*31+Math.fround(g.pos[i])*1e5)%2147483647
  const clave=[g.pos.length,g.tri.length,h,...op.boca,...op.ojos.flat()].join()
  let t=guardados.find(x=>x.clave===clave)
  if(!t){t={clave,valor:trazarHocico(g,op)};guardados.unshift(t);guardados.length=Math.min(3,guardados.length)}
  return t.valor
}

function suavizar(l,s){
  const r=Math.ceil(2.5*s)
  return l.map((_,i)=>{
    // En los extremos se refleja la línea para que no se acorte
    const q=[0,0,0];let k=0
    for(let j=-r;j<=r;j++){
      const w=Math.exp(-j*j/(2*s*s)),n=i+j,m=n<0?-n:n>=l.length?2*l.length-2-n:n
      if(!l[m])continue
      const p=n===m?l[m]:l[n<0?0:l.length-1].map((v,c)=>2*v-l[m][c])
      for(let c=0;c<3;c++)q[c]+=w*p[c]
      k+=w
    }
    return q.map(x=>x/k)
  })
}

function monticulo(){
  const h=[]
  return {get n(){return h.length},
    meter(c,v){let i=h.push([c,v])-1;while(i){const p=(i-1)>>1;if(h[p][0]<=h[i][0])break;[h[p],h[i]]=[h[i],h[p]];i=p}},
    sacar(){
      const r=h[0],u=h.pop()
      if(h.length){h[0]=u;let i=0;for(;;){let j=2*i+1;if(j>=h.length)break;if(j+1<h.length&&h[j+1][0]<h[j][0])j++;if(h[i][0]<=h[j][0])break;[h[i],h[j]]=[h[j],h[i]];i=j}}
      return r
    }}
}

// Vecinos de cada nodo con el peso de la cotangente, que reparte por superficie y no por número de aristas.
function grafo(n,caras,Q){
  const filas=Array.from({length:n},()=>new Map())
  for(let t=0;t<caras.length;t+=3)for(let k=0;k<3;k++){
    const a=caras[t+k],b=caras[t+(k+1)%3],c=caras[t+(k+2)%3]
    if(a===b||b===c||c===a)continue
    const u=[0,1,2].map(i=>Q[3*a+i]-Q[3*c+i]),v=[0,1,2].map(i=>Q[3*b+i]-Q[3*c+i])
    const x=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    const w=recortar((u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/(Math.hypot(...x)||1e-12),.05,4)
    filas[a].set(b,(filas[a].get(b)??0)+w);filas[b].set(a,(filas[b].get(a)??0)+w)
  }
  return filas
}
// Campo armónico entre los nodos fijos, por gradiente conjugado.
function difundir(filas,fijo){
  const n=filas.length,libre=[],pos=new Int32Array(n).fill(-1),x=new Float64Array(n)
  for(let i=0;i<n;i++){if(fijo[i]===fijo[i])x[i]=fijo[i];else if(filas[i].size){pos[i]=libre.push(i)-1}}
  const m=libre.length,diag=new Float64Array(m),b=new Float64Array(m),ini=new Int32Array(m+1),col=[],val=[]
  for(let k=0;k<m;k++){
    for(const [j,w] of filas[libre[k]]){diag[k]+=w;if(pos[j]>=0){col.push(pos[j]);val.push(w)}else b[k]+=w*x[j]}
    ini[k+1]=col.length
  }
  const y=new Float64Array(m).fill(.3),r=new Float64Array(m),z=new Float64Array(m),p=new Float64Array(m),q=new Float64Array(m)
  const A=(v,s)=>{for(let k=0;k<m;k++){let t=diag[k]*v[k];for(let e=ini[k];e<ini[k+1];e++)t-=val[e]*v[col[e]];s[k]=t}}
  A(y,q);let rz=0,tope=0
  for(let k=0;k<m;k++){r[k]=b[k]-q[k];z[k]=r[k]/diag[k];p[k]=z[k];rz+=r[k]*z[k];tope+=b[k]*b[k]/diag[k]}
  tope=1e-10*(tope||1)
  for(let it=0;it<900&&rz>tope;it++){
    A(p,q);let pq=0;for(let k=0;k<m;k++)pq+=p[k]*q[k]
    const al=rz/pq;let nz=0
    for(let k=0;k<m;k++){y[k]+=al*p[k];r[k]-=al*q[k];z[k]=r[k]/diag[k];nz+=r[k]*z[k]}
    const be=nz/rz;rz=nz;for(let k=0;k<m;k++)p[k]=z[k]+be*p[k]
  }
  for(let k=0;k<m;k++)x[libre[k]]=y[k]
  return x
}

// La cabeza cerrada vista desde quince direcciones. Un punto que queda por delante de la piel en alguna de
// ellas se vería desde fuera.
const rumbos=[[0,-80],...[-100,-65,-30,0,30,65,100].flatMap(g=>[[g,5],[g,-40]])].map(a=>a.map(x=>x*Math.PI/180))
function mirar(pos,tri,centro,span){
  const lado=320,girado=new Float32Array(pos.length)
  const vistas=rumbos.map(([g,c])=>{
    const cg=Math.cos(g),sg=Math.sin(g),cc=Math.cos(c),sc=Math.sin(c),ejes=[[cg,0,-sg],[-sg*sc,cc,-cg*sc],[sg*cc,sc,cg*cc]]
    for(let i=0;i<pos.length;i+=3){
      const x=pos[i]-centro[0],y=pos[i+1]-centro[1],z=pos[i+2]-centro[2]
      for(let k=0;k<3;k++)girado[i+k]=ejes[k][0]*x+ejes[k][1]*y+ejes[k][2]*z
    }
    return {ejes,z:project({pos:girado,tri},{top:span/2,span,rows:lado,cols:lado}).z}
  })
  return (p,margen)=>vistas.some(({ejes,z})=>{
    const q=p.map((v,k)=>v-centro[k]),[x,y,a]=ejes.map(e=>e[0]*q[0]+e[1]*q[1]+e[2]*q[2])
    const i=Math.round(x*lado/span+lado/2),j=Math.round((span/2-y)*lado/span)
    return i>=0&&j>=0&&i<lado&&j<lado&&a>z[j*lado+i]-margen
  })
}

export function abrirHocico(datos,indices,{ojos,boca,mapa,apertura=1}){
  if(!datos.JOINTS_0||!datos.TEXCOORD_0||ojos.length!==2)return null
  const d=Math.abs(ojos[0].center[0]-ojos[1].center[0])
  const T=trazo({pos:datos.POSITION.a,tri:indices,uv:datos.TEXCOORD_0.a,map:mapa,stride:3},{ojos:ojos.map(o=>o.center),boca:boca.center,d})
  if(!T)return null
  const {M,D,media}=T
  // Línea de cada lado, del centro a la comisura. Donde falta un punto vale el del otro lado.
  const lineas=[0,1].map(l=>suavizar(T.lados[l].map((p,i)=>p??[(l?1:-1)*Math.abs(media[i][0]),media[i][1],media[i][2]]),1.6))
  const eje=suavizar(media,2.5),fin=eje.at(-1),frente=eje[0][2],fondo=frente-fin[2]
  if(!(fondo>.2*D))return null

  // Una malla de pocas caras necesita aristas cortas junto al labio para que el corte no salga en zigzag.
  const cerca=rejilla(Float32Array.from(lineas.flat(2)),lineas[0].length*2,.09*D)
  let largo=0,k=0
  for(let t=0;t<indices.length;t+=3){
    const [p,q]=[0,1].map(i=>M.dentro(datos.POSITION.a.slice(3*indices[t+i],3*indices[t+i]+3)))
    if(Math.abs(p[0])>1.1*D||p[2]<fin[2]-.1*D||Math.abs(p[1]-eje[0][1])>.7*D)continue
    let si=false;cerca(...p,()=>{si=true})
    if(si){largo+=dist(p,q);k++}
  }
  if(!k)return null
  if(largo/k>.028*D){
    const zonas=[]
    for(const l of lineas){
      for(let i=0;i<l.length;i+=3)zonas.push([...M.fuera(l[i]),.075*D,.075*D,.075*D,.026*D])
      zonas.push([...M.fuera(l.at(-1)),.34*D,.34*D,.34*D,.055*D])
    }
    for(const d of Object.values(datos))d.extra=[]
    indices=refinar(datos,indices,zonas)
  }

  // Región que puede moverse, soldada por posición
  const P=datos.POSITION.a,total=P.length/3
  const bisagra=[0,fin[1]+.12*fondo,fin[2]-.75*fondo],caja=[bisagra[2]-.25*D,eje[0][1]-1.25*D,fin[1]+.5*D]
  const local=new Float32Array(3*total),nodo=new Int32Array(total).fill(-1),mapaPos=new Map(),Q=[]
  for(let i=0;i<total;i++){
    const p=M.dentro([P[3*i],P[3*i+1],P[3*i+2]]);local.set(p,3*i)
    if(p[2]<caja[0]||p[1]<caja[1]||p[1]>caja[2]||Math.abs(p[0])>2.2*D)continue
    const c=P[3*i]+','+P[3*i+1]+','+P[3*i+2]
    let n=mapaPos.get(c)
    if(n===undefined){n=Q.length/3;mapaPos.set(c,n);Q.push(...p)}
    nodo[i]=n
  }
  const visto=T.visto??=mirar(local,indices,[0,eje[0][1],fin[2]+.35*fondo],3.2*D)
  const nW=Q.length/3,caras=[],borde=new Uint8Array(nW)
  for(let t=0;t<indices.length;t+=3){
    const n=[0,1,2].map(j=>nodo[indices[t+j]]),dentro=n.filter(x=>x>=0)
    if(dentro.length===3)caras.push(t);else for(const x of dentro)borde[x]=1
  }

  // Surco en cada nodo cercano, y camino por aristas que va por su fondo
  const {m:S,pliegue,fino,hondo}=T,mide=rejilla(S.P,S.n,.03*D)
  const fila=(l,p)=>{let mejor=Infinity,j=0;for(let i=0;i<l.length;i++){const e=dist(l[i],p);if(e<mejor){mejor=e;j=i}}return [mejor,j]}
  const pasillo=.06*D,surco=new Map()
  for(let n=0;n<nW;n++){
    const p=[Q[3*n],Q[3*n+1],Q[3*n+2]];let si=false
    cerca(...p,(q,u,v,w,e)=>{if(e<pasillo*pasillo)si=true})
    if(!si)continue
    let s=0,k=0,f=0,z=0
    mide(...p,(q,u,v,w,e)=>{const g=Math.exp(-e/(.012*D)**2);z+=g;if(fino[q]){f+=g;return}s+=g*pliegue[q];k+=g})
    if(f>.6*z)continue
    surco.set(n,recortar((k?s/k:0)/hondo,0,1))
  }
  const vecinos=new Map([...surco.keys()].map(n=>[n,new Set()]))
  for(const t of caras){
    const n=[0,1,2].map(j=>nodo[indices[t+j]])
    for(let j=0;j<3;j++){const a=n[j],b=n[(j+1)%3];if(surco.has(a)&&surco.has(b)&&a!==b){vecinos.get(a).add(b);vecinos.get(b).add(a)}}
  }
  const p3=n=>[Q[3*n],Q[3*n+1],Q[3*n+2]]
  const elegir=(q,extra)=>{let mejor=Infinity,r=-1;for(const [n,g] of surco){const p=p3(n),e=dist(p,q)+.02*D*(1-g)+extra(p);if(vecinos.get(n).size&&e<mejor){mejor=e;r=n}}return r}
  const centro=elegir(mezclar(lineas[0][0],lineas[1][0],.5),p=>.5*Math.abs(p[0]))
  const recorrido=[]
  for(const l of [0,1]){
    const signo=l?1:-1,linea=lineas[l],meta=elegir(linea.at(-1),()=>0),usado=new Set(recorrido[0]??[])
    const coste=new Map([[centro,0]]),de=new Map(),cola=monticulo(),desvio=new Map()
    const lejos=n=>{let v=desvio.get(n);if(v===undefined)desvio.set(n,v=fila(linea,p3(n))[0]/pasillo);return v}
    cola.meter(0,centro)
    while(cola.n){
      const [c,n]=cola.sacar()
      if(c>coste.get(n))continue
      if(n===meta)break
      for(const v of vecinos.get(n)){
        if(v!==meta&&(Q[3*v]*signo<-.004*D||usado.has(v)))continue
        const g=(surco.get(n)+surco.get(v))/2,q=(lejos(n)+lejos(v))/2
        if(q>1)continue
        const e=c+dist(p3(n),p3(v))*(1+4*(1-g)**2+10*q*q)
        if(e<(coste.get(v)??Infinity)){coste.set(v,e);de.set(v,n);cola.meter(e,v)}
      }
    }
    if(!de.has(meta))return null
    const r=[];for(let n=meta;n!==undefined;n=de.get(n))r.unshift(n)
    recorrido.push(r)
  }
  const camino=[...recorrido[0].slice(1).reverse(),...recorrido[1]],N=camino.length
  if(N<12||new Set(camino).size!==N)return null
  const orden=new Map(camino.map((n,i)=>[n,i]))

  // Corte. De izquierda a derecha, el triángulo que recorre la arista en ese sentido queda arriba. Los
  // que solo tocan un vértice se reparten girando alrededor de él sin cruzar el camino.
  const abanico=camino.map(()=>[])
  for(const t of caras)for(let j=0;j<3;j++){const i=orden.get(nodo[indices[t+j]]);if(i>0&&i<N-1)abanico[i].push([t,j])}
  const copia=new Map(),nuevoNodo=new Map(),salida=Array.from(indices),pares=[]
  for(let i=1;i<N-1;i++){
    const antes=camino[i-1],despues=camino[i+1],lista=abanico[i]
    const caraDe=lista.map(([t,j])=>[nodo[indices[t+(j+1)%3]],nodo[indices[t+(j+2)%3]]])
    // Triángulo (n, a, b): contiene n→a y b→n. Es inferior si contiene despues→n o n→antes.
    const abajo=new Uint8Array(lista.length),cola=[]
    caraDe.forEach(([a,b],q)=>{if(b===despues||a===antes){abajo[q]=1;cola.push(q)}})
    while(cola.length){
      const [a,b]=caraDe[cola.pop()]
      caraDe.forEach(([u,v],q)=>{
        if(abajo[q])return
        if([a,b].some(x=>x!==antes&&x!==despues&&(x===u||x===v))){abajo[q]=1;cola.push(q)}
      })
    }
    if(abajo.every(x=>x)||!abajo.some(x=>x))return null
    nuevoNodo.set(camino[i],nW+i)
    let alto,bajo
    lista.forEach(([t,j],q)=>{
      const v=indices[t+j]
      if(!abajo[q]){alto??=v;return}
      if(!copia.has(v)){
        copia.set(v,P.length/3)
        for(const {a,d} of Object.values(datos))for(let c=0;c<d;c++)a.push(a[v*d+c])
      }
      salida[t+j]=copia.get(v);bajo??=copia.get(v)
    })
    pares.push([alto,bajo])
  }

  // Grafo tras el corte
  for(const n of camino)Q.push(Q[3*n],Q[3*n+1],Q[3*n+2])
  const nN=nW+N,deVertice=i=>i<total?nodo[i]:-1,nodoDe=new Map([...copia].map(([v,c])=>[c,nuevoNodo.get(nodo[v])]))
  const nd=i=>nodoDe.get(i)??deVertice(i)
  const filas=grafo(nN,caras.flatMap(t=>[nd(salida[t]),nd(salida[t+1]),nd(salida[t+2])]),Q)
  const inundar=(inicio,limite)=>{
    const s=new Uint8Array(nN),c=inicio.filter(n=>Q[3*n+2]>limite);for(const n of c)s[n]=1
    while(c.length)for(const v of filas[c.pop()].keys())if(!s[v]&&Q[3*v+2]>limite){s[v]=1;c.push(v)}
    return s
  }
  // Por delante de la comisura tienen que quedar dos piezas: la de la nariz y la del mentón.
  const limite=fin[2]+.14*fondo,arriba=inundar(camino.slice(1,-1),limite),abajo=inundar([...nuevoNodo.values()],limite)
  for(let n=0;n<nN;n++)if(arriba[n]&&abajo[n])return null

  // Peso de la mandíbula: 1 en el mentón, 0 en la nariz, y la piel reparte lo demás
  const enEje=(a,c)=>{
    let i=1;while(i<eje.length-1&&eje[i][2]>a)i++
    return lerp(eje[i][c],eje[i-1][c],recortar((a-eje[i][2])/((eje[i-1][2]-eje[i][2])||1),0,1))
  }
  const alturaDe=a=>enEje(a,1)
  const fijo=new Float64Array(nN).fill(NaN)
  // Bigotes, mechones y piezas sueltas cuelgan de la piel que tocan
  const unida=inundar(camino,-Infinity),vista=Uint8Array.from(unida),roce=rejilla(Float32Array.from(Q),nN,.1*D)
  for(let s=0;s<nN;s++){
    if(vista[s]||!filas[s].size)continue
    const isla=[s],uniones=[];let raiz=null
    vista[s]=1
    for(const n of isla){
      for(const v of filas[n].keys())if(!vista[v]){vista[v]=1;isla.push(v)}
      let e2=Infinity,q=-1;roce(...p3(n),(i,u,v,w,e)=>{if(unida[i]&&e<e2){e2=e;q=i}})
      if(q<0)continue
      if(!raiz||e2<raiz[2])raiz=[n,q,e2]
      if(e2<(.02*D)**2)uniones.push([n,q])
    }
    if(!raiz){for(const n of isla)fijo[n]=0;continue}
    for(const [n,q] of [raiz,...uniones]){filas[n].set(q,1);filas[q].set(n,1)}
    for(const n of isla){arriba[n]=arriba[raiz[1]];abajo[n]=abajo[raiz[1]]}
  }
  for(let n=0;n<nN;n++){
    const b=Q[3*n+1],a=Q[3*n+2]
    if(abajo[n]&&a>fin[2]+.24*fondo)fijo[n]=1
    else if(arriba[n]&&a>fin[2]+.24*fondo||n<nW&&borde[n]||b>alturaDe(a)+.36*D||a<bisagra[2]-.12*D)fijo[n]=0
  }
  const campo=difundir(filas,fijo),peso=n=>paso(0,1,campo[n])

  // Giro alrededor de la articulación. Se reparte el ángulo, no el desplazamiento, para no encoger la piel.
  const alcance=frente-bisagra[2],angulo=Math.min(.27,.5*D/alcance)*recortar(apertura,.85,1.1)
  const girar=(p,t)=>{const c=Math.cos(t),s=Math.sin(t),v=p[1]-bisagra[1],z=p[2]-bisagra[2];return [0,c*v-s*z-v,c*z+s*v-z]}
  const giro=(p,w)=>{const f=girar(p,angulo*w),m=girar(p,angulo*w/2);return [f,m.map((x,k)=>x-f[k]/2)]}

  // Labios: distancia al borde y posición a lo largo de la boca, de -1 a 1 con el centro en 0
  const c0=orden.get(centro),acum=[0]
  for(let i=1;i<N;i++)acum[i]=acum[i-1]+dist(p3(camino[i]),p3(camino[i-1]))
  const tDe=camino.map((_,i)=>i<c0?(acum[i]-acum[c0])/acum[c0]:(acum[i]-acum[c0])/(acum[N-1]-acum[c0]))
  const radio=.27*D,junto=rejilla(Float32Array.from(camino.flatMap(p3)),N,radio)
  const cercano=p=>{let e2=Infinity,j=-1;junto(...p,(q,u,v,w,e)=>{if(e<e2){e2=e;j=q}});return j<0?null:[Math.sqrt(e2)/D,j]}
  // El corte va de vértice en vértice. Al abrir, el borde se alisa para que no se vean los dientes de sierra.
  const puntos=camino.map(p3),liso=suavizar(puntos,recortar(.045*D*N/acum[N-1],1.2,N/8))
  const W=new Map(),extra=new Map(),campos={Estirar:[],Labiodental:[],Sellado:[],Sonrisa:[]},redondeo=new Map()
  const final=P.length/3
  for(let i=0;i<final;i++){
    const n=nd(i);if(n<0||n===undefined)continue
    const p=p3(n),w=peso(n);if(w>1e-4)W.set(i,[p,w])
    const l=cercano(p);if(!l)continue
    const [e,j]=l,u=Math.abs(tDe[j]),libre=paso(.12,.42,1-u),x=Math.sign(p[0]),q=paso(.06,.012,e),g=liso[j].map((v,c)=>(v-puntos[j][c])*q)
    const f=arriba[n]?paso(.17,0,e)*libre:abajo[n]?-paso(.13,0,e)*libre:0,y=f>0?[.008*x*D*f,.03*D*f,.006*D*f]:[0,.03*D*f,.016*D*f]
    if(q>1e-3||Math.abs(f)>1e-3)extra.set(i,[g.map((v,c)=>v+y[c]),g])
    const r=paso(.24,.03,e)*paso(.95,.35,u);if(r>1e-3)redondeo.set(i,M.girar([-.13*p[0]*r,0,.035*D*r]))
    const c=paso(.27,.03,e)*paso(.5,1,u)
    if(c>1e-3){campos.Estirar.push([i,M.girar([.018*x*D*c,0,-.045*D*c])]);campos.Sonrisa.push([i,M.girar([.004*x*D*c,.05*D*c,-.022*D*c])])}
    const s=paso(.12,.02,e)*libre;if(s>1e-3)campos.Sellado.push([i,M.girar([0,0,-.012*D*s])])
    const m=abajo[n]?paso(.15,.02,e)*paso(.75,.25,u):0;if(m>1e-3)campos.Labiodental.push([i,M.girar([0,.035*D*m,-.022*D*m])])
  }
  const mover=i=>{
    const w=W.get(i),x=extra.get(i),r=redondeo.get(i)
    if(!w&&!x&&!r)return [[0,0,0],[0,0,0],[0,0,0],null]
    const [f,a]=w?giro(...w):[[0,0,0],[0,0,0]]
    return [M.girar(x?f.map((v,k)=>v+x[0][k]):f),r??[0,0,0],M.girar(x?a.map((v,k)=>v+x[1][k]/2):a),null]
  }
  const altoDe=[camino[0],...camino.slice(1,-1),camino.at(-1)]
  const vertice=new Map();for(let i=0;i<total;i++)if(nodo[i]>=0&&!vertice.has(nodo[i]))vertice.set(nodo[i],i)
  const altos=altoDe.map((n,i)=>i&&i<N-1?pares[i-1][0]??vertice.get(n):vertice.get(n))
  const bajos=altoDe.map((n,i)=>i&&i<N-1?pares[i-1][1]:vertice.get(n))
  const info={boca:1,metodo:'hocico/1',bordes:N,giroMaximo:angulo,eje:M.fuera(bisagra),ancho:2*Math.abs(fin[0]),fondo,simetria:T.plano.error,surco:T.fuerza,dientes:0,control:{alertas:[]}}
  return {hocico:true,tri:salida,signos:new Map(),bordes:[],ancho:2.4*D,info,campos,
    contiene:i=>W.has(i)||extra.has(i)||redondeo.has(i),mover,
    interior:(interior,canales)=>rellenar({datos,interior,canales,T,M,D,eje,fin,frente,fondo,enEje,alturaDe,visto,mapa,altos,bajos,tDe,c0,puntos,liso,
      pesos:camino.map((n,i)=>[peso(n),peso(i&&i<N-1?nW+i:n)]),giro,mover,info})}
}

// Color lineal del labio donde la textura ya lo dibuja
function tinta(datos,mapa,ids){
  if(!mapa)return [.03,.018,.018]
  const uv=datos.TEXCOORD_0.a,s=[0,0,0]
  for(const i of ids){
    const u=uv[2*i],v=uv[2*i+1],x=Math.floor((u-Math.floor(u))*mapa.w),y=Math.floor((v-Math.floor(v))*mapa.h)
    for(let c=0;c<3;c++)s[c]+=(mapa.pixels[3*(y*mapa.w+x)+c]/255)**2.2
  }
  return s.map(x=>x/ids.length)
}

function rellenar({datos,interior,canales,T,M,D,eje,fin,frente,fondo,enEje,alturaDe,visto,mapa,altos,bajos,tDe,c0,puntos,liso,pesos,giro,mover,info}){
  const {iA,iR,arco,lengua}=canales,{xyz,norm,color,tri,delta}=interior,N=puntos.length,conexiones=[]
  const labio=tinta(datos,mapa,altos).map((v,c)=>v*[.16,.1,.1][c]+[.014,.008,.008][c])
  const punto=(p,c,id)=>{
    const k=xyz.length/3
    xyz.push(...M.fuera(p));norm.push(0,1,0);color.push(...c)
    interior.juntas.push(...datos.JOINTS_0.a.slice(4*id,4*id+4));interior.pesos.push(...datos.WEIGHTS_0.a.slice(4*id,4*id+4))
    return k
  }
  const forma=(c,k,v)=>{if(v.some(x=>Math.abs(x)>1e-10))delta[c].set(k,v)}
  const rigido=(k,p,w,x=null)=>{const [f,a]=giro(p,w);forma(iA,k,M.girar(x?f.map((v,c)=>v+x[c]):f));forma(arco,k,M.girar(a))}

  // Línea suavizada, dirección hacia el eje del hocico y grosor disponible en el mentón
  const mitad=Math.max(...eje.map(p=>p[0])),w0=Math.min(.42*D,.85*mitad),aM=frente-w0
  const columnas=liso.map((p,i)=>{
    const c=[0,p[1],Math.min(p[2],aM)],v=[c[0]-p[0],0,c[2]-p[2]],r=Math.hypot(v[0],v[2])||1e-6
    return {p,id:i,dir:v.map(x=>x/r),r,k:Math.min(1,r/(.3*D))}
  })
  // Con la boca cerrada no puede verse nada de dentro. Lo que asoma se recoge hacia el centro del hocico.
  const recoger=(p,margen)=>{
    for(let r=0;r<12&&visto(p,margen*D);r++){
      const v=[-p[0],alturaDe(p[2])-p[1],Math.min(0,aM-p[2])],n=Math.hypot(...v)
      if(n<.03*D)break
      p=p.map((x,k)=>x+v[k]*.025*D/n)
    }
    return p
  }
  const {m:S,fino}=T,cubos=new Map()
  for(let i=0;i<S.n;i++){
    const x=S.P[3*i],b=S.P[3*i+1],a=S.P[3*i+2]
    if(fino[i]||S.N[4*i+1]>-.45||Math.abs(x)>.5*mitad||a<fin[2]-.8*D)continue
    const h=alturaDe(a)-b;if(h<.04*D||h>1.1*D)continue
    const c=Math.round(a/(.06*D));cubos.set(c,Math.min(cubos.get(c)??Infinity,h))
  }
  const grosor=a=>{const c=Math.round(a/(.06*D));return Math.min(...[-1,0,1].map(k=>cubos.get(c+k)??Infinity),.35*D)}

  // Perfil desde el borde del labio hacia dentro, en anchos de ojo a ojo: avance, altura, mezcla y color
  const rosa=[.27,.105,.098],palido=[.34,.145,.13],vest=[.13,.032,.036],garganta=[.03,.006,.008]
  // El labio es grueso y tapa la encía. Los dientes nacen entre las filas 6 y 7.
  const superior=[[.010,-.002,.06,labio],[.022,.004,.22,labio],[.032,.022,.5,vest],[.038,.050,.8,vest],[.043,.070,.95,rosa],[.050,.067,1,rosa],
    [.057,.052,1,palido],[.085,.050,1,palido],[.100,.066,1,rosa],[.124,.088,1,rosa]]
  const inferior=[[.010,.003,.06,labio],[.024,.001,.22,labio],[.036,-.018,.5,vest],[.045,-.046,.8,vest],[.053,-.066,.95,rosa],[.062,-.063,1,rosa],
    [.071,-.048,1,palido],[.099,-.046,1,palido],[.114,-.060,1,rosa],[.134,-.076,1,rosa]]
  // Altura del paladar y del suelo en el centro. Un labio en arco no puede partir el paladar en dos.
  const altoFrente=eje[0][1],centroDe=[a=>Math.max(alturaDe(a),lerp(altoFrente,alturaDe(a),paso(aM,fin[2],a))),a=>Math.min(alturaDe(a),lerp(altoFrente,alturaDe(a),paso(frente,aM,a)))]
  const oscuro=a=>1-.78*paso(.12,.95,(frente-a)/fondo)
  const J=7,extremos=[]
  for(const l of [0,N-1]){
    const p=liso[l],s=Math.sign(p[0]),lista=[]
    for(let j=1;j<=J;j++){const u=j/J;const x=Math.abs(p[0])*(1-.42*u)-.05*D*paso(0,.4,u);lista.push({p:recoger([s*x,p[1]+.03*D*u,p[2]-Math.min(.62*D,.75*fondo)*u],.02),id:l,dir:[-s,0,0],r:x,k:1,u})}
    extremos.push(lista)
  }
  const todas=[...extremos[0].slice().reverse(),...columnas,...extremos[1]],nT=todas.length
  const cresta=[[],[]]
  const superficies=[superior,inferior].map((perfil,abajo)=>{
    const signo=abajo?-1:1,filas=[]
    todas.forEach((col,q)=>{
      const {p,id,dir,k,u=0}=col,i=q-J,propia=i>=0&&i<N,t=propia?Math.abs(tDe[i]):1
      // Hacia la comisura el interior se mueve como la piel que lo cubre, para no asomar por la mejilla
      const [wa,wb]=pesos[id],wBorde=(abajo?wb:wa)*(1-.6*u),meta=lerp(abajo,wBorde,paso(.7,1,t)),ancla=(abajo?bajos:altos)[id]
      const kh=(abajo?recortar(.62*grosor(p[2])/(.09*D),.2,1):1)*lerp(1,.75,paso(.8,1,t)),fila=[]
      // El borde es el mismo vértice que la piel, con su mismo movimiento
      const base=propia?puntos[i]:p,sombra=1-.8*u,k0=punto(base,labio.map(v=>v*sombra),ancla)
      let x=[0,0,0]
      if(propia){const [f,r,a]=mover(ancla);forma(iA,k0,f);forma(iR,k0,r);forma(arco,k0,a);conexiones.push([k0,ancla,1]);x=f.map((v,c)=>v-M.girar(giro(base,wBorde)[0])[c]);x=M.ejes.map(e=>e[0]*x[0]+e[1]*x[1]+e[2]*x[2])}
      else rigido(k0,base,wBorde)
      fila.push(k0)
      const altoMedio=centroDe[abajo](Math.min(p[2],aM)),resto=col.r/D-.134*k
      const capas=[...perfil,[null,abajo?.084:.104,1,rosa,.45],[null,abajo?.09:.116,1,rosa,1.04]]
      capas.forEach(([e,h,m,c,f],z)=>{
        const av=(f===undefined?e*k:.134*k+f*resto)*D
        const y=lerp(p[1],altoMedio,f===undefined?0:f)+(f===undefined?h:signo*h)*kh*D
        let v=[p[0]+dir[0]*av,y,p[2]+dir[2]*av]
        v=recoger(v,propia?Math.min(.018,.004*z):.018)
        // Junto a la comisura solo hay una membrana del color del labio
        const tono=m<.95?mezclar(c,labio,paso(.6,.95,t)):mezclar(c.map(o=>o*oscuro(v[2])),garganta,.7*u)
        const kk=punto(v,tono,ancla)
        rigido(kk,v,lerp(wBorde,meta,m),m<1?x.map(o=>o*(1-m)):null)
        if(m<1&&propia){forma(iR,kk,mover(ancla)[1].map(o=>o*(1-m)));conexiones.push([kk,ancla,1-m])}
        fila.push(kk)
        if(propia&&z===6)cresta[abajo][i]=[v,dir,k]
        if(propia&&z===7)cresta[abajo][i].push(v)
      })
      filas.push(fila)
    })
    for(let q=1;q<nT;q++)for(let z=1;z<filas[0].length;z++){
      const a=filas[q-1][z-1],b=filas[q][z-1],c=filas[q-1][z],e=filas[q][z]
      if(abajo)tri.push(a,b,c,b,e,c);else tri.push(a,c,b,b,c,e)
    }
    return filas
  })
  // Fondo de la garganta
  for(const q of [0,nT-1])for(let z=1;z<superficies[0][q].length;z++){
    const [a,b]=[z-1,z].map(k=>superficies[0][q][k]),[c,e]=[z-1,z].map(k=>superficies[1][q][k])
    if(q)tri.push(a,b,c,b,e,c);else tri.push(a,c,b,b,c,e)
  }
  const hasta=xyz.length/3

  // Dientes sobre la cresta de cada encía
  const lateral=ojosLaterales(T),arcada=[0,1].map(abajo=>[0,1].map(l=>{
    const lista=[],sentido=l?1:-1;let s=0
    for(let i=c0;i>=0&&i<N;i+=sentido){
      const [a,dir,k,b]=cresta[abajo][i],p=mezclar(a,b,.5)
      if(lista.length)s+=dist(p,lista.at(-1).p)/D
      lista.push({p,dir,k,s,i})
    }
    return lista
  }))
  const en=(lista,s)=>{let i=1;while(i<lista.length-1&&lista[i].s<s)i++;const a=lista[i-1],b=lista[i],t=recortar((s-a.s)/((b.s-a.s)||1),0,1)
    const lado=[a,b].map((_,q)=>lista[recortar(i+(q?4:-5),0,lista.length-1)].p)
    return {p:mezclar(a.p,b.p,t),dir:unidad(mezclar(a.dir,b.dir,t)),tan:unidad([lado[1][0]-lado[0][0],0,lado[1][2]-lado[0][2]])}}
  const marfil=[.56,.48,.34],raiz=[.33,.22,.12]
  function diente(abajo,sitio,{ancho,grueso,largo,atras=0,tipo}){
    const {p,dir,tan}=sitio,sg=abajo?1:-1,w=abajo?1:0,aros=tipo==='colmillo'?11:7,gajos=12
    const perfil=v=>v<0?1:tipo==='colmillo'?Math.sqrt(Math.max(0,1-v**1.7))*(1-.18*v):tipo==='incisivo'?Math.sqrt(Math.max(0,1-v**7)):Math.max(.05,(1-v**1.45)**.9)
    for(let r=0;r<12;r++){
      const v3=[]
      for(let h=0;h<=aros;h++){
        const v=lerp(-Math.min(.28,.03*D/largo),1,1-(1-h/aros)**1.8),f=h===aros?0:perfil(v),q=[]
        const c=[p[0]+dir[0]*atras*largo*v*Math.abs(v),p[1]+sg*largo*v,p[2]-(tipo==='incisivo'?0:.16*largo*v*Math.abs(v))+dir[2]*atras*largo*v*Math.abs(v)]
        for(let g=0;g<(f?gajos:1);g++){
          const a=2*Math.PI*g/gajos,ex=tipo==='incisivo'?.62:.9,ca=Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**ex,sa=Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**ex
          const gr=tipo==='colmillo'?f:tipo==='incisivo'?f*(1-.55*recortar(v,0,1)):Math.max(f,.35)*(f?1:0)
          q.push([c[0]+tan[0]*ca*ancho/2*f+dir[0]*sa*grueso/2*gr,c[1],c[2]+tan[2]*ca*ancho/2*f+dir[2]*sa*grueso/2*gr])
        }
        v3.push([v,q])
      }
      // Con la boca cerrada la corona tiene que caber dentro del hocico
      if(r<11&&v3.some(([v,q])=>v>.1&&q.some(x=>visto(x,.008*D)))){largo*=.84;continue}
      const id=(abajo?bajos:altos)[c0];let previo
      for(const [v,q] of v3){
        const c=mezclar(raiz,marfil,paso(-.1,.4,v)).map(o=>o*(.35+.65*oscuro(p[2]))),aro=q.map(y=>{const x=v>.1?y:recoger(y,.014),k=punto(x,c,id);if(w)rigido(k,x,1);return k})
        if(previo)for(let g=0;g<gajos;g++){
          const a=previo[g%previo.length],b=previo[(g+1)%previo.length],e=aro[g%aro.length],f=aro[(g+1)%aro.length]
          for(const t of [[a,b,e],[b,f,e]])if(t[0]!==t[1]&&t[1]!==t[2]&&t[0]!==t[2])tri.push(...t)
        }
        previo=aro
      }
      info.dientes++
      return largo
    }
  }
  const kw=recortar(w0/(.33*D),.62,1.2)
  for(const l of [0,1]){
    const [sup,inf]=[arcada[0][l],arcada[1][l]],Ls=sup.at(-1).s,Li=inf.at(-1).s
    const A=(ab,s,o)=>diente(ab,en(ab?inf:sup,s),Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='number'&&k!=='atras'?v*D:v])))
    if(lateral){
      // Hervíbolo: incisivos anchos delante y muelas al fondo
      for(let i=0;i<3;i++){A(0,(.045+.088*i)*kw,{ancho:.084*kw,grueso:.05,largo:.085-.006*i,tipo:'incisivo'});A(1,(.042+.082*i)*kw,{ancho:.078*kw,grueso:.05,largo:.08-.006*i,tipo:'incisivo'})}
      for(let s=.52;s<.86;s+=.11)for(const ab of [0,1])A(ab,s*(ab?Li:Ls),{ancho:.1*(ab?Li:Ls),grueso:.075,largo:.045,tipo:'incisivo'})
      continue
    }
    const c=.235*kw
    for(let i=0;i<3;i++)A(0,(.026+.054*i)*kw,{ancho:(.044+.008*i)*kw,grueso:.036,largo:.060+.010*i,tipo:'incisivo'})
    A(0,c,{ancho:.088*kw,grueso:.078*kw,largo:.27*Math.min(1,kw),atras:.05,tipo:'colmillo'})
    for(let i=0;i<3;i++)A(1,(.022+.04*i)*kw,{ancho:.037*kw,grueso:.032,largo:.052+.004*i,tipo:'incisivo'})
    A(1,c-.082*kw,{ancho:.066*kw,grueso:.06*kw,largo:.195*Math.min(1,kw),atras:.03,tipo:'colmillo'})
    const muelas=(ab,L,s0)=>{const h=[.055,.075,.1,.07],n=[.17,.23,.32,.28];let s=s0;const libre=Math.max(0,.82*L-s0);n.forEach((f,i)=>{A(ab,s+f*libre/2,{ancho:f*libre*1.02,grueso:.055,largo:h[i]*Math.min(1,.75+.25*kw),tipo:'muela'});s+=f*libre})}
    muelas(0,Ls,c+.1*kw);muelas(1,Li,c+.03*kw)
  }

  // Lengua: llena el suelo de la boca, sube en el centro y acaba redonda detrás de los incisivos
  const atras=fin[2]-Math.min(.42*D,.5*fondo),delante=frente-.165*D*Math.min(1,kw)
  const primera=xyz.length/3,L=26,G=22,carne=[.52,.19,.19]
  for(let i=0;i<=L;i++){
    const s=i/L,a=lerp(atras,delante,s),h=recortar(.62*grosor(Math.max(a,fin[2]-.6*D))/(.09*D),.3,1)
    const punta=Math.sqrt(Math.max(0,1-Math.max(0,(s-.76)/.24)**2.3)),lomo=paso(0,.45,s)*paso(1.05,.6,s)
    const hw=Math.max(.012*D,Math.min(.34*D,.95*(enEje(Math.min(a,delante-.1*D),0)-.135*D*Math.min(1,kw))*lerp(.55,1,paso(0,.4,s)))*punta)
    const ht=.05*D*lerp(.55,1,h)*Math.max(.12,Math.sqrt(Math.max(0,1-Math.max(0,(s-.7)/.3)**2.2))),cy=alturaDe(a)+(lerp(-.028,.03,lomo)*lerp(.6,1,h))*D
    for(let g=0;g<G;g++){
      const t=2*Math.PI*g/G,sen=Math.sin(t),x=hw*Math.sign(Math.cos(t))*Math.abs(Math.cos(t))**.8,y=ht*(sen<0?.8:1)*Math.sign(sen)*Math.abs(sen)**.9
      const hoyo=sen>0?.3*ht*Math.exp(-((x/(.2*hw))**2)):0,v=recoger([x,cy+y-hoyo,a],.02)
      const c=carne.map(o=>o*(sen>0?1-.45*hoyo/(.3*ht)*.6:.55)*Math.sqrt(oscuro(a))),k=punto(v,mezclar(c,garganta,paso(.25,0,s)),bajos[c0])
      rigido(k,v,lerp(.4,1,paso(0,.4,s)));const f=paso(.5,1,s);forma(lengua,k,M.girar([0,.075*D*f,.02*D*f]))
      if(i){const [b,c,e]=[k-G,k-g+(g+1)%G,k-G-g+(g+1)%G];tri.push(b,k,e,k,c,e)}
    }
  }
  for(const [i,sentido] of [[0,1],[L,-1]]){const b=primera+i*G;for(let g=1;g<G-1;g++)tri.push(b,sentido>0?b+g:b+g+1,sentido>0?b+g+1:b+g)}
  info.lengua=[primera,xyz.length/3-primera];info.revestimiento=[0,hasta]

  // Normales suaves por pieza
  const n3=new Float64Array(xyz.length)
  for(let t=0;t<tri.length;t+=3){
    const [a,b,c]=[tri[t],tri[t+1],tri[t+2]].map(i=>3*i),u=[0,1,2].map(k=>xyz[b+k]-xyz[a+k]),v=[0,1,2].map(k=>xyz[c+k]-xyz[a+k])
    const x=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    for(const i of [a,b,c])for(let k=0;k<3;k++)n3[i+k]+=x[k]
  }
  for(let i=0;i<xyz.length;i+=3){const n=Math.hypot(n3[i],n3[i+1],n3[i+2]);if(n>1e-14)for(let k=0;k<3;k++)norm[i+k]=n3[i+k]/n}
  return conexiones
}
// Los herbívoros miran hacia los lados
function ojosLaterales({m:S,fino,ojo,D}){
  let x=0,k=0
  for(let i=0;i<S.n;i++){
    if(fino[i]||Math.hypot(Math.abs(S.P[3*i])-ojo[0],S.P[3*i+1]-ojo[1],S.P[3*i+2]-ojo[2])>.16*D)continue
    const w=S.N[4*i+3];x+=w*Math.abs(S.N[4*i]);k+=w
  }
  return k>0&&x/k>.8
}
