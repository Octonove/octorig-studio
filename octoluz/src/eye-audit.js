// SPDX-License-Identifier: MIT
// Leer los accesores definitivos, incluidos los dispersos. La auditoría no
// reutiliza la envolvente ni las alturas que decidieron la reconstrucción.
import {abrirGLB,verificar} from './face-glb.js'
import {medirVolumen,medirBanda} from './eye-medicion.js'
import {verificarCuenca} from './eye-cuenca.js'
import {coserUV} from './eye-seams.js'
import {project,geometry} from './face-view.js'

const vistas=[[0,0],[-34,0],[34,0],[0,-21],[0,21]]
const redondear=x=>Math.round(x*1e6)/1e6

function cargar(bytes){
  const {doc,leer}=abrirGLB(bytes),m=doc.meshes[0]
  const names=m.extras?.targetNames??[],n=names.length
  const clip=doc.animations?.find(c=>c.name==='dialogo')
  const canal=clip?.channels.find(c=>c.target.path==='weights')
  const sampler=clip?.samplers[canal?.sampler]
  verificar(n>0&&n<=128&&sampler&&(sampler.interpolation??'LINEAR')==='LINEAR','Falta la actuación facial lineal para revisar los ojos')
  const pesos=leer(sampler.output,'SCALAR'),frames=pesos.length/n
  verificar(frames>0&&Number.isInteger(frames)&&pesos.every(Number.isFinite),'Curva de pesos inválida')
  const inicio=bytes.byteOffset+28+bytes.readUInt32LE(12)
  function bloque(s,Clase,count){
    const b=doc.bufferViews[s.bufferView],offset=s.byteOffset??0
    verificar(Number.isInteger(offset)&&offset>=0&&b.buffer===0&&offset+count*Clase.BYTES_PER_ELEMENT<=b.byteLength&&
      inicio+(b.byteOffset??0)+b.byteLength<=bytes.byteOffset+bytes.length,'Pesos dispersos fuera del GLB')
    return new Clase(bytes.buffer,inicio+(b.byteOffset??0)+offset,count)
  }
  const superficies=m.primitives.map(p=>{
    const pos=leer(p.attributes.POSITION,'VEC3'),tri=leer(p.indices,'SCALAR',[5125,5123,5121])
    verificar(pos.every(Number.isFinite)&&tri.length%3===0&&tri.every(i=>i<pos.length/3),'Superficie orbital inválida')
    const formas=p.targets.map(({POSITION:id})=>{
      const a=doc.accessors[id],r=a.sparse
      verificar(a.type==='VEC3'&&a.componentType===5126&&a.count===pos.length/3,'Forma orbital inválida')
      if(!r)return {values:a.bufferView===undefined?null:leer(id,'VEC3')}
      verificar(a.bufferView===undefined&&r.indices.componentType===5125&&r.count>0&&r.count<=a.count,'Forma dispersa no compatible')
      const ids=bloque(r.indices,Uint32Array,r.count),values=bloque(r.values,Float32Array,r.count*3)
      verificar(values.every(Number.isFinite)&&ids.every(i=>i<a.count),'Desplazamiento orbital inválido')
      return {ids,values}
    })
    return {pos,tri,formas}
  })
  const orbits=m.extras?.octoluzOrbits
  let albedo
  if(orbits?.length){
    // Lectura separada del GLB de salida. El aspecto se calcula desde
    // sus UV, textura y color finales. No se lee el tono del constructor.
    const copia=abrirGLB(bytes),malla=copia.doc.meshes[0]
    malla.primitives.length=1
    delete malla.primitives[0].targets
    albedo=geometry(copia.cerrar())
  }
  return {surfaces:superficies,orbits,names,pesos,frames,n,albedo}
}

