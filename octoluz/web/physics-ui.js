import {physicsDefaults,validatePhysics} from '/src/physics.js'

const tipos={cloth:'Tela',hair:'Pelo',particles:'Partículas'}
const nombres={width:'Ancho',length:'Largo',columns:'Columnas',rows:'Filas',stiffness:'Rigidez',bend:'Flexión',
  count:'Cantidad',segments:'Tramos',spread:'Dispersión',seed:'Semilla',radius:'Radio',glow:'Emisión',
  life:'Vida (s)',jitter:'Variación',gravity:'Gravedad',drag:'Frenado',bounce:'Rebote',floor:'Suelo',
  position:'Posición',rotation:'Giro (°)',velocity:'Velocidad',wind:'Viento',size:'Tamaño'}
const enteros=['columns','rows','count','segments','seed']
const piezas=new WeakMap()
let actual
function crear(parent,tag,txt='',clase=''){
  const n=document.createElement(tag)
  n.textContent=txt
  if(clase)n.className=clase
  parent.append(n)
  return n
}
function boton(parent,txt,fn,clase=''){
  const b=crear(parent,'button',txt,clase)
  b.type='button'
  b.onclick=fn
  return b
}
function fila(parent,txt){
  const n=crear(parent,'div','','ph-row')
  crear(n,'span',txt)
  return n
}
function lista(parent,txt,opciones,valor,fn){
  const select=crear(fila(parent,txt),'select')
  select.setAttribute('aria-label',txt)
  for(const [id,nombre] of opciones)select.add(new Option(nombre,id))
  select.value=valor??''
  select.onchange=()=>fn(select.value)
}
function numero(parent,valor,k,fn,label=nombres[k]){
  const n=crear(parent,'input')
  n.setAttribute('aria-label',label)
  n.type='number'
  n.step=enteros.includes(k)?'1':k==='radius'?'.001':'any'
  n.value=valor
  n.oninput=()=>fn(n.valueAsNumber)
}
function campo(parent,o,k){
  const linea=fila(parent,nombres[k])
  if(!Array.isArray(o[k]))return numero(linea,o[k],k,x=>o[k]=x)
  const grupo=crear(linea,'div','','ph-trio')
  o[k].forEach((v,i)=>numero(grupo,v,k,x=>o[k][i]=x,nombres[k]+' '+'XYZ'[i]))
}
function apartado(parent,txt){
  const d=crear(parent,'details')
  crear(d,'summary',txt)
  return d
}

