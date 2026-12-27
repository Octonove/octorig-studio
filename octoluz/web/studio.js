import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {device,build,meter} from '/src/stage.js'
import {shapes,defaultsFor} from '/src/model.js'
import {tracksOf,sample,lights,moods,lenses} from '/src/scene.js'
import {icon} from './icons.js'
import {lightSheet} from '/src/study.js'
import {meshEditor} from './mesh-editor.js'
let cleanupMesh
import {ikUI} from './ik-ui.js'
import {sequenceUI} from './sequence-ui.js'
import {physicsUI} from './physics-ui.js'
import {installAssistant} from './assistant.js'

const $=q=>document.querySelector(q)
const el=(tag,cls='',text='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=text;return x}
const block=(parent,cls,txt='')=>{const x=el('div',cls,txt);parent.append(x);return x}
const button=(txt,fn,ic='',cls='')=>{
  const b=el('button',cls,txt)
  if(ic)b.prepend(icon(ic))
  b.onclick=fn
  return b
}
const round=n=>+n.toFixed(4)
const names={box:'Caja',sphere:'Esfera',cylinder:'Cilindro',cone:'Cono',torus:'Toroide',capsule:'Cápsula',lathe:'Torno',extrude:'Extrusión',mesh:'Malla',point:'Punto',sun:'Sol',spot:'Foco',actor:'Robot Faro',group:'Grupo',glb:'Modelo GLB',camera:'Cámara',world:'Mundo',position:'Posición',rotation:'Rotación',scale:'Escala',target:'Objetivo',intensity:'Potencia',exposure:'Exposición',fov:'Campo visual',radius:'Radio',width:'Ancho',height:'Altura',bevel:'Bisel',tube:'Tubo',depth:'Fondo',segments:'Segmentos',glow:'Emisión',metalness:'Metal',roughness:'Rugosidad',twist:'Torsión',taper:'Estrechar',bend:'Curvar',flute:'Estriar',speed:'Velocidad',angle:'Ángulo',fog:'Niebla',env:'Reflejos',bloom:'Resplandor',color:'Color',emissive:'Luz propia'}
const sign=t=>lights.includes(t)?'sun':['group','actor','camera','sphere'].includes(t)?t:'cube'
const canvas=$('#canvas'),vp=$('#viewport'),panel=$('#inspector'),dialog=$('#dialog'),body=$('#body')
const axes=['#ff947b','#7bdcb7','#87bfff']
let stage,state,s,dev,orbit,gizmo,helper,grid,tracks=[],frame=24,playing=false,free=false,rigOn=false,gridOn=false
let selection='nova',bone='Cabeza',tab='object',mode='select',busy=false,dirty=true,toastTimer,drag=false
const collapsed=new Set(['base'])
let lastTime=0,startFrame=0
const soundtrack=new Audio()
soundtrack.preload='auto'
function syncVoice(force=false){
  if(!playing||!s?.voice){soundtrack.pause();return}
  const seconds=frame/s.fps
  if(Number.isFinite(soundtrack.duration)&&seconds>=soundtrack.duration){soundtrack.pause();return}
  if(force||Math.abs(soundtrack.currentTime-seconds)>.12)soundtrack.currentTime=seconds
  if(force||soundtrack.paused&&soundtrack.readyState>=2){
    soundtrack.play().catch(e=>{if(e.name!=='AbortError')notify('No se pudo reproducir la voz',true)})
  }
}
$('#voice').onclick=async()=>{
  play(false)
  const p=modal('Pista de voz')
  const {voices}=await api('voices')
  const pick=list({'':'Sin voz'},'',()=>{})
  for(const {wav} of voices)pick.append(new Option(wav,wav))
  pick.value=s.voice||''
  row(p,'Archivo WAV',pick)
  p.append(el('p','','El WAV comienza en el fotograma cero. Se escucha al reproducir y se incluye en el MP4 de OctoLuz Ray. Añade grabaciones en la carpeta assets del proyecto.'))
  p.append(button('Guardar pista',async()=>{
    if(await commit([{op:'voice',file:pick.value||null}]))dialog.close()
  },'','primary wide'))
}
function notify(msg,bad=false){
  const t=$('#toast')
  t.hidden=false;t.classList.toggle('bad',bad);t.textContent=msg
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},bad?6500:3200)
}
function warn(e){
  const msg=e.message||String(e)
  if(dialog.open) {
    body.querySelector('.error')?.remove()
    const p=block(body,'error',msg);p.style.color='#ff9f87'
  }else notify(msg,true)
  console.error(msg)
}
window.addEventListener('unhandledrejection',e=>warn(e.reason))
async function api(name,post){
  const opts=post?{method:'POST',headers:{'X-OctoLuz':'1','Content-Type':post instanceof File?'model/gltf-binary':'application/json'},body:post instanceof File?post:JSON.stringify(post)}:{}
  const r=await fetch('/api/'+name,opts)
  if(!r.ok)throw Error((await r.json()).error||'No se pudo completar')
  return r.json()
}
function modal(title){
  $('#dialogTitle').textContent=title
  body.replaceChildren()
  if(!dialog.open)dialog.showModal()
  return body
}
const assistant=installAssistant({
  api,modal,dialog,play,button,el,notify,addObject,lights,
  context:()=>({state,selection,busy}),
  reload:async(id,file)=>{
    busy=true
    try {
      await load(await api('state'),false)
      const subject=s.objects.find(n=>n.id===id)||s.objects.find(n=>file&&n.file===file)
      if(subject)select(subject.id)
    } finally {busy=false}
  }
})
$('#close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog && (e.clientX<dialog.getBoundingClientRect().left||e.clientX>dialog.getBoundingClientRect().right))dialog.close()}
const selected=()=>s?.objects.find(n=>n.id===selection)
const currentTrack=(id,channel,joint)=>tracks.find(t=>t[0].id===id && t[0].channel===channel && t[0].bone===joint)
const valueOf=(id,channel,base,joint)=>{const t=currentTrack(id,channel,joint);return t?sample(t,frame):base}
const set=(patch,id=selection)=>commit([{op:'set',id,patch}])
function key(id,channel,value,joint) {
  return {op:'key',id,channel,value,frame:Math.round(frame),ease:$('#ease').value,...(joint?{bone:joint}:{})}
}
function patchValue(id,channel,value,joint){
  if(joint||currentTrack(id,channel,joint))return commit([key(id,channel,value,joint)])
  if(['camera','world'].includes(id))return commit([{op:id,patch:{[channel]:value}}])
  return set({[channel]:value},id)
}
async function commit(ops,selectAfter){
  if(busy)return false
  busy=true;play(false)
  const old=selection
  try{
    if(ops.some(o=>o.op==='load' || o.node?.type==='glb' || (o.patch?.rig&&selected()?.type==='glb'))){
      const test=await api('edit',{revision:state.revision,ops,dryRun:true})
      const trial=await build(test.scene,dev)
      trial.dispose()
    }
    const next=await api('edit',{revision:state.revision,ops})
    if(selectAfter)selection=selectAfter
    await load(next,!ops.some(o=>['new','load','camera'].includes(o.op)||o.id==='camera'))
    return true
  }catch(e){
    selection=old
    if(e.message.includes('revisión'))await load(await api('state'),false)
    if(stage){seek(frame);inspect()}
    warn(e)
    return false
  }finally{busy=false}
}
function resize(){
  if(!stage)return
  const factor=Math.min(devicePixelRatio,1.5,1920/Math.max(1,vp.clientWidth))
  stage.resize(Math.max(1,Math.round(vp.clientWidth*factor)),Math.max(1,Math.round(vp.clientHeight*factor)))
  dirty=true
}
function overlay(){
  if(!stage)return
  gizmo.detach()
  if(helper){stage.scene.remove(helper);helper.dispose();helper=null}
  const obj=stage.nodes.get(selection)
  if(obj && mode!=='select'){
    gizmo.setMode(mode);gizmo.attach(obj)
  }
  if(obj && rigOn && stage.bones.get(selection)?.size){
    helper=new T.SkeletonHelper(obj)
    helper.material.depthTest=false;helper.material.transparent=true;helper.renderOrder=999
    stage.scene.add(helper)
  }
  grid.visible=gridOn
  $('#grid').classList.toggle('active',gridOn)
  $('#skeleton').classList.toggle('active',rigOn)
  $('#view span').textContent=free?'Vista libre':'Cámara'
  $('#info').textContent=(selected()?.name||'Cámara')+'   /   '+(free?'Perspectiva':'Plano de cámara')
  dirty=true
}
function installControls(){
  orbit=new OrbitControls(stage.camera,canvas)
  orbit.minDistance=.05;orbit.maxDistance=350
  orbit.addEventListener('start',()=>{play(false)})
  orbit.addEventListener('change',()=>{dirty=true})
  gizmo=new TransformControls(stage.camera,canvas)
  gizmo.setSize(.75)
  const ui=gizmo.getHelper()
  stage.scene.add(ui)
  gizmo.addEventListener('dragging-changed',e=>{drag=e.value;orbit.enabled=!drag})
  gizmo.addEventListener('change',()=>{dirty=true})
  gizmo.addEventListener('mouseUp',()=>{
    const obj=gizmo.object
    if(!obj)return
    const ch={translate:'position',rotate:'rotation',scale:'scale'}[mode]
    const val=ch==='rotation'?obj.rotation.toArray().slice(0,3).map(T.MathUtils.radToDeg):obj[ch].toArray()
    patchValue(selection,ch,val.map(round))
  })
  grid=new T.GridHelper(40,40,0x68dec5,0x536e75)
  grid.position.y=.005
  stage.scene.add(grid)
}
async function load(next,preserve=true){
  const before=stage?.camera.position.clone(),focus=orbit?.target.clone()
  const fresh=await build(next.scene,dev)
  if(stage){
    cleanupMesh?.();cleanupMesh=null
    helper?.dispose();helper=null;gizmo.detach();gizmo.dispose();orbit.dispose();grid.dispose();stage.dispose()
  }
  if(!s&&next.scene.voice)frame=0
  if(next.scene.voice!==s?.voice){
    soundtrack.pause()
    if(next.scene.voice)soundtrack.src='/api/voice?file='+encodeURIComponent(next.scene.voice)
    else {soundtrack.removeAttribute('src');soundtrack.load()}
  }
  state=next;s=next.scene;stage=fresh;tracks=tracksOf(s)
  $('#voice').classList.toggle('active',!!s.voice)
  $('#voice').title=s.voice||'Pista de voz'
  if(!selected()&&!['camera','world'].includes(selection)){selection=s.objects[0]?.id||'camera';tab='object'}
  if(tab==='rig'&&!stage.bones.get(selection)?.size)tab='object'
  frame=Math.min(s.frames,Math.round(frame))
  free=!!(preserve&&free&&before)
  installControls()
  const target=stage.pose(frame)
  if(free){stage.camera.position.copy(before);orbit.target.copy(focus)}
  else orbit.target.fromArray(target)
  orbit.update()
  resize();overlay();tree();inspect();timeline()
  $('#loading').hidden=true
  $('#title').value=s.title
  $('#save').textContent='Guardado · v'+state.revision
  $('#undo').disabled=!state.parent;$('#redo').disabled=!state.redo?.length
  $('#status').textContent='Proyecto local  ·  Revisión '+state.revision
  let tris=0,bones=0
  stage.content.traverse(o=>{if(o.isMesh)tris+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;if(o.isBone)bones++})
  $('#stats').textContent=s.objects.length+' objetos     ·     '+Math.round(tris).toLocaleString('es-ES')+' triángulos     ·     '+bones+' huesos'
  document.querySelectorAll('#moods button').forEach(b=>b.classList.toggle('chosen',moods[b.dataset.style][0]===s.world.color))
  dirty=true
}
function select(id,newTab='object'){
  selection=id;tab=newTab
  if(!stage.bones.get(id)?.has(bone))bone=stage.bones.get(id)?.keys().next().value
  overlay();tree();inspect();timeline()
}
function tree(){
  const root=$('#tree'),scroll=root.scrollTop
  root.replaceChildren()
  function line(n,depth=0){
    const row=block(root,'node'+(n.id===selection?' active':'')+(n.visible===false?' off':'')+(lights.includes(n.type)?' light':''))
    row.dataset.id=n.id;row.style.paddingLeft=(6+depth*14)+'px'
    row.onclick=()=>select(n.id)
    if(n.type==='group') {
      const toggle=button('',e=>{e.stopPropagation();if(!collapsed.delete(n.id))collapsed.add(n.id);tree()},collapsed.has(n.id)?'right':'down','plain disclose')
      row.append(toggle)
    }
    row.append(icon(sign(n.type)),el('span','label',n.name))
    if(n.id!=='camera'){
      const b=button('',e=>{e.stopPropagation();set({visible:!n.visible},n.id)},n.visible?'eye':'off','plain')
      b.title=n.visible?'Ocultar':'Mostrar'
      row.append(b)
    }
    if(!collapsed.has(n.id))s.objects.filter(x=>x.parent===n.id).forEach(x=>line(x,depth+1))
  }
  line({id:'camera',type:'camera',name:'Cámara'})
  block(root,'sub','OBJETOS')
  s.objects.filter(n=>!n.parent&&!lights.includes(n.type)).forEach(n=>line(n))
  block(root,'sub','LUCES')
  s.objects.filter(n=>!n.parent&&lights.includes(n.type)).forEach(n=>line(n))
  root.scrollTop=scroll
}
function field(type,v,fn,step=.05){
  const x=el('input');x.type=type
  if(type==='checkbox')x.checked=v
  else x.value=Number.isFinite(v)?round(v):v
  if(type==='number')x.step=step
  x.onchange=()=>{if(type==='number'&&!Number.isFinite(x.valueAsNumber)){x.value=v;return}fn(type==='number'?x.valueAsNumber:type==='checkbox'?x.checked:x.value)}
  return x
}
function list(values,v,fn){
  const x=el('select')
  for(const [id,label] of Object.entries(values))x.append(new Option(label,id))
  x.value=v;x.onchange=()=>fn(x.value)
  return x
}
function row(parent,name,control){
  const r=block(parent,'row')
  r.append(el('span','',name),control)
  return r
}
function section(name){
  const p=block(panel,'block')
  if(name)block(p,'group',name)
  return p
}
function channel(parent,id,ch,base,joint){
  const v=valueOf(id,ch,base,joint)
  const save=v=>patchValue(id,ch,v,joint)
  const on=currentTrack(id,ch,joint)?.find(k=>k.frame===frame)
  const d=button('',()=>commit([on?{...on,op:'unkey'}:key(id,ch,v,joint)]),'key','diamond'+(on?' on':''))
  d.title=on?'Quitar clave':'Crear clave aquí'
  if(Array.isArray(v)){
    const r=row(parent,names[ch]+(ch==='rotation'?' · °':''),d)
    r.classList.add('full')
    const fields=block(r,'fields')
    v.forEach((value,i)=>{
      const label=el('label'),axis=el('em','','XYZ'[i])
      axis.style.color=axes[i]
      const input=field('number',value,next=>save(v.map((a,j)=>j===i?next:a)),ch==='rotation'?1:.05)
      input.setAttribute('aria-label',(joint||id)+' '+ch+' '+'XYZ'[i])
      label.append(axis,input);fields.append(label)
    })
  } else row(parent,names[ch],field('number',v,save,ch==='fov'?1:.05)).append(d)
}
function bonePanel(){
  const n=selected(),all=stage.bones.get(selection)
  const p=section('Esqueleto')
  if(!all?.size){
    if(n&&(shapes.includes(n.type)||n.type==='glb')){
      p.append(el('p','','Asigna pesos por distancia a lo largo de un eje. Útil para una cola, un tallo o un cable.'))
      const axis=list({x:'X',y:'Y',z:'Z'},'y',()=>{})
      const count=field('number',5,()=>{},1);count.min=2;count.max=24
      row(p,'Eje',axis);row(p,'Huesos',count)
      p.append(button('Vincular malla',()=>commit([{op:'set',id:n.id,patch:{rig:{axis:axis.value,count:count.valueAsNumber}}}]).then(ok=>{if(ok){rigOn=true;select(n.id,'rig')}}),'bone','wide'))
    } else p.append(el('p','','Selecciona una malla o añade un personaje para trabajar con sus huesos.'))
    return
  }
  if(!all.has(bone))bone=all.keys().next().value
  row(p,'Hueso',list(Object.fromEntries([...all.keys()].map(k=>[k,k])),bone,v=>{bone=v;inspect();timeline()}))
  channel(p,n.id,'rotation',[0,0,0],bone)
  p.append(el('p','','Los ángulos se suman a la pose base. Cada ajuste crea una clave en el fotograma actual.'))
  p.append(button(rigOn?'Ocultar esqueleto':'Mostrar esqueleto',()=>{rigOn=!rigOn;overlay();inspect()},'bone','wide'))
  if(n.rig)p.append(button('Desvincular cadena',()=>{
    const ops=s.keys.filter(k=>k.id===n.id&&k.bone).map(k=>({...k,op:'unkey'}))
    ops.push({op:'set',id:n.id,patch:{rig:null}})
    commit(ops)
  },'close','wide'))
}
function actions(n){
  const p=section('Movimiento')
  const box=block(p,'inline')
  for(const [style,label] of [['idle','Reposo'],['wave','Saludo'],['walk','Marcha']])box.append(button(label,async()=>{
    if(await commit([{op:'gesture',id:n.id,style}])){seek(0);play(true)}
  }))
  p.append(el('p','','El gesto sustituye las pistas de huesos del personaje. Puedes deshacerlo.'))
}
const faceSelection=new Map()
let syncExpression
function expressionPanel(n){
  const face=stage.expressions,items=face.names(n.id)
  if(!items.length)return
  const box=section('Expresiones'),pick=el('select')
  pick.id='expression-name';pick.setAttribute('aria-label','Expresión')
  for(const name of items)pick.append(new Option(name,name))
  if(items.includes(faceSelection.get(n.id)))pick.value=faceSelection.get(n.id)
  const slider=el('input'),amount=el('input')
  slider.type='range';slider.id='expression-slider'
  slider.style.accentColor='var(--mint)'
  amount.type='number';amount.id='expression-value';amount.style.maxWidth='61px'
  for(const input of [slider,amount]){
    input.min=0;input.max=1;input.step=.01
    input.setAttribute('aria-label',input===slider?'Intensidad de la expresión':'Valor de la expresión')
  }
  const bar=el('div','row'),actions=el('div','inline'),info=el('p')
  const args=()=>({op:'expression',id:n.id,name:pick.value,frame:Math.round(frame)})
  const record=button('Grabar',()=>{
    const value=amount.valueAsNumber
    if(!Number.isFinite(value)||value<0||value>1)return notify('Usa un valor entre 0 y 1.',true)
    commit([{...args(),value,ease:$('#ease').value}])
  },'key')
  record.id='expression-save'
  const remove=button('Quitar clave',()=>commit([{...args(),remove:true}]),'trash')
  remove.id='expression-remove'
  const revert=button('Cancelar prueba',()=>{face.clear();dirty=true;syncExpression()},'undo','wide plain')
  revert.id='expression-reset'
  bar.append(slider,amount);actions.append(record,remove)
  box.append(pick,bar,actions,revert,info)
  let track
  syncExpression=()=>{
    if(stage.expressions!==face)return
    const f=Math.round(frame),value=face.value(n.id,pick.value)
    const exists=track?.some(k=>k.frame===f)
    slider.value=amount.value=round(value)
    revert.hidden=true
    slider.disabled=amount.disabled=record.disabled=playing
    remove.disabled=playing||!exists
    info.textContent='F'+f+' · '+(exists?'Clave guardada':track?'Pista de expresión':'Valor del modelo o clip')+
      (playing?' · Pausa para editar.':' · Pulsa Grabar para guardar el ajuste.')
  }
  pick.onchange=()=>{
    face.clear();dirty=true
    faceSelection.set(n.id,pick.value)
    track=tracks.find(([k])=>k.id===n.id&&k.channel==='expression'&&k.name===pick.value)
    syncExpression()
  }
  slider.oninput=amount.oninput=e=>{
    const value=e.target.valueAsNumber
    record.disabled=!Number.isFinite(value)||value<0||value>1
    if(record.disabled)return
    if(e.target===slider)amount.value=value
    else slider.value=value
    face.preview(n.id,pick.value,value)
    revert.hidden=false
    dirty=true
  }
  pick.onchange()
}
function inspect(){
  if(syncExpression){stage.expressions.clear();syncExpression=undefined;dirty=true}
  cleanupMesh?.();cleanupMesh=null
  const n=selected(),scroll=panel.scrollTop
  panel.replaceChildren()
  for(const b of document.querySelectorAll('nav button')){
    b.classList.toggle('active',b.dataset.tab===tab)
    b.onclick=()=>{tab=b.dataset.tab;inspect();timeline()}
  }
  if(tab==='world'){
    const p=section('Luz ambiental'),w=s.world
    const patch=patch=>commit([{op:'world',patch}])
    row(p,'Fondo',field('color',w.color,color=>patch({color})))
    channel(p,'world','exposure',w.exposure)
    row(p,'Curva',list(Object.fromEntries(lenses.map(t=>[t,t])),w.tone,tone=>patch({tone})))
    for(const k of ['env','bloom','fog'])row(p,names[k],field('number',w[k],v=>patch({[k]:v}),k==='fog'?.005:.025))
    p.append(button('Medir exposición',measure,'sun','wide'))
    const c=section('Cámara')
    for(const k of ['position','target','fov'])channel(c,'camera',k,s.camera[k])
    physicsUI({panel,scene:s,stage,commit,notify,api})
  } else if(tab==='rig'){
    panel.append(assistant.rigButton())
    bonePanel()
    ikUI({panel,scene:s,stage,commit,notify,api,selection,bone,frame})
    if(n?.type==='actor')actions(n)
  } else if(!n){
    const c=section('Cámara')
    for(const k of ['position','target','fov'])channel(c,'camera',k,s.camera[k])
    c.append(button('Guardar el encuadre',pin,'pin','wide'))
  } else {
    const p=section(names[n.type]+' · '+n.id)
    p.append(field('text',n.name,name=>set({name})))
    const t=section('Transformación')
    if(lights.includes(n.type)){
      row(t,'Color',field('color',n.color,color=>set({color})))
      channel(t,n.id,'intensity',n.intensity)
      row(t,'Sombras',field('checkbox',n.shadow,shadow=>set({shadow})))
      if(n.type==='spot')row(t,'Ángulo',field('number',n.angle,angle=>set({angle}),1))
    }
    for(const k of lights.includes(n.type)?n.type==='point'?['position']:['position','target']:['position','rotation','scale']) channel(t,n.id,k,n[k])
    const groups=s.objects.filter(x=>x.type==='group'&&x.id!==n.id)
    if(groups.length)row(t,'Grupo',list(Object.fromEntries([['','Escena'],...groups.map(x=>[x.id,x.name])]),n.parent||'',parent=>set({parent:parent||null})))
    if(n.type==='actor')actions(n)
    if(stage.bones.get(n.id).size){
      const r=section('Rig · '+stage.bones.get(n.id).size+' huesos')
      r.append(button('Editar pose',()=>{rigOn=true;select(n.id,'rig')},'bone','wide'))
    }
    if(n.type==='glb'){
      const b=section('Modelo')
      b.append(el('p','',n.file))
      if(!n.sequence){
        row(b,'Clip',list(Object.fromEntries([['','Sin clip'],...stage.clips.get(n.id).map(x=>[x.name,x.name])]),n.clip||'',clip=>set({clip:clip||null})))
        row(b,'Velocidad',field('number',n.speed??1,speed=>set({speed})))
      }
      sequenceUI({panel:b,node:n,clips:stage.clips.get(n.id),scene:s,modal,dialog,play,button,el,commit,notify})
      expressionPanel(n)
      b.append(button('Validar con OctoRig',async()=>{const p=modal('OctoRig');p.append(el('pre','',JSON.stringify(await api('inspect',{file:n.file}),null,2)))},'bone','wide'))
    }
    if(shapes.includes(n.type)){
      const b=section('Geometría')
      for(const [k,v] of Object.entries({...defaultsFor(n.type),...n.params})) {
        if(k==='local')continue
        if(typeof v==='number')row(b,names[k],field('number',v,val=>set({params:{[k]:val}}),k==='segments'?1:.025))
        else b.append(button('Editar '+({profile:'perfil',vertices:'vértices',indices:'índices'}[k]),()=>{
          const p=modal('Geometría · '+k),area=el('textarea')
          area.value=JSON.stringify(v)
          p.append(area,button('Aplicar',async()=>{if(await set({params:{[k]:JSON.parse(area.value)}}))dialog.close()},'key','wide'))
        },'cube','wide'))
      }
      const m=section('Material PBR')
      for(const [k,v] of Object.entries(n.material))row(m,names[k],field(typeof v==='number'?'number':'color',v,val=>set({material:{[k]:val}})))
      const mod=section('Modificadores')
      n.modifiers.forEach(({type,amount},i)=>{
        const r=row(mod,names[type],field('number',amount,v=>set({modifiers:n.modifiers.map((item,j)=>j===i?{type,amount:v}:item)})))
        r.append(button('',()=>set({modifiers:n.modifiers.filter((_,j)=>i!==j)}),'close','plain'))
      })
      const add=block(mod,'inline')
      add.append(list({twist:'Torsión',taper:'Estrechar',bend:'Curvar',flute:'Estriar'},'twist',()=>{}),button('Añadir',()=>set({modifiers:[...n.modifiers,{type:add.firstChild.value,amount:add.firstChild.value==='flute'?.1:.3}]}),'plus'))
    }
    const a=block(section(''),'inline')
    a.append(button('Duplicar',()=>duplicate(n),'copy'),button('Quitar',()=>remove(n),'trash'))
  }
  if(tab==='object'&&shapes.includes(n?.type))cleanupMesh=meshEditor({panel,node:n,stage,canvas,scene:s,commit,select,notify,api,orbit,gizmo,redraw:()=>{dirty=true}})
  panel.scrollTop=scroll
}
function timeline(){
  const labels=$('#labels'),ruler=$('#ruler')
  labels.replaceChildren();ruler.replaceChildren()
  $('#fps').value=s.fps;$('#frames').value=s.frames;$('#frame').max=s.frames
  block(labels,'track','PISTAS   /   '+tracks.length)
  block(ruler,'track')
  const rows=[...tracks].sort((a,b)=>Number(b[0].id===selection)-Number(a[0].id===selection))
  if(!rows.length)block(labels,'track','Sin claves')
  for(const t of rows){
    const first=t[0],name=s.objects.find(n=>n.id===first.id)?.name||names[first.id]
    const active=first.id===selection && (first.bone?first.bone===bone:tab!=='rig')
    const css='track'+(active?' active':'')
    const label=block(labels,css,name+'  /  '+(first.bone||first.name||names[first.channel]))
    label.onclick=()=>{
      if(first.channel==='expression')faceSelection.set(first.id,first.name)
      bone=first.bone;select(first.id,first.bone?'rig':first.id==='world'?'world':'object')
      if(first.channel==='expression')$('#expression-name')?.scrollIntoView({block:'nearest'})
    }
    const row=block(ruler,css)
    for(const k of t){
      const dot=block(row,'dot')
      dot.style.left=(100*k.frame/s.frames)+'%'
      dot.title='F'+k.frame+' · '+k.ease
    }
  }
  const step=Math.max(1,Math.round(Math.ceil(s.frames/10/s.fps*2)*s.fps/2))
  for(let i=0;i<=s.frames;i+=step){
    const tick=block(ruler,'tick',String(Math.round(i)))
    tick.style.left=(100*i/s.frames)+'%'
    tick.style.height=(rows.length+1)*25+'px'
  }
  const cursor=block(ruler,'')
  cursor.id='cursor';cursor.append(el('b'))
  cursor.style.height=Math.max((rows.length+1)*25,$('#sheet').clientHeight-1)+'px'
  timeDisplay()
}
function timeDisplay(){
  const i=Math.round(frame)
  $('#cursor').style.left=100*frame/s.frames+'%'
  $('#cursor b').textContent=i
  for(const tick of document.querySelectorAll('#ruler .tick'))tick.style.visibility=Math.abs(+tick.textContent-frame)<s.frames*.025?'hidden':'visible'
  if(document.activeElement!==$('#frame'))$('#frame').value=i
}
function seek(v,refresh=true){
  frame=Math.max(0,Math.min(s.frames,v))
  const target=stage.pose(frame,!free)
  if(!free)orbit.target.fromArray(target)
  timeDisplay();dirty=true
  if(refresh)inspect()
  else syncExpression?.()
}
function play(go){
  if(!s)return
  if(!go&&playing)seek(Math.round(frame))
  playing=go
  syncExpression?.()
  if(playing&&frame>=s.frames)seek(0)
  startFrame=frame;lastTime=performance.now()
  syncVoice(true)
  $('#play').replaceChildren(icon(go?'pause':'play'))
}
function advance(dir){
  play(false)
  const seekable=s.keys.filter(k=>k.id===selection)
  const times=[...new Set((seekable.length?seekable:s.keys).map(k=>k.frame))].sort((a,b)=>a-b)
  seek(dir<0?times.reverse().find(f=>f<frame)??0:times.find(f=>f>frame)??s.frames)
}
function insert(){
  play(false)
  if(tab==='rig'&&stage.bones.get(selection)?.has(bone))return commit([key(selection,'rotation',valueOf(selection,'rotation',[0,0,0],bone),bone)])
  const id=tab==='world'?'world':selection
  const obj=selected()
  const keys=id==='world'?['exposure']:id==='camera'?['position','target','fov']:lights.includes(obj.type)?['position','intensity']:['position','rotation','scale']
  const values=id==='world'?s.world:id==='camera'?{position:stage.camera.position.toArray(),target:orbit.target.toArray(),fov:stage.camera.fov}:obj
  commit(keys.map(ch=>key(id,ch,id==='camera'?values[ch]:valueOf(id,ch,values[ch]))))
}
function scrub(e){
  const r=$('#ruler').getBoundingClientRect()
  seek(Math.round((e.clientX-r.left)/r.width*s.frames))
}
$('#ruler').onpointerdown=e=>{play(false);$('#ruler').setPointerCapture(e.pointerId);scrub(e)}
$('#ruler').onpointermove=e=>{if($('#ruler').hasPointerCapture(e.pointerId))scrub(e)}
$('#play').onclick=()=>play(!playing)
$('#start').onclick=()=>{play(false);seek(0)}
$('#end').onclick=()=>{play(false);seek(s.frames)}
$('#next').onclick=()=>advance(1)
$('#prev').onclick=()=>advance(-1)
$('#insert').onclick=insert
$('#frame').onchange=e=>{play(false);seek(Math.round(+e.target.value));e.target.value=frame}
for(const k of ['fps','frames','title'])$('#'+k).onchange=async e=>{
  if(!await commit([{op:'settings',patch:{[k]:k==='title'?e.target.value:+e.target.value}}]))e.target.value=s[k]
}
function modeSet(m){
  mode=m
  document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('active',b.dataset.mode===m))
  if(stage)overlay()
}
for(const [id,title] of Object.entries({select:'Seleccionar · Q',translate:'Mover · G',rotate:'Girar · R',scale:'Escalar · S'})){
  const b=button('',()=>modeSet(id),id,'plain')
  b.title=title;b.dataset.mode=id;$('#modes').append(b)
}
modeSet('select')
function pin(){
  const p={position:stage.camera.position.toArray().map(round),target:orbit.target.toArray().map(round),fov:stage.camera.fov}
  if(tracks.some(t=>t[0].id==='camera'))commit(Object.entries(p).map(([k,v])=>key('camera',k,v)))
  else commit([{op:'camera',patch:p}])
}
$('#pin').onclick=pin
$('#view').onclick=()=>{free=false;seek(frame);orbit.update();overlay()}
$('#view').title='Volver a la cámara de escena'
$('#expand').onclick=()=>document.body.classList.toggle('focus')
$('#grid').onclick=()=>{gridOn=!gridOn;overlay()}
$('#skeleton').onclick=()=>{rigOn=!rigOn;overlay();inspect()}
$('#undo').onclick=()=>commit([{op:'undo'}])
$('#redo').onclick=()=>commit([{op:'redo'}])
const ray=new T.Raycaster()
let begin
canvas.addEventListener('pointerdown',e=>{begin={x:e.clientX,y:e.clientY,axis:gizmo?.axis}})
canvas.addEventListener('pointermove',e=>{
  if(begin&&e.buttons&&!drag&&!begin.axis&&Math.hypot(begin.x-e.clientX,begin.y-e.clientY)>3 && !free){free=true;overlay()}
})
canvas.addEventListener('wheel',()=>{free=true;overlay()},{passive:true})
canvas.addEventListener('pointerup',e=>{
  const initial=begin;begin=null
  if(!initial||initial.axis||drag||Math.hypot(initial.x-e.clientX,initial.y-e.clientY)>4)return
  const rect=canvas.getBoundingClientRect()
  ray.setFromCamera({x:(e.clientX-rect.left)*2/rect.width-1,y:1-(e.clientY-rect.top)*2/rect.height},stage.camera)
  const objects=new Map([...stage.nodes].map(([id,obj])=>[obj,id]))
  for(const hit of ray.intersectObject(stage.content,true)){
    let o=hit.object,id=null,visible=true
    while(o){if(!o.visible)visible=false;if(!id)id=objects.get(o);o=o.parent}
    if(id&&visible)return select(id)
  }
})
function newId(prefix){
  let i=1
  while(stage.nodes.has(prefix+i))i++
  return prefix+i
}
function addObject(type,extra={},wav){
  const id=newId(type)
  const node={id,name:names[type],type,position:lights.includes(type)?[2,3,2]:['actor','group','glb'].includes(type)?[0,0,0]:[0,.8,0],...extra}
  dialog.close();tab='object'
  return commit([{op:'add',node},...(wav?[{op:'voice',file:wav}]:[])],id)
}
function duplicate(n){
  const id=newId(n.type)
  const node={...n,id,name:(n.name.slice(0,70)+' copia'),position:[n.position[0]+1.25,...n.position.slice(1)]}
  const keys=s.keys.filter(k=>k.id===n.id).map(k=>({...k,id,op:'key'}))
  commit([{op:'add',node},...keys],id)
}
function remove(n){
  if(!n)return
  const ops=s.objects.filter(x=>x.parent===n.id).map(x=>({op:'set',id:x.id,patch:{parent:null}}))
  commit([...ops,{op:'remove',id:n.id}])
}
$('#add').onclick=async()=>{
  const x=modal('Añadir a la escena'),box=block(x,'choices')
  for(const t of ['actor','group',...shapes,...lights])box.append(button(names[t],()=>addObject(t),sign(t)))
  x.append(button('Importar GLB',()=>$('#import').click(),'import','wide'))
  const lib=await api('library')
  for(const item of lib.files)if(!item.error)x.append(button(item.file.slice(0,34),()=>addObject('glb',{file:item.file,clip:item.clips[0]}),'cube','wide'))
}
async function openFile(file){
  if(!file)return
  if(file.name.toLowerCase().endsWith('.glb')){
    const asset=await api('import?name='+encodeURIComponent(file.name),file)
    const ok=await addObject('glb',{file:asset.file,name:file.name.slice(0,65),clip:asset.clips[0]})
    if(ok)notify(asset.meshes+' mallas · '+asset.bones.length+' huesos · '+asset.clips.length+' clips')
  }else{
    const scene=JSON.parse(await file.text())
    dialog.close()
    await commit([{op:'load',scene}])
  }
}
$('#import').onchange=e=>{const file=e.target.files[0];e.target.value='';openFile(file)}
vp.ondragover=e=>e.preventDefault()
vp.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0])}
function download(file,url){
  const a=el('a')
  a.href=url;a.download=file;a.click()
}
$('#file').onclick=()=>{
  const p=modal('Archivo')
  const box=block(p,'choices')
  box.append(button('Abrir GLB o JSON',()=>$('#import').click(),'import'),button('Guardar JSON',()=>{
    const blob=new Blob([JSON.stringify(s,null,2)],{type:'application/json'})
    const url=URL.createObjectURL(blob)
    download('escena.octoluz.json',url);setTimeout(()=>URL.revokeObjectURL(url),5000);dialog.close()
  },'export'))
  for(const [preset,txt] of [['empty','Nueva escena'],['demo','Escena de Faro']])box.append(button(txt,()=>{
    dialog.close();free=false;frame=preset==='demo'?24:0
    commit([{op:'new',preset}],preset==='demo'?'nova':'camera')
  },preset==='demo'?'actor':'file'))
  p.append(el('p','','Cada cambio se guarda en tu equipo. Puedes recuperar la escena anterior con Deshacer. El JSON referencia los archivos GLB de la biblioteca.'))
}
for(const [style,colors] of Object.entries(moods)){
  const b=button(style[0].toUpperCase()+style.slice(1),()=>commit([{op:'light',style}]))
  const swatch=el('span','swatch')
  swatch.style.background='linear-gradient(140deg,'+colors[1]+','+colors[2]+' 55%,'+colors[0]+')'
  b.prepend(swatch);b.dataset.style=style;$('#moods').append(b)
}
function measure(){
  play(false)
  const all=[grid,gizmo.getHelper(),helper].filter(Boolean)
  const visible=all.map(o=>o.visible)
  all.forEach(o=>o.visible=false)
  stage.draw()
  const m=meter(canvas)
  all.forEach((o,i)=>o.visible=visible[i])
  dirty=true
  const p=modal('Fotómetro · centro del plano')
  const exp=valueOf('world','exposure',s.world.exposure)
  const suggested=+T.MathUtils.clamp(exp*2**m.deltaEV,.05,8).toFixed(3)
  p.append(el('p','','Luminancia de pantalla en el 50 % central del ancho y el 80 % de la altura. La propuesta lleva el percentil 90 hacia 0,77.'))
  p.append(el('pre','','Mediana       '+m.median+'\nPercentil 90  '+m.p90+'\nAltas luces   '+m.whitePct+' %\nNegros        '+m.blackPct+' %\nAjuste        '+m.deltaEV+' EV'))
  p.append(button('Usar exposición '+suggested,()=>{dialog.close();patchValue('world','exposure',suggested)},'sun','wide primary'))
}
$('#meter').onclick=measure
$('#study').onclick=async()=>{
  play(false)
  const p=modal('Comparar luces · F'+frame)
  dialog.classList.add('study')
  dialog.addEventListener('close',()=>dialog.classList.remove('study'),{once:true})
  const notice=el('p','','Preparando cuatro variantes del mismo plano…')
  p.append(notice)
  const {url,readings}=await lightSheet(s,frame)
  if(!dialog.open||!dialog.classList.contains('study'))return
  const img=el('img')
  img.src=url;img.alt='Comparación de luz de puerto, ocaso, luna y estudio'
  notice.textContent='Elige una receta para aplicarla. Cierra la ventana para conservar la iluminación actual.'
  p.append(img)
  const a=block(p,'dialog-actions')
  a.append(button('Guardar PNG',()=>download('luces.png',url),'export'))
  for(const {style} of readings)a.append(button(style[0].toUpperCase()+style.slice(1),()=>{
    dialog.close();commit([{op:'light',style}])
  }))
}
$('#connect').onclick=async()=>{
  const p=modal('Conectar IA · MCP local')
  const clients=await api('connect')
  const pick=list(Object.fromEntries(Object.keys(clients).map(k=>[k,k])),'Codex',show)
  const help=el('p'),txt=el('textarea')
  txt.readOnly=true
  const copy=button('Copiar configuración',async()=>{try{await navigator.clipboard.writeText(txt.value);copy.textContent='Copiado'}catch{txt.select()}},'copy','wide')
  function show(){const c=clients[pick.value];help.textContent=c.where;txt.value=c.text;copy.textContent='Copiar configuración'}
  p.append(pick,help,txt,copy,el('p','','Añade solo la entrada octoluz y conserva los demás servidores. Después pide «Lee mi escena y enséñame el fotograma 24 al atardecer sin guardar los cambios».'))
  show()
}
$('#export').onclick=()=>{
  play(false)
  const p=modal('Renderizar y exportar')
  const kind=list({png:'Imagen PNG',ray:'PNG · OctoLuz Ray','ray-video':'MP4 · OctoLuz Ray',mp4:'Vídeo MP4',glb:'Escena GLB animada'},'png',()=>{dims.hidden=kind.value==='glb';cine.hidden=!kind.value.startsWith('ray');audio.hidden=kind.value!=='ray-video'})
  const size=list({'1280x720':'1280 × 720','1920x1080':'1920 × 1080','1080x1080':'1080 × 1080','1080x1920':'1080 × 1920','3840x2160':'3840 × 2160'},'1280x720',()=>{})
  row(p,'Salida',kind)
  const dims=row(p,'Resolución',size)
  const cine=block(p,'block')
  cine.hidden=true
  const samples=field('number',32,()=>{},1),aperture=field('number',2.8,()=>{},.1),focus=field('number',0,()=>{},.05)
  const bounces=field('number',2,()=>{},1),voice=list({'':'Sin voz'},'',()=>{})
  row(cine,'Muestras',samples)
  row(cine,'Rebotes',bounces)
  const audio=row(cine,'Voz WAV',voice)
  audio.hidden=true
  api('voices').then(({voices})=>{for(const {wav} of voices)voice.append(new Option(wav,wav));voice.value=s.voice||''}).catch(e=>notify(e.message))
  row(cine,'Apertura ƒ',aperture)
  row(cine,'Foco ± m',focus)
  const help=el('p','','El render usa la cámara guardada. El PNG toma el fotograma '+frame+'. El vídeo usa el intervalo 0–'+(s.frames-1)+'. OctoLuz Ray calcula las sombras y reflejos en la GPU. El vídeo Ray admite voz local.')
  const submit=button('Generar archivo',async()=>{
    submit.disabled=true
    help.textContent='Generando en tu equipo…'
    const [width,height]=size.value.split('x').map(Number)
    try{
      const result=await api('render',{revision:state.revision,kind:kind.value,width,height,frame:['png','ray'].includes(kind.value)?frame:0,end:kind.value==='ray-video'?s.frames-1:undefined,voice:kind.value==='ray-video'?(voice.value||null):undefined,bounces:+bounces.value,samples:+samples.value,aperture:+aperture.value,focusOffset:+focus.value})
      const url='/api/output/'+result.name
      help.textContent='Guardado en '+result.file
      help.style.overflowWrap='anywhere'
      p.append(button('Descargar '+result.kind.toUpperCase(),()=>download(result.name,url),'export','wide'))
      download(result.name,url)
    }finally{submit.disabled=false}
  },'export','wide primary')
  p.append(help,submit)
}
document.addEventListener('keydown',e=>{
  if(dialog.open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||!stage)return
  const k=e.key.toLowerCase()
  if(e.ctrlKey||e.metaKey){
    if(k==='z'||k==='y'){e.preventDefault();$('#'+(k==='z'&&!e.shiftKey?'undo':'redo')).click()}
    return
  }
  if(k===' '){e.preventDefault();play(!playing)}
  else if(k==='tab'&&innerWidth>730){e.preventDefault();$('#expand').click()}
  else if(k==='k')insert()
  else if(k==='arrowleft'||k==='arrowright'){play(false);seek(frame+(k==='arrowleft'?-1:1))}
  else if(k==='delete')remove(selected())
  else if(['q','g','r','s'].includes(k))modeSet({q:'select',g:'translate',r:'rotate',s:'scale'}[k])
})
function compass(){
  const q=stage.camera.quaternion.clone().invert()
  document.querySelectorAll('#compass b').forEach((b,i)=>{
    const v=new T.Vector3().setComponent(i,1).applyQuaternion(q)
    b.textContent='';b.dataset.axis='XYZ'[i];b.style.color=axes[i]
    b.style.left=(21+v.x*24)+'px';b.style.top=(21-v.y*24)+'px'
    b.style.setProperty('--ang',Math.atan2(v.y,-v.x)+'rad')
    b.style.setProperty('--len',Math.hypot(v.x,v.y)*24+'px')
  })
}
function loop(t){
  if(playing){seek((startFrame+(t-lastTime)*s.fps/1000)%s.frames,false);syncVoice()}
  if(dirty&&stage){stage.draw();compass();dirty=false}
  requestAnimationFrame(loop)
}
try{
  dev=device(canvas)
  const initial=await api('state')
  try {await load(initial)}
  catch(e) {
    const p=modal('No se pudo abrir la escena')
    p.append(el('p','',e.message))
    if(initial.parent)p.append(button('Recuperar la revisión anterior',async()=>{
      await api('edit',{revision:initial.revision,ops:[{op:'undo'}]})
      location.reload()
    },'undo','wide'))
    throw e
  }
  new ResizeObserver(resize).observe(vp)
  requestAnimationFrame(loop)
  let polling=false
  setInterval(async()=>{
    if(busy||drag||polling||dialog.open||document.hidden||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return
    polling=true
    try{
      const next=await api('state?after='+state.revision)
      if(next.scene && next.revision>state.revision&&!busy&&!drag){
        busy=true
        try{play(false);await load(next,false);notify('Escena actualizada · v'+state.revision)}finally{busy=false}
      }
    }catch(e){$('#status').textContent='Sin conexión al estudio · '+e.message}
    finally{polling=false}
  },1000)
}catch(e){
  $('#loading').textContent='No se pudo iniciar el visor. '+e.message
  warn(e)
}

