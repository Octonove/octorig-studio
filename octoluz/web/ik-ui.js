import {detectIK,describeIK,sampleIK,updateIK} from '/src/ik.js'

const chosen=new Map()
const el=(tag,cls='',text='')=>{
  const node=document.createElement(tag)
  node.className=cls;node.textContent=text
  return node
}
const code=chain=>JSON.stringify(chain)
export function ikUI({panel,scene,stage,commit,notify,selection,bone,frame}){
  const members=stage.bones.get(selection)
  if(!members?.size)return
  const items=detectIK(members)
  const humanoid=items.length>0
  const own=(scene.ik||[]).filter(c=>c.id===selection)
  const add=chain=>{
    if(!items.some(c=>code(c.chain)===code(chain)))items.push({chain,label:chain.join(' → ')})
  }
  for(const c of own)add(c.chain)
  const n=scene.objects.find(o=>o.id===selection)
  if(n.rig){
    for(let i=0;i<n.rig.count-2;i++)add(['J'+i,'J'+(i+1),'J'+(i+2)])
  }else if(!humanoid&&n.type==='glb'){
    const tip=members.get(bone)
    if(tip?.parent?.isBone&&tip.parent.parent?.isBone)add([tip.parent.parent.name,tip.parent.name,tip.name])
  }
  if(!items.length)return
  const f=Math.round(frame)
  const section=el('div','block'),pick=el('select'),editor=el('div')
  pick.id='ik-chain';pick.setAttribute('aria-label','Cadena IK')
  for(const item of items)pick.append(new Option(item.label,item.chain[2]))
  const saved=chosen.get(selection)
  if(items.some(c=>c.chain[2]===saved))pick.value=saved
  else pick.value=(items.find(c=>c.chain.includes(bone))||items[0]).chain[2]
  section.append(el('div','group','Cinemática inversa · F'+f),pick,editor)
  panel.append(section)
  function show(){
    editor.replaceChildren()
    const {chain,arm}=items[pick.selectedIndex]
    chosen.set(selection,pick.value)
    const track=own.find(c=>code(c.chain)===code(chain))
    const pose=describeIK(members,chain,arm)
    const current=track?sampleIK(track.keys,f):{...pose,weight:1}
    const row=(text,ctrl)=>{
      const r=el('div','row')
      r.append(el('span','',text),ctrl)
      editor.append(r)
    }
    const coords=(name,key)=>{
      const fields=el('div','fields')
      const inputs=current[key].map((value,i)=>{
        const label=el('label'),axis=el('em','','XYZ'[i]),ctrl=el('input')
        axis.style.color=['#ff947b','#7bdcb7','#87bfff'][i]
        ctrl.type='number';ctrl.step='.01';ctrl.value=+value.toFixed(5)
        ctrl.id='ik-'+key+'-'+'xyz'[i]
        ctrl.setAttribute('aria-label','IK '+name+' '+'XYZ'[i])
        label.append(axis,ctrl);fields.append(label)
        return ctrl
      })
      const r=el('div','row full')
      r.append(el('span','',name),fields)
      editor.append(r)
      return ()=>inputs.map(x=>x.valueAsNumber)
    }
    const target=coords('Objetivo','target'),pole=coords('Polo','pole')
    const weight=el('input')
    weight.id='ik-weight';weight.type='number';weight.min=0;weight.max=1;weight.step=.05
    weight.value=+current.weight.toFixed(4)
    weight.setAttribute('aria-label','Fuerza IK')
    row('Fuerza 0–1',weight)
    const ease=el('select')
    ease.id='ik-ease';ease.setAttribute('aria-label','Interpolación IK')
    for(const [key,value] of Object.entries({smooth:'Suave',linear:'Lineal',step:'Escalón'}))ease.append(new Option(value,key))
    ease.value=current.ease||'smooth'
    row('Curva',ease)
    const report=el('p')
    const keyHere=track?.keys.some(k=>k.frame===f)
    const save=el('button','primary wide',keyHere?'Actualizar clave IK':'Fijar clave IK')
    save.id='ik-save'
    const check=()=>{
      const direction=target().map((v,i)=>v-pose.root[i])
      const distance=Math.hypot(...direction)
      const outside=distance>pose.reach+.0001||distance<pose.minimum-.0001
      report.textContent=outside?'Fuera del alcance actual. Se limitará el movimiento sin estirar la malla.':
        'Coordenadas de mundo en metros. El polo orienta la flexión. Usa fuerza 0 para volver al clip o la pose.'
      report.style.color=outside?'var(--orange)':''
      save.disabled=![...target(),...pole(),weight.valueAsNumber].every(Number.isFinite)||weight.valueAsNumber<0||weight.valueAsNumber>1
    }
    check()
    editor.oninput=check
    async function apply(remove){
      const k={frame:f,target:target(),pole:pole(),weight:weight.valueAsNumber,ease:ease.value}
      const constraints=updateIK(scene.ik,selection,chain,k,remove)
      if(await commit([{op:'ik',constraints}]))notify((remove?'Clave IK quitada':'Clave IK guardada')+' · F'+f)
    }
    save.onclick=()=>apply(false)
    editor.append(report,save)
    if(track){
      const remove=el('button','wide','Quitar clave IK')
      remove.id='ik-remove';remove.disabled=!keyHere
      remove.onclick=()=>apply(true)
      const times=track.keys.map(k=>k.frame)
      const caption=el('p','','Claves IK · '+times.slice(0,12).join(', ')+(times.length>12?'…':''))
      editor.append(remove,caption)
    }
  }
  pick.onchange=show
  show()
}