export function physicsUI({panel,scene,stage,commit,notify}){
  const bloque=crear(panel,'div','','block ph-controls')
  const efectos=scene.physics||[]
  const titulo=crear(bloque,'div','Simulación','group')
  crear(titulo,'span',String(efectos.length))
  const acciones=crear(bloque,'div','','ph-actions')
  const editor=crear(bloque,'div')
  const objetos=scene.objects.filter(n=>!['point','spot','sun'].includes(n.type))
  function guardar(nuevos){
    try{
      validatePhysics({...scene,physics:nuevos})
      return commit([{op:'physics',effects:nuevos}])
    }catch(e){notify(e.message,true)}
  }
  for(const [tipo,nombre] of Object.entries(tipos)){
    const b=boton(acciones,'+ '+nombre,()=>{
      let i=1
      while(efectos.some(e=>e.id===tipo+i))i++
      actual=tipo+i
      guardar([...efectos,{id:actual,type:tipo}])
    })
    b.disabled=efectos.length>=12
  }
  if(!efectos.length){
    crear(bloque,'p','Añade un efecto y reproduce la toma para verlo en movimiento.')
    return
  }
  if(!efectos.some(e=>e.id===actual))actual=efectos[0].id
  // El borrador sobrevive al desplazamiento por la línea de tiempo de esta revisión.
  const estado=()=>piezas.get(scene)
  if(!estado()){
    piezas.set(scene,new Map())
  }
  function editar(){
    editor.replaceChildren()
    const original=efectos.find(e=>e.id===actual)
    if(!estado().has(actual)){
      const nuevo={...physicsDefaults(original.type),...structuredClone(original)}
      if(original.object&&!original.position)nuevo.position=[0,0,0]
      estado().set(actual,nuevo)
    }
    const p=estado().get(actual)
    lista(editor,'Efecto',efectos.map(e=>[e.id,tipos[e.type]+' · '+e.id]),p.id,id=>{actual=id;editar()})
    const color=crear(fila(editor,'Color'),'input')
    color.type='color'
    color.setAttribute('aria-label','Color de simulación')
    color.value=p.color
    color.oninput=()=>{p.color=color.value}
    function anclaje(parent,r,obstaculo){
      const opciones=[['','Mundo'],...objetos.map(n=>[n.id,n.name+' · '+n.id])]
      lista(parent,obstaculo?'Objeto':'Anclar a',opciones,r.object,id=>{
        if(id)r.object=id
        else delete r.object
        delete r.bone
        r.position=[0,0,0]
        if(obstaculo)forma(r,id&&['box','sphere'].includes(objetos.find(n=>n.id===id)?.type)?'auto':'sphere')
        dibujar()
      })
      const huesos=stage.bones.get(r.object)
      if(huesos?.size)lista(parent,'Hueso',[['','Origen'],...Array.from(huesos.keys(),b=>[b,b])],r.bone,b=>{
        if(b){
          r.bone=b
          if(obstaculo&&!r.shape)forma(r,'sphere')
        }else delete r.bone
        dibujar()
      })
      r.position??=[0,0,0]
      campo(parent,r,'position')
    }
    function forma(r,v){
      delete r.radius
      delete r.size
      if(v==='auto')delete r.shape
      else if(v==='box'){r.shape=v;r.size=[1,1,1]}
      else {r.shape='sphere';r.radius=.24}
    }
    function dibujar(){
      const abiertos=Array.from(datos.querySelectorAll('details'),d=>d.open)
      datos.replaceChildren()
      anclaje(datos,p,false)
      if(p.type==='cloth')lista(datos,'Sujeción',[['top','Borde superior'],['corners','Dos esquinas'],['left','Borde izquierdo'],['none','Libre']],p.pin,v=>p.pin=v)
      const principales=p.type==='cloth'?['width','length']:p.type==='hair'?['count','length','spread']:['count','life','spread','velocity']
      for(const k of [...principales,'wind','gravity'])campo(datos,p,k)
      const ajustes=apartado(datos,'Ajustes físicos')
      const propios=p.type==='cloth'?['columns','rows','stiffness','bend']:p.type==='hair'?['segments','stiffness','bend']:['jitter','seed']
      for(const k of ['rotation',...propios,'radius','glow','drag','bounce'])campo(ajustes,p,k)
      const choques=apartado(datos,'Colisiones · '+p.colliders.length)
      campo(choques,p,'floor')
      p.colliders.forEach((r,i)=>{
        const caja=crear(choques,'div','','ph-collider')
        anclaje(caja,r,true)
        const opciones=[['sphere','Esfera'],['box','Caja']]
        if(!r.bone&&['box','sphere'].includes(objetos.find(o=>o.id===r.object)?.type))opciones.unshift(['auto','Del objeto'])
        lista(caja,'Forma',opciones,r.shape||'auto',v=>{forma(r,v);dibujar()})
        if(r.shape)campo(caja,r,r.shape==='sphere'?'radius':'size')
        boton(caja,'Quitar obstáculo',()=>{p.colliders.splice(i,1);dibujar()},'plain')
      })
      if(p.colliders.length<12)boton(choques,'+ Obstáculo',()=>{
        const auto=objetos.find(n=>['box','sphere'].includes(n.type)&&n.id!==p.object&&!p.colliders.some(r=>r.object===n.id))
        p.colliders.push(auto?{object:auto.id}:{shape:'sphere',position:[0,1,0],radius:.4})
        dibujar()
      })
      ajustes.open=!!abiertos[0]
      choques.open=!!abiertos[1]
    }
    const datos=crear(editor,'div')
    dibujar()
    const pie=crear(editor,'div','','ph-actions')
    boton(pie,'Aplicar',async()=>{
      if(await guardar(efectos.map(e=>e.id===p.id?p:e)))notify('Simulación actualizada')
    },'primary')
    boton(pie,'Restablecer',()=>{estado().delete(p.id);editar()})
    boton(pie,'Quitar',()=>guardar(efectos.filter(e=>e.id!==p.id)),'plain')
    crear(editor,'p','Aplica los ajustes antes de cambiar de escena. Se ven en imagen y vídeo. El GLB conserva solo los objetos y sus pistas.')
  }
  editar()
}