// Aislar el volumen ocular del GLB que se va a entregar. La auditoría
// reconstruye la conectividad y la escala a partir de los índices leídos.
// No presupone que el detector haya visto algo más que el centro del iris.
function referenciaExterna(g,o,orbit){
  if(!orbit||orbit.support?.componentSupport)return null
  const {pos,tri}=g.surfaces[0]
  if(!g.islas){
    const padre=Int32Array.from({length:pos.length/3},(_,k)=>k)
    const raiz=k=>{while(padre[k]!==k){padre[k]=padre[padre[k]];k=padre[k]}return k}
    for(let i=0;i<tri.length;i+=3){
      const a=raiz(tri[i])
      padre[raiz(tri[i+1])]=a;padre[raiz(tri[i+2])]=a
    }
    if(g.albedo?.p.attributes.NORMAL!==undefined){
      // Conservar además la lectura histórica por índice. El informe
      // distinguirá una costura UV de una pieza realmente separada.
      for(let k=0;k<padre.length;k++)padre[k]=raiz(k)
      g.islasOriginales=padre.slice()
      const normales=g.albedo.leer(g.albedo.p.attributes.NORMAL,'VEC3')
      g.costuras=coserUV(pos,tri,g.albedo.uv,normales,padre)
    }
    for(let k=0;k<padre.length;k++)padre[k]=raiz(k)
    g.islas=padre
  }
  const padre=g.islas,dim=new Map(),ang=orbit.yaw*Math.PI/180
  // Una tapa separada y muy inclinada puede cumplir por sí sola el filtro
  // de tamaño de una esclerótica. Excluir sólo las islas móviles verificadas
  // mediante los desplazamientos reales del control de parpadeo del GLB.
  const moviles=new Set()
  for(const [j,nombre] of g.names.entries())if(nombre.startsWith('Parpadeo')){
    const {ids,values}=g.surfaces[0].formas[j]
    if(!values)continue
    for(let i=0;i<values.length;i+=3)if(values[i]||values[i+1]||values[i+2])moviles.add(padre[ids?ids[i/3]:i/3])
  }
  const cos=Math.cos(ang),sen=Math.sin(ang)
  for(let i=0;i<padre.length;i++){
    const dx=pos[3*i]-o.center[0],dy=pos[3*i+1]-o.center[1],dz=pos[3*i+2]-o.center[2]
    if(Math.hypot(dx/o.width,dy/o.height,dz/o.width)>.24)continue
    if(!dim.has(padre[i]))dim.set(padre[i],{x0:Infinity,x1:-Infinity,y0:Infinity,y1:-Infinity,z0:Infinity,z1:-Infinity,d:Infinity,n:0})
  }
  for(let i=0;i<padre.length;i++){
    const a=dim.get(padre[i])
    if(!a)continue
    const dx=pos[3*i]-o.center[0],dy=pos[3*i+1]-o.center[1],dz=pos[3*i+2]-o.center[2]
    const x=cos*dx-sen*dz,z=cos*dz+sen*dx
    a.x0=Math.min(a.x0,x);a.x1=Math.max(a.x1,x)
    a.y0=Math.min(a.y0,dy);a.y1=Math.max(a.y1,dy)
    a.z0=Math.min(a.z0,z);a.z1=Math.max(a.z1,z)
    a.d=Math.min(a.d,Math.hypot(x,dy,z));a.n++
  }
  let elegida
  for(const [id,a] of dim){
    if(moviles.has(id)&&orbit.count===a.n&&padre[orbit.first]===id)continue
    const w=a.x1-a.x0,h=a.y1-a.y0,d=a.z1-a.z0
    if(a.n<24||w<.65*o.width||h<.6*o.height||w>3*o.width||h>3*o.height||
      d<.13*w||d>1.5*w||Math.abs(a.x0+a.x1)>.38*w||Math.abs(a.y0+a.y1)>.43*h||
      a.d>.18*w||!Number.isFinite(a.d))continue
    if(!elegida||a.d<elegida.d)elegida={id,w,h,d:a.d,n:a.n,contiene:i=>padre[i]===id}
  }
  return elegida
}

