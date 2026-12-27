import * as T from 'three'
import {joints} from './actor.js'

export const emberPreset={id:'ascuas',type:'particles',position:[0,.12,0],count:180,spread:2.4,
  velocity:[0,1.1,0],wind:[.18,0,0],gravity:.14,life:3.2,radius:.014,color:'#ff944b',glow:3,seed:27}

export const physicsDemo=[
  {op:'new',preset:'empty'},{op:'settings',patch:{title:'Ensayo de viento',fps:24,frames:144}},
  {op:'light',style:'puerto'},{op:'world',patch:{fog:.025,bloom:.2}},
  {op:'camera',patch:{position:[2.15,2.4,6.65],target:[0,1.32,0],fov:32}},
  {op:'add',node:{id:'tarima',type:'box',position:[0,-.12,0],params:{width:12,height:.24,depth:12},material:{color:'#152632'}}},
  {op:'add',node:{id:'vara',type:'box',position:[-.46,2.6,0],params:{width:2.3,height:.06,depth:.06},material:{color:'#efb888',metalness:.8}}},
  {op:'add',node:{id:'bola',type:'sphere',position:[-.4,1,-.28],params:{radius:.55},material:{color:'#df8251',metalness:.58}}},
  {op:'add',node:{id:'soporte',type:'sphere',position:[1.34,2.24,0],params:{radius:.21},material:{color:'#e4b782',metalness:.75}}},
  ...[[0,-.28],[72,.56],[144,-.28]].map(([frame,z])=>({op:'key',id:'bola',channel:'position',frame,value:[-.4,1,z]})),
  {op:'physics',effects:[
    {type:'cloth',id:'seda',object:'vara',position:[0,-.03,0],width:2.16,length:2.25,columns:18,rows:18,wind:[.28,0,2.1],color:'#249eae',colliders:[{object:'bola'}]},
    {type:'hair',id:'borla',object:'soporte',position:[0,-.16,0],count:48,spread:.125,length:1.35,wind:[1.8,0,.8],color:'#f59f58'},
    {...emberPreset,count:95}
  ]}
]
const comunes={position:[0,2.4,0],rotation:[0,0,0],floor:0,gravity:9.81,wind:[1,0,.85],radius:.014,drag:1.2,bounce:.05,glow:0,colliders:[]}
const tejidos={stiffness:.92,bend:.12,length:1.64}
const bases={
  cloth:{...comunes,...tejidos,width:1.65,columns:14,rows:14,pin:'top',color:'#2ebfc1'},
  hair:{...comunes,...tejidos,count:42,segments:10,spread:.21,length:1.2,radius:.013,color:'#e5905c'},
  particles:{...comunes,...emberPreset,jitter:.36,drag:.2,bounce:.32}
}
export function physicsDefaults(type){
  const {id,...efecto}=bases[type]
  return structuredClone(efecto)
}
export const physicsHelp={
  operation:'Use scene_edit with {op:"physics",effects:[...]}. It replaces the whole list, and [] empties it.',
  effect:'Each effect needs id and type. With the optional object and bone, position is the offset from the anchor in metres. It defaults to zero when attached and to the value below in the world. The axes of the anchor turn with the object. Positive gravity points to -Y, wind uses world axes. Local XYZ rotation in degrees.',
  cloth:'pin top, corners, left or none. The origin is the middle of the top edge. Width along X, length along -Y. columns and rows are divisions.',
  hair:'count strands of segments sections, with the root fixed on an XZ disc of radius spread.',
  particles:'count particles with seed, life in seconds, emitter of radius spread, local initial velocity and jitter as variation. Already filled at the start.',
  collision:'The ground is at floor. colliders accepts {object:"boxOrSphereId"} or {object:"actor",bone:"Cabeza",shape:"sphere",radius:0.23,position:[0,0,0]}. The other shape is shape:"box" with size:[width,height,depth].',
  limits:'12 effects, 4096 points in total, 12 colliders per effect, 180 seconds. Shown in the editor, PNG and MP4. The GLB is exported without the simulation.',
  defaults:Object.fromEntries(Object.keys(bases).map(t=>[t,physicsDefaults(t)]))
}
const check=(ok,msg)=>{if(!ok)throw Error('Física · '+msg)}
function campos(o,keys){
  check(o&&typeof o==='object'&&!Array.isArray(o),'Se esperaba un objeto')
  for(const key of Object.keys(o))check(keys.includes(key),'Campo desconocido '+key)
}
const intervalos={
  floor:[-10000,10000],gravity:[-100,100],radius:[.0001,5],drag:[0,50],bounce:[0,1],glow:[0,25],
  stiffness:[.01,1],bend:[0,1],length:[.01,100],width:[.01,100],columns:[2,40,true],rows:[2,40,true],
  count:[1,2048,true],segments:[2,32,true],spread:[0,100],life:[.1,12],jitter:[0,50],seed:[0,4294967295,true]
}
function numero(k,v){
  const [min,max,entero]=intervalos[k]
  check(Number.isFinite(v)&&v>=min&&v<=max&&(!entero||Number.isInteger(v)),k+' debe estar entre '+min+' y '+max+(entero?' y ser entero':''))
}
function vector(k,v){
  const max=['velocity','wind'].includes(k)?100:10000
  check(Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=max&&(k!=='size'||x>0)),k+' requiere tres valores válidos')
}
function referencia(r,objects){
  const obj=objects.get(r.object)
  if(r.object!==undefined)check(obj,'No existe el objeto '+r.object)
  if(r.bone!==undefined){
    const b=r.bone
    check(typeof b==='string'&&b.length<=160&&b.trim()&&!/[\x00-\x1f]/.test(b),'Nombre de hueso inválido')
    check(obj?.rig?Array.from({length:obj.rig.count},(_,i)=>'J'+i).includes(b):obj?.type==='actor'?joints.includes(b):obj?.type==='glb','Hueso o anclaje incorrecto '+b)
  }
  if(r.position!==undefined)vector('position',r.position)
  return obj
}
export function validatePhysics(s){
  if(s.physics===undefined)return s
  check(Array.isArray(s.physics)&&s.physics.length<=12,'Se admiten hasta 12 efectos')
  if(!s.physics.length)return s
  check(s.frames<=180*s.fps,'Acorta la toma a 180 segundos para simular')
  const ids=new Set(),objects=new Map(s.objects.map(o=>[o.id,o]))
  let puntos=0
  for(const e of s.physics){
    check(typeof e?.type==='string'&&Object.hasOwn(bases,e.type),'Tipo de efecto desconocido')
    campos(e,['type','id','object','bone',...Object.keys(bases[e.type])])
    check(typeof e.id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(e.id)&&!ids.has(e.id),'Identificador inválido o duplicado')
    ids.add(e.id)
    referencia(e,objects)
    const p={...bases[e.type],...e}
    for(const k of Object.keys(p)){
      if(Object.hasOwn(intervalos,k))numero(k,p[k])
      if(['velocity','wind','rotation'].includes(k))vector(k,p[k])
    }
    check(typeof p.color==='string'&&/^#[a-f0-9]{6}$/i.test(p.color),'Se necesita color #rrggbb')
    if(p.type==='cloth')check(['top','left','corners','none'].includes(p.pin),'Anclaje de tela inválido')
    puntos+=p.type==='cloth'?(p.rows+1)*(p.columns+1):p.type==='hair'?p.count*(p.segments+1):p.count
    check(puntos<=4096,'Se admiten 4096 puntos entre todos los efectos')
    check(Array.isArray(p.colliders)&&p.colliders.length<=12,'Se admiten 12 obstáculos por efecto')
    for(const r of p.colliders){
      campos(r,['object','bone','position','shape','radius','size'])
      const obj=referencia(r,objects)
      if(r.shape===undefined){
        check(['sphere','box'].includes(obj?.type)&&!r.bone&&r.radius===undefined&&r.size===undefined,'Para otros objetos indica shape y sus dimensiones')
      }else if(r.shape==='sphere'){
        check(r.size===undefined,'La esfera usa radius')
        numero('radius',r.radius)
      }else {
        check(r.shape==='box'&&r.radius===undefined,'El obstáculo debe ser sphere o box')
        vector('size',r.size)
      }
    }
  }
  return s
}

const V=T.Vector3,Q=T.Quaternion
const cero=[0,0,0]
const ejes=['x','y','z']
function marco(r,nodes,bones){
  const obj=r.bone?bones.get(r.object)?.get(r.bone):nodes.get(r.object)
  check(!r.object||obj,'No se encontró el anclaje '+r.object+(r.bone?' / '+r.bone:''))
  const origen=new V(),orientacion=new Q(),escala=new V(1,1,1),offset=new V(...(r.position??cero))
  const rotacion=new Q().setFromEuler(new T.Euler(...(r.rotation??cero).map(T.MathUtils.degToRad)))
  const t=new V()
  function actualizar(){
    if(obj){
      obj.matrixWorld.decompose(origen,orientacion,escala)
      orientacion.normalize()
      origen.add(t.copy(offset).applyQuaternion(orientacion))
    }else{
      origen.copy(offset)
      orientacion.identity()
    }
    orientacion.multiply(rotacion)
  }
  return {origen,orientacion,escala,actualizar}
}

// Resolver en el espacio del obstáculo permite rotar cajas junto al personaje.
function obstaculo(r,config,nodes,bones,margen){
  const m=marco(r,nodes,bones),inv=new Q(),t=new V(),normal=new V()
  const forma=r.shape??config.type,params=config?.params||{}
  const dimensiones=new V(...(r.size??[params.width??1,params.height??1,params.depth??1]))
  const mitad=new V(),radioBase=r.radius??params.radius??.5
  let radio
  function actualizar(){
    m.actualizar()
    inv.copy(m.orientacion).invert()
    const {x,y,z}=m.escala
    radio=margen+radioBase*(r.shape?1:Math.max(Math.abs(x),Math.abs(y),Math.abs(z)))
    mitad.copy(dimensiones).multiplyScalar(.5)
    if(!r.shape)mitad.multiply(m.escala)
    mitad.addScalar(margen)
  }
  function resolver(p){
    t.subVectors(p,m.origen)
    if(forma==='sphere'){
      const d=t.lengthSq()
      if(d>=radio*radio)return null
      if(d<1e-18)normal.set(0,1,0)
      else normal.copy(t).multiplyScalar(1/Math.sqrt(d))
      p.copy(m.origen).addScaledVector(normal,radio)
      return normal
    }
    t.applyQuaternion(inv)
    const x=mitad.x-Math.abs(t.x),y=mitad.y-Math.abs(t.y),z=mitad.z-Math.abs(t.z)
    if(x<=0||y<=0||z<=0)return null
    const eje=x<y&&x<z?'x':y<z?'y':'z'
    normal.set(0,0,0)
    normal[eje]=t[eje]<0?-1:1
    normal.applyQuaternion(m.orientacion)
    p.addScaledVector(normal,Math.min(x,y,z))
    return normal
  }
  return {actualizar,resolver}
}

// Un generador independiente por partícula y ciclo evita depender del orden de visita.
function azar(semilla){
  let x=semilla|0
  return ()=>{
    x=(x+0x6d2b79f5)|0
    let a=Math.imul(x^x>>>15,1|x)
    a^=a+Math.imul(a^a>>>7,61|a)
    return ((a^a>>>14)>>>0)/4294967296
  }
}
function tejido(p){
  const reposo=[],fijos=[],enlaces=[],caras=[]
  function conectar(a,b,k){
    if(k>0)enlaces.push([a,b,reposo[a].distanceTo(reposo[b]),k])
  }
  if(p.type==='cloth'){
    const c=p.columns+1
    for(let j=0;j<=p.rows;j++)for(let i=0;i<c;i++){
      const n=reposo.length
      reposo.push(new V(p.width*(i/p.columns-.5),-p.length*j/p.rows,0))
      fijos.push(p.pin==='top'?j===0:p.pin==='corners'?j===0&&(i===0||i===p.columns):p.pin==='left'&&i===0)
      if(i)conectar(n,n-1,p.stiffness)
      if(j)conectar(n,n-c,p.stiffness)
      if(i>1)conectar(n,n-2,p.bend)
      if(j>1)conectar(n,n-2*c,p.bend)
      if(i&&j){
        conectar(n,n-c-1,p.stiffness*.56)
        conectar(n-1,n-c,p.stiffness*.56)
        caras.push(n-c-1,n-1,n,n-c-1,n,n-c)
      }
    }
  }else if(p.type==='hair'){
    for(let i=0;i<p.count;i++){
      const a=i*2.39996323,r=p.spread*Math.sqrt((i+.5)/p.count),l=p.length*(.94+.06*Math.cos(i*13.7))
      for(let j=0;j<=p.segments;j++){
        const n=reposo.length,u=j/p.segments
        reposo.push(new V(r*Math.cos(a)*(1+.25*u),-l*u,r*Math.sin(a)*(1+.25*u)))
        fijos.push(!j)
        if(j)conectar(n,n-1,p.stiffness)
        if(j>1)conectar(n,n-2,p.bend)
        if(j)for(let k=0;k<4;k++){
          const a=4*n+k,b=4*n+(k+1)%4
          caras.push(a-4,b-4,b,a-4,b,a)
        }
      }
    }
  }else for(let i=0;i<p.count;i++)reposo.push(new V())
  return {reposo,fijos,enlaces,caras}
}

// El pelo se dibuja como tubos afilados. Las partículas comparten un solo dibujo instanciado.
function visual(p,puntos,caras,edades,vida){
  if(p.type==='particles'){
    const color=new T.Color(p.color).multiplyScalar(1+p.glow)
    const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color}),p.count)
    const matriz=new T.Matrix4(),tinte=new T.Color()
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    function pintar(){
      for(let i=0;i<p.count;i++){
        const f=edades[i]/vida
        const r=p.radius*(.75+.25*Math.sin(i*31.7))*Math.min(1,f*12,(1-f)*4)
        mesh.setMatrixAt(i,matriz.makeScale(r,r,r).setPosition(puntos[i]))
        mesh.setColorAt(i,tinte.setScalar(1.05-.72*f))
      }
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    }
    return {mesh,pintar}
  }
  const pelo=p.type==='hair'
  const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(puntos.length*(pelo?12:3)),3)
  geo.setAttribute('position',pos.setUsage(T.DynamicDrawUsage))
  geo.setIndex(caras)
  const mat=new T.MeshStandardMaterial({color:p.color,roughness:pelo?.48:.76,emissive:p.color,emissiveIntensity:p.glow,side:T.DoubleSide})
  const mesh=new T.Mesh(geo,mat)
  mesh.castShadow=mesh.receiveShadow=true
  const eje=new V(),lateral=new V(),normal=new V(),v=new V(),frente=new V(0,0,1)
  function pintar(){
    for(let i=0;i<puntos.length;i++){
      if(!pelo){
        puntos[i].toArray(pos.array,i*3)
        continue
      }
      const j=i%(p.segments+1)
      eje.subVectors(puntos[i+(j<p.segments?1:0)],puntos[i-(j?1:0)]).normalize()
      if(!j)normal.copy(frente)
      lateral.crossVectors(eje,normal)
      if(lateral.lengthSq()<1e-8)lateral.set(1,0,0)
      lateral.normalize()
      normal.crossVectors(lateral,eje).normalize()
      const r=p.radius*(1-.91*j/p.segments)
      for(let k=0;k<4;k++){
        v.copy(puntos[i]).addScaledVector(k%2?normal:lateral,k<2?r:-r)
        v.toArray(pos.array,12*i+k*3)
      }
    }
    pos.needsUpdate=true
    geo.computeVertexNormals()
  }
  return {mesh,pintar}
}
function simulador(efecto,nodes,bones,objects,dt){
  const p={...bases[efecto.type],...efecto}
  if(p.object&&!efecto.position)p.position=cero
  const m=marco(p,nodes,bones)
  const obstaculos=p.colliders.map(r=>obstaculo(r,objects.get(r.object),nodes,bones,p.radius))
  const {reposo,fijos,enlaces,caras}=tejido(p)
  const puntos=reposo.map(()=>new V()),vel=reposo.map(()=>new V()),anterior=reposo.map(()=>new V())
  const particulas=p.type==='particles',vida=particulas?Math.ceil(p.life/dt):0
  const edades=new Uint16Array(puntos.length)
  const {mesh,pintar}=visual(p,puntos,caras,edades,vida)
  mesh.name=p.id
  mesh.frustumCulled=false
  const t=new V(),arriba=new V(0,1,0),viento=new V(...p.wind)
  const amortiguacion=Math.exp(-p.drag*dt)
  function preparar(){
    m.actualizar()
    for(const o of obstaculos)o.actualizar()
  }
  function anclar(i){
    puntos[i].copy(reposo[i]).applyQuaternion(m.orientacion).add(m.origen)
  }
  function emitir(i,tick){
    const rand=azar(p.seed^Math.imul(i+1,0x85157af5)^Math.imul(tick,0x45d9f3b))
    const ang=rand()*Math.PI*2,r=Math.sqrt(rand())*p.spread
    puntos[i].set(r*Math.cos(ang),0,r*Math.sin(ang)).applyQuaternion(m.orientacion).add(m.origen)
    vel[i].fromArray(p.velocity)
    for(const eje of ejes)vel[i][eje]+=(2*rand()-1)*p.jitter
    vel[i].applyQuaternion(m.orientacion)
    edades[i]=0
  }
  function rebotar(v,n){
    const vn=v.dot(n)
    if(vn<0)v.addScaledVector(n,-vn*(1+p.bounce)).multiplyScalar(.96)
  }
  function colision(i){
    const q=puntos[i]
    for(const o of obstaculos){
      const n=o.resolver(q)
      if(n)rebotar(vel[i],n)
    }
    if(q.y<p.floor+p.radius){
      q.y=p.floor+p.radius
      rebotar(vel[i],arriba)
    }
  }
  function integrar(i,tiempo){
    const a=vel[i],q=puntos[i]
    // Una ráfaga viajera evita aplicar la misma fuerza en todos los puntos.
    a.multiplyScalar(amortiguacion)
    a.addScaledVector(viento,dt*(1+.34*Math.sin(tiempo*3.1+q.x*2.7+q.y*2)+.18*Math.cos(tiempo*5.2-q.z*4)))
    a.y-=p.gravity*dt
    q.addScaledVector(a,dt)
  }
  function inicio(){
    preparar()
    for(let i=0;i<puntos.length;i++){
      if(particulas){
        const edad=Math.floor(azar(p.seed^i)()*vida)
        emitir(i,-edad)
        for(let j=0;j<edad;j++){
          integrar(i,(j-edad)*dt)
          colision(i)
        }
        edades[i]=edad
      }else{
        anclar(i)
        vel[i].set(0,0,0)
      }
      if(!fijos[i])colision(i)
    }
  }
  function paso(tick){
    preparar()
    const tiempo=tick*dt
    for(let i=0;i<puntos.length;i++){
      if(particulas){
        if(++edades[i]>=vida)emitir(i,tick)
        else integrar(i,tiempo)
        colision(i)
      }else if(fijos[i])anclar(i)
      else{
        anterior[i].copy(puntos[i])
        integrar(i,tiempo)
      }
    }
    if(particulas)return
    // Proyección de restricciones de longitud, cizalla y flexión en varias pasadas.
    for(let k=0;k<4;k++){
      for(let j=0;j<enlaces.length;j++){
        const [a,b,longitud,rigidez]=enlaces[k%2?enlaces.length-1-j:j]
        t.subVectors(puntos[b],puntos[a])
        const d=t.length()
        if(d<1e-12)continue
        const f=(1-longitud/d)*rigidez*(fijos[a]||fijos[b]?1:.5)
        if(!fijos[a])puntos[a].addScaledVector(t,f)
        if(!fijos[b])puntos[b].addScaledVector(t,-f)
      }
      for(let i=0;i<puntos.length;i++)if(!fijos[i]){
        if(k===3)vel[i].subVectors(puntos[i],anterior[i]).multiplyScalar(1/dt)
        colision(i)
      }
    }
  }
  function guardar(){
    const a=new Float64Array(puntos.length*7)
    for(let i=0;i<puntos.length;i++){
      puntos[i].toArray(a,7*i)
      vel[i].toArray(a,7*i+3)
      a[7*i+6]=edades[i]
    }
    return a
  }
  function recuperar(a){
    for(let i=0;i<puntos.length;i++){
      puntos[i].fromArray(a,7*i)
      vel[i].fromArray(a,7*i+3)
      edades[i]=a[7*i+6]
    }
  }
  return {mesh,pintar,inicio,paso,guardar,recuperar}
}

