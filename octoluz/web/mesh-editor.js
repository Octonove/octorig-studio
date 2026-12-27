// SPDX-License-Identifier: MIT
import * as T from 'three'
import {shapes,geometry} from '/src/model.js'
import {meshData,meshApply,meshOps,meshParams,meshStats} from '/src/mesh-tools.js'

const el=(tag,cls='',text='')=>{
  const n=document.createElement(tag)
  n.className=cls;n.textContent=text
  return n
}
const section=(parent,cls)=>{
  const n=el('div',cls)
  parent.append(n)
  return n
}
function button(parent,label,fn,cls=''){
  const b=el('button',cls,label)
  b.type='button'
  b.onclick=fn
  parent.append(b)
  return b
}
function field(parent,label,value,step=.01){
  const l=el('label','me-field',label),n=el('input')
  n.type='number';n.step=step;n.value=value
  l.append(n);parent.append(l)
  return n
}
function dropdown(parent,label,options){
  const n=el('select')
  n.setAttribute('aria-label',label)
  for(const [key,value] of options)n.add(new Option(value,key))
  parent.append(n)
  return n
}
const xyz=(parent,values)=>['X','Y','Z'].map((a,i)=>field(parent,a,values[i]))
const values=fields=>fields.map(n=>n.valueAsNumber)
const direction=new T.Vector3(0,0,1)