// Recortar solo la vecindad analizada. El parpadeo bilateral mueve ambos
// lados de la cabeza en la misma pista. Se recorta antes de combinar pesos.
function vecindad({surfaces,n,albedo},o,canal,orbit,externa){
  const xyz=[],caras=[],piel=[],resto=[],referencia=[],iris=[],deltas=Array.from({length:n},()=>[])
  const color=[],uv=[],epidermis=[],esclera=[],banda=[]
  const ang=(orbit?.yaw??0)*Math.PI/180,cos=Math.cos(ang),sen=Math.sin(ang)
  const radio=i=>Math.hypot(xyz[3*i],xyz[3*i+1]*o.width/o.height)
  // El recorte histórico puede delimitar sólo el iris. Ampliar la región
  // de colisiones para incluir el globo completo sin cambiar la escala ni
  // los píxeles de la comprobación central.
  const completo=!!orbit?.support?.componentSupport
  if(completo)verificar(orbit.preserved?.radii?.length===3&&
    orbit.preserved.radii.every(r=>Number.isFinite(r)&&r>0)&&Number.isInteger(orbit.preserved.vertices),
    'Falta el volumen de referencia de la componente ocular')
  const ancho=completo?Math.max(o.width,2*orbit.preserved.radii[0]):Math.max(o.width,externa?.w||0)
  const alto=completo?Math.max(o.height,2*orbit.preserved.radii[1]):Math.max(o.height,externa?.h||0)
  let cuenta=0
  for(const [numero,{pos,tri,formas}] of surfaces.entries()){
    const map=new Int32Array(pos.length/3).fill(-1),zona=new Uint8Array(map.length)
    for(let i=0;i<pos.length;i+=3){
      if(Math.abs(pos[i+1]-o.center[1])>=alto*.94)continue
      const x=pos[i]-o.center[0],z=pos[i+2]-o.center[2]
      if(Math.abs(cos*x-sen*z)<ancho*.91&&Math.abs(sen*x+cos*z)<ancho*1.25)zona[i/3]=1
    }
    const seleccion=[]
    for(let k=0;k<tri.length;k+=3){
      if(!zona[tri[k]]&&!zona[tri[k+1]]&&!zona[tri[k+2]]){
        // En superficies de pocos polígonos una sola cara puede alojar el
        // ojo entero aun cuando ninguno de sus vértices está en la ventana.
        const a=3*tri[k],b=3*tri[k+1],c=3*tri[k+2],rad=ancho*1.55
        if(Math.min(pos[a+1],pos[b+1],pos[c+1])>o.center[1]+alto*.94||
          Math.max(pos[a+1],pos[b+1],pos[c+1])<o.center[1]-alto*.94||
          Math.min(pos[a],pos[b],pos[c])>o.center[0]+rad||
          Math.max(pos[a],pos[b],pos[c])<o.center[0]-rad||
          Math.min(pos[a+2],pos[b+2],pos[c+2])>o.center[2]+rad||
          Math.max(pos[a+2],pos[b+2],pos[c+2])<o.center[2]-rad)continue
      }
      if(++cuenta>120000)return null
      for(let j=k;j<k+3;j++){
        const i=tri[j]
        if(map[i]<0){
          map[i]=xyz.length/3
          const x=(pos[3*i]-o.center[0])/o.width,z=(pos[3*i+2]-o.center[2])/o.width
          xyz.push(cos*x-sen*z,(pos[3*i+1]-o.center[1])/o.width,sen*x+cos*z)
          if(!numero&&albedo){
            uv.push(albedo.uv[2*i],albedo.uv[2*i+1])
            if(albedo.color)for(let k=0;k<3;k++)color.push(albedo.color[i*albedo.stride+k])
          }
        }
        seleccion.push(i)
      }
    }
    if(!numero&&orbit?.union?.completa){
      const {primero,anclajes}=orbit.union
      verificar(Number.isSafeInteger(primero)&&Number.isSafeInteger(anclajes)&&anclajes>0&&
        anclajes<=512&&primero>=orbit.first&&primero+anclajes<=map.length,'Banda orbital fuera de la malla')
      for(let j=0;j<anclajes;j++)banda.push(map[primero+j])
    }
    const mov=new Uint8Array(map.length)
    if(!numero&&orbit?.count)mov.fill(1,orbit.first,orbit.first+orbit.count)
    for(const [k,{ids,values}] of formas.entries()){
      if(!values)continue
      for(let j=0;j<values.length/3;j++){
        const i=ids?ids[j]:j
        if(map[i]===-1)continue
        const a=values[3*j]/o.width,b=values[3*j+1]/o.width,c=values[3*j+2]/o.width
        if(a===0&&b===0&&c===0)continue
        deltas[k].push(3*map[i],cos*a-sen*c,b,sen*a+cos*c)
        if(k===canal)mov[i]=1
      }
    }
    for(let i=0;i<seleccion.length;i+=3){
      const a=seleccion[i],b=seleccion[i+1],c=seleccion[i+2],x=map[a],y=map[b],z=map[c]
      const activo=!!(mov[a]||mov[b]||mov[c])
      caras.push({ids:[3*x,3*y,3*z],activo,id:caras.length})
      const r=(radio(x)+radio(y)+radio(z))/3
      const central=r<.315&&Math.abs(xyz[3*x+2])<.52
      if(central)referencia.push(x,y,z)
      if(activo&&central)iris.push(x,y,z)
      if(activo)piel.push(x,y,z)
      else resto.push(x,y,z)
      if(!activo&&!numero)epidermis.push(x,y,z)
      if(!numero&&externa?.contiene(a))esclera.push(x,y,z)
    }
  }
  function pose(pesos){
    const p=Float64Array.from(xyz)
    for(let j=0;j<n;j++)if(pesos[j]){
      const d=deltas[j]
      for(let k=0;k<d.length;k+=4){
        const i=d[k]
        p[i]+=pesos[j]*d[k+1];p[i+1]+=pesos[j]*d[k+2];p[i+2]+=pesos[j]*d[k+3]
      }
    }
    return p
  }
  const material=albedo&&(albedo.color||albedo.map)?
    {color:color.length?color:null,uv,stride:3,map:albedo.map}:null
  return {pose,xyz,caras,piel,resto,referencia,iris,epidermis,material,esclera,banda,
    widthRatio:ancho/o.width,heightRatio:alto/o.width}
}

