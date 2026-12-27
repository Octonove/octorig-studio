import {validateSequence} from '/src/sequence.js'

export function sequenceUI({panel,node,clips,scene,modal,dialog,play,button,el,commit,notify}){
  if(!clips.length)return
  const {fps,frames}=scene
  const trigger=button(node.sequence?'Editar secuencia · '+node.sequence.length:'Secuenciar clips',open,'film','wide')
  trigger.id='sequence'
  trigger.setAttribute('aria-haspopup','dialog')
  panel.append(trigger)
  function open(){
    play(false)
    const body=modal('Secuencia de clips')
    dialog.style.width='min(94vw, 700px)'
    dialog.addEventListener('close',()=>dialog.style.removeProperty('width'),{once:true})
    const data=structuredClone(node.sequence||[{clip:node.clip||clips[0].name,start:0}])
    const rows=el('div'),status=el('p'),timeline=el('div'),buttons=el('div','dialog-actions')
    buttons.style.flexWrap='wrap'
    status.setAttribute('role','status')
    Object.assign(timeline.style,{display:'flex',gap:'2px',margin:'12px 0',overflow:'hidden',borderRadius:'4px'})
    const save=button('Guardar secuencia',()=>apply(data),'key','primary')
    save.id='sequence-save'
    const add=button('Añadir tramo',()=>{
      const last=data.at(-1),earliest=last.start+Math.max(1,last.fade||0)
      const start=Math.max(earliest,Math.floor((last.start+frames)/2))
      const clip=clips[(clips.findIndex(c=>c.name===last.clip)+1)%clips.length].name
      data.push({clip,start,fade:Math.min(Math.round(fps/4),frames-start)})
      draw()
      rows.lastElementChild.scrollIntoView({block:'nearest'})
    },'plus')
    add.id='sequence-add'
    const clear=button('Volver a clip único',()=>apply(null),'undo','plain')
    clear.hidden=!node.sequence
    clear.id='sequence-clear'
    buttons.append(clear,add,save)
    body.append(el('p','',frames+' fotogramas a '+fps+' fps. El inicio y el fundido de entrada se miden en fotogramas. Entrada indica desde qué segundo del clip se reproduce. Sin repetir se conserva la última pose.'),
      timeline,rows,status,buttons)
    async function apply(sequence){
      save.disabled=clear.disabled=add.disabled=true
      if(await commit([{op:'set',id:node.id,patch:{sequence}}])){
        if(dialog.open&&body.contains(rows))dialog.close()
        notify(sequence?'Secuencia guardada':'Clip único recuperado')
      }else{
        clear.disabled=false
        refresh()
      }
    }
    function refresh(){
      timeline.replaceChildren()
      try{
        validateSequence(data,frames,clips.map(c=>c.name))
        for(const [i,item] of data.entries()){
          const duration=(data[i+1]?.start??frames+1)-item.start
          const bar=el('div','','F'+item.start+' · '+item.clip)
          bar.title=bar.textContent
          const edge=Math.round((item.fade||0)/duration*100)
          Object.assign(bar.style,{flex:duration+' 1 0',minWidth:'0',overflow:'hidden',textOverflow:'ellipsis',
            whiteSpace:'nowrap',textIndent:'6px',fontSize:'11px',lineHeight:'26px',
            background:'linear-gradient(90deg, #212931, '+(i%2?'#504133':'#215048')+' '+edge+'%)'})
          timeline.append(bar)
        }
        status.style.color='var(--dim)'
        status.textContent='La secuencia sustituye temporalmente al clip único. Puedes recuperarlo sin modificar el GLB.'
        save.disabled=false
        const last=data.at(-1)
        add.disabled=data.length>=64||last.start+Math.max(1,last.fade||0)>frames
      }catch(e){
        status.textContent=e.message;status.style.color='var(--orange)'
        save.disabled=add.disabled=true
      }
    }
    function draw(){
      rows.replaceChildren()
      data.forEach((item,i)=>{
        const strip=el('div','block')
        strip.dataset.segment=i
        Object.assign(strip.style,{padding:'9px 0',display:'flex',gap:'8px',alignItems:'end',flexWrap:'wrap'})
        function field(title,input,key,size='64px'){
          const label=el('label','',title)
          Object.assign(label.style,{fontSize:'11px',color:'var(--dim)',flex:'1 0 '+size,minWidth:0})
          input.name=key
          input.setAttribute('aria-label',title+' · tramo '+(i+1))
          Object.assign(input.style,{marginTop:'4px',color:'var(--text)',display:'block'})
          input.oninput=()=>{
            item[key]=input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.value
            refresh()
          }
          label.append(input);strip.append(label)
        }
        const pick=el('select')
        for(const clip of clips)pick.append(new Option(clip.name+' · '+clip.duration.toFixed(2)+' s',clip.name))
        pick.value=item.clip
        field('Clip '+(i+1),pick,'clip','138px')
        for(const [key,title,def,step,min,max] of [
          ['start','Inicio',0,1,0,frames],['fade','Fundido',0,1,0,frames],['offset','Entrada (s)',0,.01,0,3600],['speed','Velocidad',node.speed??1,.05,.01,8]
        ]){
          const input=el('input')
          input.type='number';input.step=step;input.max=max;input.min=min;input.value=item[key]??def
          input.disabled=i===0&&['start','fade'].includes(key)
          field(title,input,key)
        }
        const repeat=el('input')
        repeat.type='checkbox';repeat.checked=item.loop??true
        field('Repetir',repeat,'loop','42px')
        const remove=button('',()=>{
          data.splice(i,1)
          if(!i){data[0].start=0;data[0].fade=0}
          draw()
        },'trash','plain')
        remove.title='Quitar tramo '+(i+1)
        remove.disabled=data.length===1
        strip.append(remove)
        rows.append(strip)
      })
      refresh()
    }
    draw()
  }
}
