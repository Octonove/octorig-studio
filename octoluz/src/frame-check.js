import {z} from 'zod'
import {browser,virtualPage} from './render.js'
import {read,checkFiles,edit} from './files.js'
export function envelope(rows,interval=20){
  // Cada clave cubre el peor fotograma de los dos segmentos contiguos.
  // Al interpolar nunca queda un extremo por debajo del ángulo necesario.
  const ops=[]
  for(let i=0;;i=Math.min(rows.length-1,i+interval)){
    const max=Math.max(...rows.slice(Math.max(0,i-interval),i+interval+1).map(r=>r.required))
    const value=Math.max(rows[i].fov,Math.ceil(max*10)/10)
    if(!Number.isFinite(value)||value>105)throw Error('La cámara está demasiado cerca. Aleja la cámara o cambia su posición.')
    ops.push({op:'key',id:'camera',channel:'fov',frame:rows[i].frame,value,ease:'smooth'})
    if(i===rows.length-1)break
  }
  return ops
}
export async function inspectFrame(a,p){
  const {revision,scene}=read()
  if(a.revision!==revision)throw Error('Revisión obsoleta')
  const {id,start=0,end=scene.frames-1,aspect=16/9,margin=.055}=a
  if(end<start||end>scene.frames||end-start>=720)throw Error('Intervalo de hasta 720 fotogramas completos')
  checkFiles(scene)
  const app=await browser()
  try{
    p(0,end-start+1,'Midiendo la proyección de la malla')
    const page=await virtualPage(app)
    await page.goto('http://octoluz.local/offscreen.html')
    const rows=await page.evaluate(async({scene,id,start,end,aspect,margin})=>{
      const T=await import('three')
      const {build,device}=await import('/src/stage.js')
      const stage=await build(scene,device(document.querySelector('canvas')))
      const root=stage.nodes.get(id),meshes=[]
      root?.traverseVisible(o=>{if(o.isMesh&&o.name!=='Contacto')meshes.push(o)})
      if(!meshes.length)throw Error('Falta geometría visible en el sujeto')
      if(meshes.reduce((s,o)=>s+o.geometry.attributes.position.count,0)*(end-start+1)>160e6)throw Error('Acorta el intervalo o reduce el número de vértices')
      const cam=stage.camera,point=new T.Vector3(),mat=new T.Matrix4(),rows=[]
      for(let f=start;f<=end;f++){
        stage.pose(f)
        cam.updateMatrixWorld(true)
        let ratio=0
        for(const m of meshes){
          mat.multiplyMatrices(cam.matrixWorldInverse,m.matrixWorld)
          for(let i=0;i<m.geometry.attributes.position.count;i++){
            m.getVertexPosition(i,point).applyMatrix4(mat)
            if(point.z>=-cam.near||point.z<=-cam.far)throw Error('Parte del sujeto rebasa los planos de profundidad de cámara')
            ratio=Math.max(ratio,Math.max(Math.abs(point.x)/aspect,Math.abs(point.y))/-point.z)
          }
        }
        const required=360/Math.PI*Math.atan(ratio/(1-2*margin))
        rows.push({frame:f,fov:cam.fov,required,margin:.5*(1-ratio/Math.tan(cam.fov*Math.PI/360))})
      }
      return rows
    },{scene,id,start,end,aspect,margin})
    const worst=rows.reduce((a,b)=>a.margin<b.margin?a:b)
    const changes=envelope(rows,Math.round(scene.fps*.66)||1)
    const del=scene.keys.filter(k=>k.id==='camera'&&k.channel==='fov'&&k.frame>=start&&k.frame<=end).map(k=>({op:'unkey',...k}))
    const risk=rows.filter(r=>r.margin<margin-1e-6).length
    const saved=!!a.apply&&risk>0
    const next=saved?edit(revision,[...del,...changes]):null
    p(rows.length,rows.length,'Medición terminada')
    return {revision:next?.revision??revision,measured:rows.length,margin,worst,risk,cropped:rows.filter(r=>r.margin<0).length,saved,changes}
  }finally{await app.close()}
}
export function installFraming(tool,launch){
  const frame=z.number().int().min(0).optional()
  tool('art_frame','Comprueba el cuerpo entero en cada fotograma proyectando todos los vértices deformados. apply sustituye las claves de campo visual del intervalo para garantizar margen. Revisa las transiciones adyacentes.',{
    revision:z.number().int().positive(),id:z.string(),start:frame,end:frame,margin:z.number().min(0).max(.3).optional(),aspect:z.number().min(.5).max(3).optional(),apply:z.boolean().optional()
  },a=>launch(p=>inspectFrame(a,p)))
}