// Cruce estricto de arista y triángulo. Se excluyen contactos tangenciales,
// extremos y aristas compartidas, incluido el encuentro del párpado al cerrar.
function cruzan(p,i,j,[a,b,c]){
  const dx=p[j]-p[i],dy=p[j+1]-p[i+1],dz=p[j+2]-p[i+2]
  const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2]
  const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
  const hx=dy*vz-dz*vy,hy=dz*vx-dx*vz,hz=dx*vy-dy*vx
  const det=ux*hx+uy*hy+uz*hz
  if(Math.abs(det)<1e-14)return false
  const sx=p[i]-p[a],sy=p[i+1]-p[a+1],sz=p[i+2]-p[a+2]
  const t=(sx*hx+sy*hy+sz*hz)/det,e=.0001
  if(t<=e||t>=1-e)return false
  const qx=sy*uz-sz*uy,qy=sz*ux-sx*uz,qz=sx*uy-sy*ux
  const u=(dx*qx+dy*qy+dz*qz)/det
  if(u<=e||t+u>=1-e)return false
  const r=(vx*qx+vy*qy+vz*qz)/det
  return r>e&&r<1-e
}

// Barrido espacial, no temporal. Cada clave se evalúa con la boca, cejas
// y correctivos del GLB. Separar cruces preexistentes y recién introducidos.
function colisiones(p,caras,previas,base){
  const orden=[],hits=new Set()
  let giros=0,area=0,inversa=0,pruebas=0,nuevos=0,exceso=false
  for(const q of caras){
    const [a,b,c]=q.ids
    q.x0=Math.min(p[a],p[b],p[c]);q.x1=Math.max(p[a],p[b],p[c])
    q.y0=Math.min(p[a+1],p[b+1],p[c+1]);q.y1=Math.max(p[a+1],p[b+1],p[c+1])
    q.z0=Math.min(p[a+2],p[b+2],p[c+2]);q.z1=Math.max(p[a+2],p[b+2],p[c+2])
    orden.push(q)
    if(!q.activo)continue
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const dx=y*w-z*v,dy=z*u-x*w,dz=x*v-y*u
    if(base){q.normal=[dx,dy,dz];q.area=Math.hypot(dx,dy,dz)}
    if(q.area<1e-10)continue
    area+=q.area
    if(dx*q.normal[0]+dy*q.normal[1]+dz*q.normal[2]<=0){giros++;inversa+=q.area}
  }
  orden.sort((a,b)=>a.x0-b.x0)
  const activas=orden.filter(c=>c.activo)
  let visitas=0,cursor=0
  exterior:for(let i=0;i<orden.length;i++){
    const a=orden[i],A=a.ids
    // Evitar el producto cartesiano de los triángulos inmóviles en escaneos
    // densos. Si el primer elemento es fijo, el segundo ha de ser móvil.
    const lista=a.activo?orden:activas
    if(a.activo)cursor++
    for(let j=a.activo?i+1:cursor;j<lista.length;j++){
      const b=lista[j],B=b.ids
      if(b.x0>a.x1)break
      if(++visitas>18000000){exceso=true;break exterior}
      if(b.y0>a.y1||b.y1<a.y0||b.z0>a.z1||b.z1<a.z0||
         B.includes(A[0])||B.includes(A[1])||B.includes(A[2]))continue
      if(++pruebas>450000){exceso=true;break exterior}
      if(!cruzan(p,A[0],A[1],B)&&!cruzan(p,A[1],A[2],B)&&!cruzan(p,A[2],A[0],B)&&
         !cruzan(p,B[0],B[1],A)&&!cruzan(p,B[1],B[2],A)&&!cruzan(p,B[2],B[0],A))continue
      const key=Math.min(a.id,b.id)*caras.length+Math.max(a.id,b.id)
      hits.add(key)
      if(!base&&!previas.has(key))nuevos++
    }
  }
  return {hits,metrics:{tests:pruebas,crossings:hits.size,newCrossings:nuevos,turns:giros,
    turnedArea:redondear(inversa/(area||1)),truncated:exceso}}
}