export function meshEditor({panel,node,stage,canvas,scene,commit,notify,gizmo,redraw}) {
  if(!node||!shapes.includes(node.type))return
  const root=stage.nodes.get(node.id),target=root?.children.find(x=>x.isMesh)
  if(!target)return
  const sectionEl=el('details','mesh-editor')
  const summary=el('summary','','Editar malla')
  sectionEl.append(summary)
  if(panel.firstElementChild)panel.firstElementChild.after(sectionEl)
  else panel.append(sectionEl)
  if(node.rig||!node.visible){
    sectionEl.append(el('p','',node.rig?'Desvincula la cadena antes de editar la topología.':'Activa la visibilidad para editar.'))
    return
  }
  const area=section(sectionEl,'me-area')
  const modes=section(area,'me-grid me-modes')
  const info=el('output','me-info')
  const note=el('p','me-tip')
  area.append(info,note)
  const commands=section(area,'me-grid')
  const move=section(area,'me-sector')
  const delta=xyz(section(move,'me-xyz'),[0,.1,0])
  const extrude=section(area,'me-sector')
  const extrudeFields=section(extrude,'me-grid')
  const amount=field(extrudeFields,'Distancia',.15)
  const inset=field(extrudeFields,'Inset (0–0,95)',0)
  const extrudeButtons=section(extrude,'me-grid')
  const bevel=section(area,'me-grid me-sector')
  const width=field(bevel,'Ancho',.04)
  const brush=section(area,'me-sector')
  const brushFields=section(brush,'me-grid')
  const radius=field(brushFields,'Radio',.25)
  const strength=field(brushFields,'Fuerza',.04)
  const kind=dropdown(brush,'Dirección de brocha',[['normal','Normal de la cara'],['xyz','Dirección XYZ local']])
  const dirGroup=section(brush,'me-xyz')
  const dir=xyz(dirGroup,[0,1,0])
  dirGroup.hidden=true
  kind.onchange=()=>{dirGroup.hidden=kind.value!=='xyz'}
  const symmetry=section(area,'me-sector')
  const axisRow=section(symmetry,'me-grid')
  const axis=dropdown(axisRow,'Eje de simetría',[['x','Eje X'],['y','Eje Y'],['z','Eje Z']])
  const side=dropdown(axisRow,'Lado de origen',[['flip','Reflejar'],['positive','De + a −'],['negative','De − a +']])
  const planeRow=section(symmetry,'me-grid')
  const offset=field(planeRow,'Plano',0)
  const second=scene.objects.filter(n=>n.id!==node.id&&shapes.includes(n.type)&&!n.rig)
  const csg=section(area,'me-sector')
  csg.append(el('strong','','Operación booleana'))
  const other=dropdown(csg,'Segundo sólido',second.map(n=>[n.id,n.name+' · '+n.id]))
  const boolRow=section(csg,'me-grid')
  const boolMode=dropdown(boolRow,'Operación',[['difference','Restar'],['union','Unir'],['intersection','Intersecar']])
  csg.hidden=!second.length
  csg.append(el('p','','Usa la posición base de ambas piezas y oculta la segunda al guardar.'))
  const history=section(area,'me-grid me-sector')
  const original=target.geometry
  const ray=new T.Raycaster(),helpers=new T.Group()
  const enabled=gizmo.enabled,previousCursor=canvas.style.cursor
  const selected=new Map(),modeButtons=new Map(),past=[]
  let m,initial,hide=new Set(),mode='faces',pointer=null,ring,active=false,last,stroke=false
  const fail=e=>notify(e.message||String(e),true)
  function dispose() {
    for(const obj of [...helpers.children]){
      helpers.remove(obj);obj.material.dispose();obj.geometry.dispose()
    }
  }
  function layer(obj) {
    obj.renderOrder=1024+helpers.children.length
    obj.raycast=()=>{}
    helpers.add(obj)
    return obj
  }
  function visual(){
    dispose()
    const pts=ids=>new T.BufferGeometry().setFromPoints(ids.map(i=>m.v[i]))
    if(mode==='brush'){
      ring=layer(new T.Mesh(new T.RingGeometry(.96,1,48),
        new T.MeshBasicMaterial({color:0x76fff0,depthTest:false,side:T.DoubleSide,transparent:true})))
      ring.visible=false
    } else {
      layer(new T.LineSegments(new T.WireframeGeometry(target.geometry),
        new T.LineBasicMaterial({color:0x89e2dc,transparent:true,opacity:.38,depthWrite:false})))
      if(mode==='vertices')layer(new T.Points(new T.BufferGeometry().setFromPoints(m.v),
        new T.PointsMaterial({color:0x88fae0,size:5,sizeAttenuation:false})))
      if(selected.size){
        const ids=[...selected.values()]
        const style={color:0xff9f40,transparent:true,depthTest:false,depthWrite:false}
        if(mode==='faces')layer(new T.Mesh(pts(ids.flatMap(i=>m.f[i])),
          new T.MeshBasicMaterial({...style,side:T.DoubleSide,opacity:.84})))
        if(mode==='edges')layer(new T.LineSegments(pts(ids.flat()),new T.LineBasicMaterial(style)))
        const vertices=mode==='faces'?ids.flatMap(i=>m.f[i]):ids.flat()
        layer(new T.Points(pts(vertices),new T.PointsMaterial({...style,size:8,sizeAttenuation:false})))
      }
    }
    const items=[...selected.keys()]
    info.textContent=m.v.length+' vértices · '+m.f.length+' caras'+(items.length?'\nSelección ('+items.length+')  '+items.slice(0,6).join(', ')+(items.length>6?'…':''):'')
    for(const [name,b] of modeButtons)b.setAttribute('aria-pressed',String(name===mode))
    note.textContent=mode==='brush'?'Arrastra sobre la superficie. Mayús invierte la fuerza. Alt + arrastrar gira la vista.':
      'Clic para seleccionar. Mayús añade o quita. Alt + arrastrar gira la vista.'
    move.hidden=mode==='brush'
    extrude.hidden=mode!=='faces'
    bevel.hidden=mode!=='edges'
    brush.hidden=mode!=='brush'
    clear.hidden=mode==='brush'
    subdivide.textContent=mode==='faces'&&items.length?'Dividir caras':'Subdividir'
    undo.disabled=!past.length
    restore.disabled=m===initial
    save.textContent=m===initial&&node.type!=='mesh'?'Convertir a malla':'Guardar malla'
    redraw()
  }
  function preview(){
    if(target.geometry!==original)target.geometry.dispose()
    target.geometry=geometry({type:'mesh',params:meshParams(m)})
    for(const n of second){
      const o=stage.nodes.get(n.id)
      if(o)o.visible=n.visible&&!hide.has(n.id)
    }
    selected.clear()
    visual()
  }
  function apply(step){
    try {
      const result=meshApply(m,step,{node,scene})
      past.push({m,hide})
      if(past.length>12)past.shift()
      if(step.op==='boolean')hide=new Set([...hide,step.other])
      m=result
      preview()
    } catch(e){fail(e)}
  }
  function switchMode(name){
    if(mode!==name)selected.clear()
    mode=name
    visual()
  }
  for(const [name,label] of [['vertices','Vértices'],['edges','Aristas'],['faces','Caras'],['brush','Brocha']])
    modeButtons.set(name,button(modes,label,()=>switchMode(name)))
  const clear=button(commands,'Deseleccionar',()=>{selected.clear();visual()})
  const subdivide=button(commands,'Subdividir',()=>apply({op:'subdivide',faces:mode==='faces'&&selected.size?[...selected.values()]:undefined}))
  button(move,'Mover selección',()=>apply({op:'move',[mode]:[...selected.values()],delta:values(delta)}))
  for(const [op,label] of [['region','Extruir región'],['individual','Individual']])
    button(extrudeButtons,label,()=>apply({op:'extrude',distance:amount.valueAsNumber,inset:inset.valueAsNumber,mode:op,faces:[...selected.values()]}))
  button(bevel,'Biselar',()=>apply({op:'bevel',width:width.valueAsNumber,edges:selected.size?[...selected.values()]:undefined}))
  bevel.append(el('p','me-wide','Sin selección, bisela todas las crestas convexas.'))
  button(planeRow,'Simetría',()=>apply({op:'mirror',axis:axis.value,side:side.value,offset:offset.valueAsNumber}))
  button(boolRow,'Calcular',()=>apply({op:'boolean',mode:boolMode.value,other:other.value}))
  const undo=button(history,'Atrás',()=>{
    if(!past.length)return
    const prev=past.pop()
    m=prev.m;hide=prev.hide
    preview()
  })
  const restore=button(history,'Restaurar',()=>{
    past.length=0;m=initial;hide=new Set()
    preview()
  })
  const save=button(area,'Guardar malla',async()=>{
    try {
      const stats=meshStats(m)
      save.disabled=true
      if(await commit(meshOps(scene,node,m,hide),node.id))notify('Malla guardada · '+stats.faces+' caras')
    } catch(e){fail(e)} finally {save.disabled=false}
  },'primary')
  area.append(el('p','','Guardar integra los modificadores. Al cerrar o cambiar de selección se descartan los cambios sin guardar.'))

  function hitAt(e) {
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera({x:(e.clientX-rect.left)*2/rect.width-1,y:1-(e.clientY-rect.top)*2/rect.height},stage.camera)
    const hit=ray.intersectObject(target,false)[0]
    if(!hit)return
    return {i:hit.faceIndex,p:target.worldToLocal(hit.point),n:hit.face.normal}
  }
  function pick(hit,more){
    if(!more)selected.clear()
    if(hit){
      const {i,p}=hit
      const f=m.f[i]
      let item=i
      if(mode==='vertices')item=f.reduce((a,b)=>m.v[a].distanceToSquared(p)<m.v[b].distanceToSquared(p)?a:b)
      if(mode==='edges'){
        let d=Infinity
        for(let j=0;j<3;j++){
          const a=f[j],b=f[(j+1)%3]
          const q=new T.Line3(m.v[a],m.v[b]).closestPointToPoint(p,true,new T.Vector3())
          if(q.distanceToSquared(p)<d){
            d=q.distanceToSquared(p);item=a<b?[a,b]:[b,a]
          }
        }
      }
      const key=Array.isArray(item)?item.join('–'):String(item)
      if(selected.has(key))selected.delete(key)
      else selected.set(key,item)
    }
    visual()
  }
  function paint(e,hit){
    ring.visible=Boolean(hit)
    redraw()
    if(!hit)return
    const {p,n}=hit
    const r=radius.valueAsNumber
    ring.position.copy(p)
    ring.quaternion.setFromUnitVectors(direction,n)
    ring.scale.setScalar(Number.isFinite(r)?Math.abs(r):0)
    if(pointer===null||last&&p.distanceTo(last)<r*.13)return
    try {
      const next=meshApply(m,{op:'sculpt',center:p.toArray(),radius:r,
        direction:kind.value==='xyz'?values(dir):n.toArray(),strength:strength.valueAsNumber*(e.shiftKey?-1:1)})
      if(!stroke){
        past.push({m,hide})
        if(past.length>12)past.shift()
        stroke=true
      }
      last=p
      m=next
      // Durante el trazo solo cambian las posiciones y las normales.
      const geo=target.geometry,pos=geo.attributes.position
      for(let i=0;i<m.f.length;i++)for(let j=0;j<3;j++){
        const q=m.v[m.f[i][j]]
        pos.setXYZ(3*i+j,q.x,q.y,q.z)
      }
      pos.needsUpdate=true
      geo.computeVertexNormals();geo.computeBoundingSphere();geo.computeBoundingBox()
    } catch(err){if(!last)fail(err);last=p}
  }
  const intercept=e=>{e.preventDefault();e.stopImmediatePropagation()}
  function down(e) {
    if(e.button!==0||e.altKey||pointer!==null)return
    intercept(e)
    canvas.setPointerCapture(e.pointerId)
    pointer=e.pointerId
    const hit=hitAt(e)
    if(mode==='brush')paint(e,hit)
    else pick(hit,e.shiftKey)
  }
  function motion(e){
    if(mode!=='brush'||e.altKey||e.buttons&&pointer===null)return
    if(pointer!==null)intercept(e)
    paint(e,hitAt(e))
  }
  function up(e) {
    if(e.pointerId!==pointer)return
    intercept(e)
    pointer=null;last=null
    if(stroke){stroke=false;preview()}
  }
  function leave(){
    if(mode==='brush'&&ring){ring.visible=false;redraw()}
  }
  const listeners={pointerdown:down,pointermove:motion,pointerup:up,pointercancel:up,pointerleave:leave}
  function stop(){
    if(!active)return
    active=false
    for(const [name,fn] of Object.entries(listeners))canvas.removeEventListener(name,fn,true)
    if(pointer!==null&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
    pointer=null;last=null;stroke=false
    canvas.style.cursor=previousCursor
    gizmo.enabled=enabled
    dispose()
    target.remove(helpers)
    if(target.geometry!==original)target.geometry.dispose()
    target.geometry=original
    for(const id of hide){
      const obj=stage.nodes.get(id)
      if(obj)obj.visible=scene.objects.find(o=>o.id===id).visible
    }
    past.length=0;selected.clear()
    redraw()
  }
  sectionEl.ontoggle=()=>{
    if(!sectionEl.open)return stop()
    if(active||!sectionEl.isConnected)return
    try {
      initial=m=meshData(node)
      hide=new Set()
      active=true
      target.add(helpers)
      gizmo.enabled=false
      canvas.style.cursor='crosshair'
      for(const [name,fn] of Object.entries(listeners))canvas.addEventListener(name,fn,true)
      preview()
    }catch(e){stop();sectionEl.open=false;fail(e)}
  }
  return stop
}
