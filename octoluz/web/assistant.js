// Los trabajos se ejecutan en el servidor local. El diálogo puede cerrarse y
// volver a abrirse durante una tarea sin perder la revisión ni duplicar el envío.
export function installAssistant({api,modal,dialog,play,button,el,notify,addObject,lights,context,reload}){
  const director=document.querySelector('#director')
  const labels={art:'Dirección artística',rig:'OctoRig'}
  const actions={idle:'Reposo',wave:'Saludo',run:'Carrera',jump:'Salto',punch:'Golpe',approach:'Acercarse'}
  const styles={auto:'Automático',forge:'Forja',moon:'Luna',dawn:'Amanecer'}
  const sessions=new Map()
  const call=(name,args={})=>api('assistant',{name,args})
  const note=text=>el('p','',text)
  const wrap=(cls,...children)=>{const box=el('div',cls);box.append(...children);return box}
  const bar=(...children)=>wrap('dialog-actions',...children)
  const field=(title,input)=>{
    const label=el('label','as-field',title)
    label.append(input)
    return label
  }
  function menu(id,values){
    const control=el('select')
    control.id=id
    for(const [key,value] of Object.entries(values))control.append(new Option(value,key))
    return control
  }
  function clipsOf(asset,chosen){
    const control=menu('as-clip',{'':'Sin clip'})
    for(const clip of asset?.clips||[])control.append(new Option(clip,clip))
    control.value=chosen??asset?.clips?.[0]??''
    return control
  }
  function choices(supported){
    const box=el('fieldset','as-actions')
    box.append(el('legend','','Acciones'))
    const available=Array.isArray(supported)?supported.map(x=>typeof x==='string'?x:x?.id||x?.name).filter(Boolean):Object.keys(actions)
    const defaultAction=available.includes('idle')?'idle':available[0]
    for(const name of new Set(available)){
      const title=Object.hasOwn(actions,name)?actions[name]:name
      const input=el('input')
      input.type='checkbox';input.name='action';input.value=name
      input.checked=name===defaultAction
      const label=el('label')
      label.append(input,title)
      box.append(label)
    }
    return {box,values:()=>Array.from(box.querySelectorAll('input:checked'),x=>x.value)}
  }
  async function sheet(data,description){
    if(!data?.startsWith('data:image/png;base64,'))throw Error('Falta la imagen de revisión.')
    const image=el('img')
    image.alt=description;image.src=data
    try {await image.decode()} catch {throw Error('No se pudo abrir la imagen de revisión.')}
    const zoom=button('',()=>zoom.setAttribute('aria-pressed',String(zoom.getAttribute('aria-pressed')!=='true')),'','as-zoom')
    zoom.title='Ampliar o reducir la lámina'
    zoom.setAttribute('aria-pressed','false')
    zoom.append(image)
    return zoom
  }
  function open(kind,preferred){
    const {state,selection,busy}=context()
    if(!state||busy){notify('Espera a que termine de cargar la escena.');return}
    const previous=sessions.get(kind)
    if(preferred&&previous?.running){
      const notice=dialog.querySelector('.as-message')
      if(notice)notice.textContent='Hay una propuesta en marcha. Espera a que termine antes de dirigir otro modelo.'
      return
    }
    play(false)
    const body=modal(labels[kind])
    dialog.classList.add('assistant')
    dialog.addEventListener('close',()=>dialog.classList.remove('assistant'),{once:true})
    if(previous&&(previous.running||previous.review)&&!preferred){
      body.append(previous.root)
      body.scrollTop=0
      return
    }
    const form=el('fieldset','as-form'),message=el('div','as-message')
    message.setAttribute('role','status')
    const root=wrap('as-root',form,message)
    const session={root,running:false,review:false}
    sessions.set(kind,session)
    body.append(root)
    function render(...children){
      form.replaceChildren(...children)
      message.replaceChildren()
      if(root.isConnected)body.scrollTop=0
    }
    function progress(text){
      message.classList.remove('bad')
      message.textContent=text
      if(root.isConnected)body.scrollTop=body.scrollHeight
    }
    async function run(label,task){
      if(session.running)return
      session.running=form.disabled=true
      progress(label)
      try{
        await task()
        message.replaceChildren()
      }catch(e){
        progress(e.message||String(e))
        message.classList.add('bad')
      }finally{
        session.running=form.disabled=false
      }
    }
    async function job(name,args,label){
      const start=Date.now()
      let info=await call(name,args)
      if(info.status!=='rendering')return info
      const job=info.job
      while(info.status==='rendering'){
        const seconds=Math.round((Date.now()-start)/1000)
        if(seconds>=2400)throw Error('Han pasado 40 minutos. Comprueba el trabajo antes de repetirlo. '+job)
        const count=info.total?' · '+info.frame+' / '+info.total:''
        progress((info.phase||label)+count+' · '+seconds+' s. Puedes cerrar esta ventana y volver desde '+labels[kind]+'.')
        await new Promise(resolve=>setTimeout(resolve,seconds<10?1000:2500))
        info=await call('job_status',{job})
      }
      if(info.status!=='done'||!info.result)throw Error(info.error||'No se recibió el resultado del trabajo.')
      return info.result
    }
    function importButton(){
      const picker=el('input')
      picker.type='file';picker.accept='.glb'
      picker.onchange=()=>{
        const file=picker.files[0]
        if(file)run('Añadiendo a la biblioteca…',async()=>{
          const asset=await api('import?name='+encodeURIComponent(file.name),file)
          await start(asset)
        })
      }
      return button('Importar GLB',()=>picker.click(),'import')
    }
    function art(files,preferred){
      const source=menu('as-source',{})
      const objects=state.scene.objects.filter(n=>!lights.includes(n.type)&&n.visible!==false)
      for(const [title,items] of [['Escena actual',objects],['Biblioteca GLB',files]]){
        if(!items.length)continue
        const group=el('optgroup')
        group.label=title
        for(const n of items)group.append(new Option(n.id?n.name+' · '+n.id:n.file,n.id?'subject:'+n.id:'file:'+n.file))
        source.append(group)
      }
      if(preferred)source.value='file:'+preferred.file
      else if(objects.some(n=>n.id===selection))source.value='subject:'+selection
      const style=el('fieldset','as-styles')
      style.append(el('legend','','Luz y ambiente'))
      for(const [value,title] of Object.entries(styles)){
        const choice=el('label'),input=el('input')
        input.type='radio';input.name='art-style';input.value=value;input.checked=value==='auto'
        choice.append(input,el('span','as-tone '+value),title)
        style.append(choice)
      }
      const shot=menu('as-shot',{full:'Cuerpo entero',medium:'Plano medio',portrait:'Retrato'})
      const movement=menu('as-movement',{still:'Fija',dolly:'Acercamiento',arc:'Arco'})
      const intent=el('textarea')
      intent.id='as-intent';intent.maxLength=400
      intent.placeholder='Ej. Luz cálida de perfil, con la mirada en sombra.'
      const details=wrap('as-details')
      let asset,clip
      function update(){
        asset=files.find(n=>'file:'+n.file===source.value)
        clip=clipsOf(asset,asset?.file===preferred?.file?preferred?.clip:undefined)
        details.replaceChildren()
        if(asset?.clips?.length)details.append(field('Clip',clip))
        details.append(note(!source.value?'Importa un GLB para preparar el plano.':asset?
          'Al aplicar se crea una escena de estudio nueva. Deshacer recupera la anterior.':
          'Al aplicar se conservan los objetos y se sustituyen la iluminación y las pistas de cámara y exposición.'))
      }
      source.onchange=update
      update()
      const generate=button('Crear propuesta',()=>run('Preparando el plano…',async()=>{
        const args={revision:state.revision,style:style.querySelector('input:checked').value,shot:shot.value,movement:movement.value}
        if(asset){
          args.file=asset.file
          if(clip.value)args.clip=clip.value
        }else args.subject=source.value.slice('subject:'.length)
        if(intent.value.trim())args.intent=intent.value.trim()
        const draft=await job('art_direct',args,'Preparando el plano')
        progress('Abriendo la propuesta…')
        const review=await call('art_review',{id:draft.id})
        const image=await sheet(review.imageData,'Prueba de cámara e iluminación')
        const passed=draft.passed===true&&review.passed===true
        const score=review.score??draft.score
        const report=el('strong',passed?'as-ok':'as-warn',(passed?'Lista para aplicar':'Necesita ajustes')+(score!=null?' · '+score:''))
        const summary=review.summary??draft.summary??''
        const notes=Array.isArray(summary)?summary.join('\n'):typeof summary==='string'?summary:JSON.stringify(summary)
        const controls=bar(button('Nueva propuesta',()=>{
          session.review=false
          if(context().state.revision!==state.revision)open('art',preferred)
          else render(...fields)
        },'undo'))
        if(passed){
          const apply=button('Aplicar propuesta',()=>run('Guardando el plano…',async()=>{
            const result=await call('art_apply',{id:draft.id,revision:args.revision})
            session.review=false
            apply.disabled=true
            await reload(result.subject||args.subject,args.file)
            if(dialog.open&&root.isConnected)dialog.close()
            notify('Dirección aplicada. Puedes deshacer el cambio.')
          }),'focus','primary')
          apply.id='art-apply'
          controls.append(apply)
        }
        session.review=true
        const subject=asset?asset.file:source.selectedOptions[0].textContent
        render(image,wrap('as-report',report,el('small','',subject+' · '+(styles[draft.style]||styles[args.style])+' · v'+args.revision),note(notes)),controls)
      }),'focus','primary')
      generate.id='art-direct';generate.disabled=!source.value
      const fields=[wrap('as-pick',field('Protagonista',source),importButton()),details,style,
        wrap('as-split',field('Encuadre',shot),field('Cámara',movement)),field('Intención · opcional',intent),bar(generate)]
      render(...fields)
    }
    // La biblioteca es la fuente de verdad para clips, huesos y expresiones.
    // Algunos trabajos devuelven el nombre, otros también los metadatos.
    let library={files:[],octoRig:{}}
    const filename=value=>typeof value==='string'?value:value?.file
    const count=value=>Array.isArray(value)?value.length:Number.isInteger(value)?value:0
    const hasFace=asset=>count(asset?.expressions)>0
    const skinned=asset=>count(asset?.bones)>0&&asset.skins!==0
    const brief=asset=>{
      const bones=count(asset.bones),clips=count(asset.clips),expressions=count(asset.expressions)
      return [bones+' huesos',clips+(clips===1?' clip':' clips'),expressions+(expressions===1?' expresión':' expresiones')].join(' · ')
    }
    const available=()=>library.octoRig?.native!==false
    async function resolveAsset(value){
      const file=filename(value)
      if(!file)throw Error('Falta el nombre del GLB de salida.')
      let asset=library.files.find(n=>n.file===file&&!n.error)
      if(!asset){
        library=await call('asset_list')
        asset=library.files.find(n=>n.file===file&&!n.error)
      }
      if(!asset&&value?.file&&value?.clips)asset=value
      if(!asset)throw Error('El modelo '+file+' ya no aparece en la biblioteca.')
      return asset
    }
    function facePanel(asset){
      const voices=(library.octoRig?.voices||[]).filter(v=>v?.wav)
      const voice=menu('rig-voice',{'':'Sin voz'})
      for(const [i,v] of voices.entries())voice.append(new Option(v.wav+(v.cues?' · con marcas':''),String(i)))
      const adaptive={adaptive:'Anatomía variable · 0.20.1'}
      const profile=menu('rig-profile',skinned(asset)?{auto:'Detección automática',...adaptive,orco:'Orco de 2,10 m · versión 0.3'}:adaptive)
      const eyes=menu('rig-eyes',{'':'Según detección',preserve:'Conservar los ojos',procedural:'Generar iris y pupilas'})
      const review=wrap('as-face-review'),mode=wrap('as-face-mode')
      review.id='rig-findings'
      review.setAttribute('aria-live','polite')
      let accepted=false
      const ready=()=>available()&&(profile.value==='orco'||accepted)
      const detect=button('Detectar rostro',()=>run('Localizando boca y ojos…',async()=>{
        accepted=false
        refresh()
        review.replaceChildren()
        if(profile.value==='adaptive'){
          const {ok,anatomy:a}=await call('octorig_anatomy',{file:asset.file})
          if(profile.value!=='adaptive')return
          accepted=ok
          review.append(el('strong',ok?'as-ok':'as-warn',a.eyes.length+' ojos · '+a.mouths.length+' bocas'))
          for(const issue of a.issues)review.append(note(issue))
          if(!ok)review.append(note('La evidencia no permite generar la actuación.'))
          refresh()
          return
        }
        const detection=await call('octorig_detect',{file:asset.file,semantic:true})
        if(detection.file!==asset.file)throw Error('La detección corresponde a otro archivo. Vuelve a analizar el modelo.')
        const {confidence,issues,profile:found}=detection
        const measured=Number.isFinite(confidence)&&confidence>=0&&confidence<=1
        // El servidor decide si la geometría permite el ajuste.
        // La puntuación se redondea únicamente para mostrarla.
        const valid=detection.ok===true
        const title=el('strong',valid?'as-ok':'as-warn',valid?'Rasgos localizados':'Revisa el modelo')
        const summary=wrap('as-face-score',title)
        if(measured){
          const value=confidence.toLocaleString('es-ES',{style:'percent',maximumFractionDigits:1})
          const label=el('span','','Confianza '+value)
          label.id='rig-confidence'
          summary.append(label)
        }
        review.append(summary)
        if(detection.strategy==='bilateral')review.append(note('Segunda búsqueda por pares de ojos y contraste de la boca. Comprueba el centro de los dos ojos y las comisuras.'))
        if(detection.review)review.append(note('Revisa la cobertura sobre la boca y los ojos antes de continuar.'))
        const boca={closed:'Labios en reposo',open:'Apertura original',beard:'Barba o bigote',mask:'Boca cubierta'}
        if(found?.mode&&boca[found.mode])review.append(note(boca[found.mode]))
        if(found?.mode==='mask')review.append(note('Se moverá la superficie que cubre la mandíbula. Los labios quedan ocultos.'))
        if(found?.eyeClosed)review.append(note('El modelo conserva los ojos cerrados.'))
        if(Array.isArray(issues))for(const issue of issues)review.append(note(String(issue)))
        if(!valid)review.append(note('Se ha bloqueado la creación automática. Comprueba la malla, la orientación y la visibilidad de los rasgos antes de volver a intentarlo.'))
        if(detection.imageData)review.append(await sheet(detection.imageData,'Posición estimada de la boca y los ojos sobre el personaje'))
        if(detection.maskData&&detection.segmentation){
          const details=document.createElement('details')
          details.append(el('summary','','Ver segmentación por píxel'),await sheet(detection.maskData,'Segmentación de ojos, cejas, labios, vello y accesorios'))
          const nombres=['Otros','Piel','Esclerótica','Iris y pupila','Cejas','Pestañas','Labios','Dientes','Interior','Vello','Cubierta']
          const lista=wrap('as-face-metrics')
          detection.segmentation.classes.forEach(({color,pixels},i)=>{
            if(!pixels)return
            const tag=el('span','',nombres[i])
            tag.style.borderLeft='6px solid '+color
            lista.append(tag)
          })
          details.append(lista)
          review.append(details)
          if(detection.segmentation.eyes.some(o=>o.covered))review.append(note('Se ha detectado un ojo cubierto. El accesorio se mantiene sin párpado.'))
        }
        eyes.options[0].textContent='Según detección'
        if(found){
          const metrics=wrap('as-face-metrics')
          for(const [label,value] of [['Boca',found.mouthWidth],['Ancho de ojo',found.eyeWidth],['Alto de ojo',found.eyeHeight]]){
            if(Number.isFinite(value)&&value>0)metrics.append(el('span','',label+' '+(value*1000).toLocaleString('es-ES',{maximumFractionDigits:1})+' mm'))
          }
          if(metrics.childElementCount)review.append(metrics)
          const recommendation=found.eyes==='procedural'?'Generar iris y pupilas':found.eyes==='preserve'?'Conservar los ojos':''
          if(recommendation)eyes.options[0].textContent=recommendation+' · automático'
        }
        if(valid)review.append(note('Comprueba que las marcas coincidan con los labios y los ojos. Puedes cambiar el tratamiento de la mirada antes de crear la copia.'))
        accepted=valid
        detect.textContent='Volver a detectar'
        session.review=true
        refresh()
        if(review.isConnected)review.scrollIntoView({block:'nearest'})
      }),'','primary')
      detect.id='rig-detect'
      detect.setAttribute('aria-controls',review.id)
      const create=button('Crear expresiones',()=>run('Preparando expresiones…',async()=>{
        if(!ready())throw Error('Detecta primero un rostro válido.')
        const args={file:asset.file,profile:profile.value}
        if(args.profile==='auto'&&eyes.value)args.eyes=eyes.value
        if(voice.value!==''){
          const selected=voices[Number(voice.value)]
          args.wav=selected.wav
          if(selected.cues)args.cues=selected.cues
        }
        const previous=[...form.childNodes]
        const output=await job('octorig_face',args,'Creando expresiones')
        await result(output.asset,{wav:args.wav,retry:()=>render(...previous)})
      }),'','primary')
      create.id='rig-face'
      const voiceField=field('Voz local',voice),eyeField=field('Mirada',eyes)
      const controls=wrap('as-split')
      const profileField=field('Perfil facial',profile)
      const intro=note('Detecta los rasgos para revisar el ajuste. Las expresiones se guardarán en una copia que conserva las acciones.')
      const legacy=note('Usa este perfil únicamente para el orco original de 2,10 m. Emplea medidas fijas y omite la detección.')
      const info=note(voices.length?'Con una grabación, la boca sigue la voz. Puedes ajustar las expresiones en el inspector.':'Puedes crear las expresiones sin voz. Para añadir una grabación, guarda el WAV en la biblioteca y vuelve a abrir OctoRig.')
      function refresh(){
        const auto=profile.value==='auto'
        detect.disabled=!available()
        create.disabled=!ready()
        detect.classList.toggle('primary',!accepted)
        voice.disabled=!voices.length
        eyes.disabled=!accepted
        mode.replaceChildren(...(profile.value!=='orco'?[wrap('as-pick',profileField,detect),intro,review]:[profileField,legacy]))
        controls.replaceChildren(...(auto?[eyeField,voiceField]:[voiceField]))
      }
      profile.onchange=()=>{accepted=false;review.replaceChildren();refresh()}
      refresh()
      return wrap('as-face',el('strong','','Rig facial'),mode,controls,info,bar(create))
    }
    async function result(value,{wav,retry}={}){
      const asset=await resolveAsset(value)
      const clip=clipsOf(asset,asset.clips?.includes('dialogo')?'dialogo':undefined)
      const chosen=()=>({file:asset.file,...(clip.value?{clip:clip.value}:{})})
      const add=button('Añadir a la escena',()=>{
        session.review=false
        const track=clip.value==='dialogo'&&!context().state.scene.voice?wav:undefined
        addObject('glb',{...chosen(),name:asset.file.replace(/\.glb$/i,'').slice(0,65)},track)
      },'plus')
      const direct=button('Dirigir el plano',()=>{
        open('art',{file:asset.file,clip:clip.value})
        if(!root.isConnected)session.review=false
      },'focus','primary')
      const fields=[el('strong','as-ok','Modelo en la biblioteca'),note(asset.file),el('small','',brief(asset))]
      if(asset.clips?.length)fields.push(field('Clip',clip))
      if(hasFace(asset))fields.push(note('Añade el modelo a la escena y selecciona sus expresiones en el inspector.'))
      else if(skinned(asset))fields.push(facePanel(asset))
      if(wav){
        const current=context().state.scene.voice
        fields.push(note(current&&current!==wav?'La escena ya tiene una pista de voz. Usa Voz para elegir '+wav+'.':'Al añadir el clip dialogo a la escena se usará la pista '+wav+'.'))
      }
      if(retry)fields.push(bar(button('Probar otro ajuste facial',retry,'undo','plain')))
      session.review=true
      render(...fields,bar(back(),add,direct))
    }
    function back(){
      return button('Volver a OctoRig',()=>{
        session.review=false
        run('Actualizando biblioteca…',()=>start())
      },'undo','plain')
    }
    async function reviewRig(entry){
      const jobId=entry.job
      if(!jobId)throw Error('La preparación no devolvió un identificador de trabajo.')
      progress('Generando la lámina frontal y lateral…')
      const proof=await call('octorig_review',{job:jobId})
      const {job:rigJob,review,sha256,metrics}=proof
      if(rigJob!==jobId||!review||!sha256||!metrics||entry.sha256&&entry.sha256!==sha256)
        throw Error('La revisión no corresponde al esqueleto solicitado. Abre de nuevo el trabajo desde el historial.')
      const image=await sheet(proof.imageData,'Esqueleto superpuesto sobre el modelo de frente y de perfil')
      const report=wrap('as-report',el('strong',metrics.ok?'as-ok':'as-warn',metrics.bones+' huesos · '+(metrics.ok?'Geometría válida':'Corrige el esqueleto')))
      if(filename(entry.source))report.append(el('small','',filename(entry.source)))
      for(const item of [...(metrics.issues||[]),...(metrics.warnings||[])])report.append(note(item))
      session.review=true
      if(metrics.ok!==true){render(image,report,bar(back()));return}
      const observations=el('textarea')
      observations.id='rig-notes';observations.maxLength=2000;observations.minLength=15
      observations.placeholder='Describe dónde caen hombros, codos, manos y rodillas en ambas vistas.'
      const checked=el('input'),approval=el('label','as-check')
      checked.id='rig-confirm';checked.type='checkbox'
      approval.append(checked,'He revisado el frente y el perfil y apruebo este esqueleto.')
      const {box,values}=choices(library.octoRig?.actions)
      const submit=button('Guardar y animar',()=>run('Preparando el cuerpo y sus acciones…',async()=>{
        if(!valid())throw Error('Revisa el esqueleto, completa tus observaciones y elige una acción.')
        const output=await job('octorig_skin',{job:rigJob,review,sha256,observations:observations.value.trim(),actions:values()},'Preparando el cuerpo')
        if(output.validation?.ok===false)throw Error('La validación del cuerpo ha fallado. Revisa el trabajo en el historial.')
        await result(output.animation||output.asset)
      }),'bone','primary')
      submit.id='rig-skin'
      const valid=()=>checked.checked&&observations.value.trim().length>=15&&values().length>0
      const check=()=>{submit.disabled=!valid()}
      observations.oninput=checked.onchange=box.onchange=check
      check()
      render(image,report,field('Observaciones · mínimo 15 caracteres',observations),approval,box,bar(back(),submit))
    }
    function history(jobs){
      const list=el('details','as-history')
      list.append(el('summary','','Historial de OctoRig · '+jobs.length))
      if(!jobs.length)list.append(note('Aquí podrás recuperar los esqueletos y modelos de tus trabajos.'))
      const states={skeleton_ready:'Pendiente de revisión',skeleton_reviewed:'Revisado',complete:'Terminado',error:'Error'}
      for(const entry of [...jobs].sort((a,b)=>String(b.created||'').localeCompare(String(a.created||'')))){
        const line=wrap('as-record',wrap('',el('strong','',filename(entry.source)||entry.job),el('small','',(states[entry.status]||entry.status)+' · '+(entry.created||entry.job))))
        const output=entry.animation||entry.asset
        if(output)line.append(button('Abrir',()=>run('Recuperando GLB…',()=>result(output)),'cube'))
        else if(['skeleton_ready','skeleton_reviewed'].includes(entry.status)){
          line.append(button('Revisar',()=>run('Abriendo esqueleto…',()=>reviewRig(entry)),'eye'))
        }
        list.append(line)
        if(entry.error)list.append(note(entry.error))
      }
      return list
    }
    function rig(files,jobs,preferred){
      const source=menu('rig-file',{})
      for(const n of files)source.append(new Option(n.file,n.file))
      const selected=preferred?.file||state.scene.objects.find(n=>n.id===selection)?.file
      if(files.some(n=>n.file===selected))source.value=selected
      const details=wrap('as-details')
      const controls=wrap('as-native')
      const submit=button('Generar esqueleto',()=>run('Ajustando el esqueleto al cuerpo…',async()=>{
        const output=await job('octorig_prepare',{task:'build',file:source.value,height:2.1},'Ajustando el esqueleto')
        await reviewRig(output)
      }),'bone','primary')
      submit.id='rig-prepare'
      function update(){
        const asset=files.find(n=>n.file===source.value)
        session.review=false
        details.replaceChildren()
        controls.replaceChildren()
        if(!asset){
          details.append(note('Importa un GLB autocontenido para empezar.'))
          return
        }
        details.append(el('small','',brief(asset)))
        if(count(asset.bones)||count(asset.clips)||hasFace(asset)){
          if(hasFace(asset))details.append(note('Este modelo ya tiene expresiones. Puedes usarlas en el inspector al añadirlo a la escena.'))
          else if(skinned(asset))controls.append(facePanel(asset))
          else details.append(note('Para generar el cuerpo y sus acciones elige una malla estática sin huesos ni clips.'))
          controls.append(bar(button('Abrir modelo',()=>run('Abriendo modelo…',()=>result(asset)),'cube')))
        }else{
          controls.append(facePanel(asset))
          details.append(note('Para el rostro usa una superficie frontal. Para el cuerpo se necesita un humanoide de pie con las manos separadas de la cintura.'))
          controls.append(note('Comprueba las articulaciones en dos vistas y elige las acciones antes de guardar.'),bar(submit))
          submit.disabled=!available()
        }
        if(!available())details.append(el('small','as-warn','El motor nativo no está disponible en esta sesión.'))
      }
      source.onchange=update
      update()
      render(wrap('as-pick',field('Modelo GLB',source),importButton()),details,controls,history(jobs))
    }
    async function start(preferred){
      library=await call('asset_list')
      const files=library.files.filter(n=>!n.error)
      if(kind==='art')art(files,preferred)
      else rig(files,(await call('octorig_history')).jobs,preferred)
    }
    const init=()=>run('Leyendo la biblioteca…',()=>start(preferred))
    render(button('Volver a cargar',init,'undo'))
    init()
  }
  director.onclick=()=>open('art')
  return {rigButton(){
    const control=button('OctoRig',()=>open('rig'),'bone')
    control.id='octorig'
    control.setAttribute('aria-haspopup','dialog')
    return control
  }}
}