function vista([yaw,pitch],h){
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180,s=Math.sin(a),c=Math.cos(a),v=Math.sin(b),u=Math.cos(b)
  const span=Math.max(1.05,h*1.15),cam={span,top:span/2,cols:96,rows:96}
  function girar(p){
    const q=new Float64Array(p.length)
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2],d=c*z-s*x
      q[i]=c*x+s*z;q[i+1]=u*y-v*d;q[i+2]=v*y+u*d
    }
    return q
  }
  // Transformación inversa del punto realmente visible, no del baricentro
  // de su triángulo. Una cara de baja resolución puede cubrir ambos cantos.
  function interior(i,z,h){
    const x=(i%96-48)*span/96,y=(48-Math.floor(i/96))*span/96,d=u*z-v*y
    return Math.abs(s*x+c*d)<.52&&Math.hypot(c*x-s*d,(u*y+v*z)/h)<.415
  }
  return {girar,interior,proyectar:(pos,tri)=>project({pos,tri},cam).z}
}

function medirVista(malla,poses,angulo,h,integrado,superficial){
  const {girar,proyectar,interior}=vista(angulo,h)
  const p=girar(malla.xyz),ref=proyectar(p,malla.referencia)
  const fondo=proyectar(p,malla.resto),sup=proyectar(p,malla.piel),pixeles=[]
  for(let i=0;i<ref.length;i++){
    if(superficial){
      if(Number.isFinite(fondo[i])&&fondo[i]>=sup[i]&&interior(i,fondo[i],h))pixeles.push(i)
    }else if(Number.isFinite(ref[i])&&ref[i]+.003>=Math.max(fondo[i],sup[i]))pixeles.push(i)
  }
  const fracciones=[],expuestos=[]
  for(const {p} of poses){
    const q=girar(p),tejido=proyectar(q,malla.piel),otras=proyectar(q,malla.resto)
    const iris=integrado?proyectar(q,malla.iris):null
    let tapa=0,residuo=0
    for(const i of pixeles){
      const visible=Number.isFinite(tejido[i])&&tejido[i]>=otras[i]-.0001
      if(visible)tapa++
      if(integrado?visible&&Number.isFinite(iris[i])&&iris[i]>=tejido[i]-.0001:!visible)residuo++
    }
    fracciones.push(redondear(tapa/(pixeles.length||1)))
    expuestos.push(redondear(residuo/(pixeles.length||1)))
  }
  return {yaw:angulo[0],pitch:angulo[1],samples:pixeles.length,coverage:fracciones,residual:expuestos}
}

