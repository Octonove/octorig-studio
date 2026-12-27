import * as T from 'three'
import {build,device,meter} from '/src/stage.js'
import {lightSheet} from '/src/study.js'
const canvas=document.querySelector('canvas')
let stage,source,ray
window.setup=async ({scene,width,height,kind,optics})=>{
  if(kind==='study'){source=scene;return}
  const dev=device(canvas)
  stage=await build(scene,dev)
  stage.resize(width,height)
  if(optics)ray=(await import('/src/ray.js')).createRay(stage,dev,scene,optics)
}
window.frameAt=async ({frame,kind})=>{
  if(kind==='study')return lightSheet(source,frame)
  const target=stage.pose(frame)
  if(kind==='glb'){
    const blob=new Blob([await stage.glb()],{type:'model/gltf-binary'})
    return await new Promise((ok,fail)=>{
      const r=new FileReader()
      r.onload=()=>ok({url:r.result}); r.onerror=fail
      r.readAsDataURL(blob)
    })
  }
  const report=ray?.draw(target)
  if(!ray)stage.draw()
  return {url:canvas.toDataURL('image/png'),meter:meter(canvas),report}
}