export function createPhysics({scene,nodes=new Map(),bones=new Map(),document:s,evaluateBase}){
  validatePhysics(s)
  if(!s.physics?.length)return {pose(){},dispose(){}}
  const objects=new Map(s.objects.map(o=>[o.id,o]))
  const pasos=Math.ceil(60/s.fps),dt=1/(pasos*s.fps)
  const dinamico=!!evaluateBase&&s.physics.some(e=>e.object||e.colliders?.some(r=>r.object))
  const sims=s.physics.map(e=>simulador(e,nodes,bones,objects,dt))
  const grupo=new T.Group()
  grupo.name='Simulación'
  for(const sim of sims)grupo.add(sim.mesh)
  scene.add(grupo)
  // 32 estados como máximo además del inicial. Se conservan las velocidades al rebobinar.
  const salto=Math.max(1,Math.ceil(s.frames*pasos/32)),cache=new Map()
  let tick=-1
  function pose(frame){
    const destino=Math.round(T.MathUtils.clamp(frame,0,s.frames)*pasos)
    check(Number.isFinite(destino),'Fotograma inválido')
    if(tick===destino)return
    let movido=false
    function evaluar(n){
      if(dinamico){
        evaluateBase(n/pasos)
        movido=true
      }
    }
    if(tick===-1){
      evaluar(0)
      for(const sim of sims)sim.inicio()
      cache.set(0,sims.map(sim=>sim.guardar()))
      tick=0
    }
    let base=Math.floor(destino/salto)*salto
    while(!cache.has(base))base-=salto
    if(tick>destino||base>tick){
      const estado=cache.get(base)
      sims.forEach((sim,i)=>sim.recuperar(estado[i]))
      tick=base
    }
    while(tick<destino){
      evaluar(++tick)
      for(const sim of sims)sim.paso(tick)
      if(tick%salto===0&&!cache.has(tick))cache.set(tick,sims.map(sim=>sim.guardar()))
    }
    if(movido&&frame!==tick/pasos)evaluateBase(frame)
    for(const sim of sims)sim.pintar()
  }
  function dispose(){
    scene.remove(grupo)
    cache.clear()
    for(const {mesh} of sims){
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose?.()
    }
  }
  return {pose,dispose}
}