// Comparar el albedo visible al cierre con una corona exterior de la
// misma vista. La mediana descarta la línea oscura de contacto, que sólo
// debe ocupar una fracción pequeña del área tapada. No hay iluminación.
function medirColor(malla,cierre,angulo){
  // El detector puede delimitar sólo la pupila del globo independiente.
  // La corona de piel debe caer fuera del volumen preservado completo.
  const {widthRatio:w,heightRatio:h}=malla
  const {girar}=vista(angulo,h/w)
  const span=1.98*Math.max(w,h)
  const cam={span,top:span/2,cols:96,rows:96}
  const p=girar(cierre)
  const fondo=project({...malla.material,pos:p,tri:malla.epidermis},cam)
  const tapa=project({...malla.material,pos:p,tri:malla.piel},cam)
  const piel=[],centro=[]
  for(let i=0;i<96*96;i++){
    const r=Math.hypot((i%96-48)/w,(Math.floor(i/96)-48)/h)*span/96
    if(r>.645&&r<.88&&fondo.z[i]>-.92*w&&fondo.z[i]<.36*w&&fondo.z[i]>tapa.z[i])piel.push(i)
    if(r<.295&&Number.isFinite(tapa.z[i])&&tapa.z[i]>=fondo.z[i])centro.push(i)
  }
  const datos={yaw:angulo[0],pitch:angulo[1],skinSamples:piel.length,lidSamples:centro.length}
  if(piel.length<80||centro.length<45)return datos
  const tono=(v,ids)=>[0,1,2].map(j=>ids.map(i=>v.rgb[3*i+j]).sort((a,b)=>a-b)[ids.length>>1])
  const skin=tono(fondo,piel),lid=tono(tapa,centro)
  const error=Math.hypot(...skin.map((v,k)=>v-lid[k]))/Math.sqrt(3)
  return {...datos,skin,lid,error:redondear(error)}
}

// Reconstruir la conectividad del GLB definitivo, sin reutilizar los rayos
// ni los índices del constructor. Identificar el volumen rígido más próximo
// al polo anterior y medir también lo que se vea fuera del iris estimado.
function revisarGlobo({xyz,resto,piel},poses,pico,orbit,issues){
  const padre=Int32Array.from({length:xyz.length/3},(_,i)=>i)
  function raiz(i){while(i!==padre[i]){padre[i]=padre[padre[i]];i=padre[i]}return i}
  const distancia=i=>Math.hypot(xyz[3*i],xyz[3*i+1],xyz[3*i+2])
  let semilla=-1,min=Infinity
  for(let i=0;i<resto.length;i+=3){
    const r=raiz(resto[i])
    for(let j=i;j<i+3;j++){
      const k=resto[j],d=distancia(k)
      padre[raiz(k)]=r
      if(d<min){min=d;semilla=k}
    }
  }
  const indices=[],ids=new Set(),origen=semilla<0?-1:raiz(semilla)
  let radio=0
  for(const k of resto)if(raiz(k)===origen){
    indices.push(k);ids.add(k);radio=Math.max(radio,distancia(k))
  }
  const informe={method:'visible-component-v1',vertices:ids.size,triangles:indices.length/3,views:[]}
  if(!ids.size||ids.size!==orbit.preserved.vertices||min>.25){
    issues.push('No se pudo aislar el globo preservado en el GLB')
    return informe
  }
  if(poses.some(({p})=>indices.some(i=>p[3*i]!==xyz[3*i]||
    p[3*i+1]!==xyz[3*i+1]||p[3*i+2]!==xyz[3*i+2])))
    issues.push('La actuación desplaza vértices del globo rígido')
  for(const angulo of vistas){
    const {girar,proyectar}=vista(angulo,2*radio)
    function visibles(pos){
      const p=girar(pos),globo=proyectar(p,indices),fondo=proyectar(p,resto),tejido=proyectar(p,piel)
      let n=0
      for(let i=0;i<globo.length;i++)if(Number.isFinite(globo[i])&&globo[i]+.0001>=Math.max(fondo[i],tejido[i]))n++
      return n
    }
    const samples=visibles(xyz),cerrado=pico===-1?null:visibles(poses[pico].p)
    const residual=cerrado===null||!samples?null:redondear(cerrado/samples)
    informe.views.push({yaw:angulo[0],pitch:angulo[1],samples,visibleAtClosure:cerrado,residual})
  }
  if(informe.views.some(v=>v.samples<45))issues.push('Muestra insuficiente del globo completo en una o más vistas')
  if(informe.views.some(v=>v.residual>.09))issues.push('Globo rígido visible en el cierre fuera del control central')
  return informe
}

// La referencia central puede quedar completamente tapada y aún verse
// esclerótica a izquierda y derecha. Contar la pieza entera proyectada
// frente al resto del personaje para incluir siluetas y vistas oblicuas.
function revisarEsclera(m,pose,externa,o,issues){
  const informe={method:'whole-surface/1',width:externa.w,height:externa.h,vertices:externa.n,views:[]}
  const escala=Math.max(externa.w,externa.h)/o.width
  const angulos=vistas
  for(const angulo of angulos){
    const {girar,proyectar}=vista(angulo,1.52*escala)
    function visibles(p){
      const q=girar(p),globo=proyectar(q,m.esclera),base=proyectar(q,m.resto),sup=proyectar(q,m.piel)
      let total=0,vistos=0
      for(let i=0;i<globo.length;i++)if(Number.isFinite(globo[i])&&globo[i]+.0001>=base[i]){
        total++
        if(globo[i]+.0001>=sup[i])vistos++
      }
      return {total,vistos}
    }
    const a=visibles(m.xyz),b=pose?visibles(pose):null
    informe.views.push({yaw:angulo[0],pitch:angulo[1],reference:a.total,samples:a.vistos,
      visibleAtClosure:b?.vistos??null,residual:a.vistos&&b?redondear(b.vistos/a.vistos):null})
  }
  if(informe.views.some(v=>v.samples<45||v.samples<.35*v.reference))issues.push('Superficie ocular insuficiente en reposo')
  if(informe.views.some(v=>v.residual>.025))issues.push('Esclerótica visible fuera de la zona central al cerrar')
  return informe
}

function muestrear({n,frames,pesos},canal){
  if(canal<0)return []
  let pico=0,boca=0
  for(let i=1;i<frames;i++){
    if(pesos[i*n+canal]>pesos[pico*n+canal])pico=i
    if(pesos[i*n]>pesos[boca*n])boca=i
  }
  const muestras=new Set([pico,boca])
  // Cada intervalo de cierre o reapertura, con sus otros canales activos.
  // Acotar la carga en clips externos que mantengan gestos largos.
  for(let j=1;j<frames;j++){
    const cambio=Math.abs(pesos[(j-1)*n+canal]-pesos[j*n+canal])
    if(cambio<=1e-6)continue
    muestras.add(j-1);muestras.add(j)
    if(cambio>.04)muestras.add(j-.5)
    if(cambio>.22){muestras.add(j-.75);muestras.add(j-.25)}
  }
  const tiempos=[...muestras].sort((a,b)=>a-b),limite=256
  const salida=(tiempos.length>limite?[...new Set([pico,boca,...tiempos.slice(0,limite-2)])].sort((a,b)=>a-b):tiempos).map(frame=>{
    const a=Math.floor(frame)*n,b=Math.ceil(frame)*n
    const t=frame-Math.floor(frame)
    const w=Array.from({length:n},(_,k)=>pesos[a+k]*(1-t)+pesos[b+k]*t)
    return {frame,blink:redondear(w[canal]),w}
  })
  salida.truncada=tiempos.length>limite
  return salida
}

function examinar(g,o,i){
  const orbit=g.orbits?.[i],k=g.names.indexOf('Parpadeo'+(i+1)),canal=k<0?g.names.indexOf('Parpadeo'):k
  const issues=[],result={index:i+1,mode:orbit?.mode??'bilateral',axisYaw:orbit?.yaw??0,poses:[],views:[],issues}
  if(orbit?.reason)issues.push(orbit.reason)
  if(o.covered){issues.push('Órgano cubierto, no evaluable');return result}
  if(orbit?.unresolved)issues.push('Corrección de contacto saturada')
  if(orbit?.collarHeightRatio>.25)issues.push('Separación entre piel y raíz superior al 25 % del ancho ocular')
  if(orbit?.unresolvedIntervals)issues.push('Intervalos sin clave intermedia para el arco de contacto')
  if(canal<0){issues.push('Sin movimiento palpebral local, falta el canal de cierre');return result}
  const externa=referenciaExterna(g,o,orbit)
  const m=vecindad(g,o,canal,orbit,externa)
  if(!externa&&orbit?.mode==='detached-lids')issues.push('No se pudo verificar el volumen ocular completo')
  if(!m){issues.push('Exceso de caras en la órbita, control incompleto');return result}
  result.triangles=m.caras.length
  result.movingTriangles=m.piel.length/3
  if(!m.piel.length){issues.push('Sin movimiento palpebral local');return result}
  const muestras=muestrear(g,canal)
  if(muestras.truncada)issues.push('Presupuesto de poses orbitales agotado, control incompleto')
  const reposo=colisiones(m.xyz,m.caras,null,true)
  result.rest=reposo.metrics
  const poses=muestras.map(({w,frame,blink})=>{
    const p=m.pose(w),{metrics}=colisiones(p,m.caras,reposo.hits,false)
    result.poses.push({frame,blink,...metrics})
    return {p}
  })
  const pico=muestras.findIndex(a=>a.blink>=.985)
  if(pico===-1)issues.push('No se alcanza el cierre completo en la actuación')
  if(result.rest.truncated||result.poses.some(p=>p.truncated))issues.push('Límite de pruebas de colisión, control incompleto')
  if(result.rest.crossings)issues.push('Cruces de tejido presentes en reposo')
  if(result.poses.some(p=>p.newCrossings))issues.push('Nuevas intersecciones de triángulos durante la actuación')
  if(result.poses.some(p=>p.turnedArea>.02))issues.push('Cambio de orientación superior al 2 % del área móvil')
  result.views=vistas.map(a=>medirVista(m,poses,a,o.height/o.width,!orbit,orbit?.mode==='surface-lids'))
  if(result.views.some(v=>v.samples<45))issues.push('Evidencia insuficiente en una o más vistas')
  if(pico!==-1&&result.views.some(v=>v.residual[pico]>.09))issues.push('Superficie ocular expuesta durante el cierre')
  if(orbit?.cuenca){
    result.cuenca=verificarCuenca(orbit.cuenca,o,m,poses)
    if(!result.cuenca||result.cuenca.margenMM<=0)issues.push('Intersección o margen no verificable en la cuenca reconstruida')
  }
  if(orbit?.support?.componentSupport)result.globe=revisarGlobo(m,poses,pico,orbit,issues)
  if(externa){
    result.sclera=revisarEsclera(m,poses[pico]?.p,externa,o,issues)
    if(orbit?.union?.completa){
      result.volumen=medirVolumen(m,poses,o.width)
      if(!result.volumen||result.volumen.vertices!==externa.n)issues.push('Muestra incompleta del volumen del globo')
      else if(result.volumen.variacionMax>.02)issues.push('Variación estimada del volumen ocular superior al 2 %')
      result.banda=medirBanda(m,poses,o.width,orbit.inclinacion)
      const b=result.banda
      if(b.incompleto)issues.push('Apoyos de la banda palpebral sin verificar')
      else if(b.minimoMM<0||b.maximoMM>.025*o.width*1000||b.derivaMaxMM>.002*o.width*1000)
        issues.push('Separación o deriva de la banda palpebral')
    }
  }
  else if(g.costuras&&orbit?.mode==='surface-lids'){
    const original=referenciaExterna({...g,islas:g.islasOriginales},o,orbit)
    if(original){
      const muestra=vecindad(g,o,canal,orbit,original),avisos=[]
      if(muestra){
        const cierre=pico===-1?null:muestra.pose(muestras[pico].w)
        const antes=revisarEsclera(muestra,cierre,original,o,avisos)
        result.costuraUV={metodo:'componente por índices sin unir el atlas',antes,avisos}
      }
    }
  }
  if(orbit&&pico>=0&&m.material){
    const color=vistas.map(a=>medirColor(m,poses[pico].p,a))
    result.material={method:'projected-albedo/1',views:color}
    if(color.filter(v=>Number.isFinite(v.error)).length<3)issues.push('Muestra de material insuficiente en el cierre')
    if(color.filter(v=>v.error>60).length>=3)issues.push('El tono del cierre difiere del entorno en tres o más vistas')
  }
  return result
}

export function auditarOjos(bytes,anatomy){
  const result={method:'triangle-and-depth-v2',relativeTo:'eye-axis',views:vistas.map(([yaw,pitch])=>({yaw,pitch})),
    space:'pre-skinning',eyes:[],issues:[]}
  const g=cargar(bytes)
  for(const [i,o] of anatomy.eyes.entries()){
    const ojo=examinar(g,o,i)
    ojo.decision=ojo.issues.length?'rechazado':'sin alertas en la muestra'
    result.eyes.push(ojo)
    for(const issue of ojo.issues)result.issues.push('Ojo '+(i+1)+' · '+issue)
  }
  if(!result.eyes.length)result.issues.push('Sin ojos para evaluar')
  if(g.costuras)result.unionesUV=g.costuras
  result.rejectedEyes=result.eyes.filter(o=>o.issues.length).map(o=>o.index)
  return result
}
