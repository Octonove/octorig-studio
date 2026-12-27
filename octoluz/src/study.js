import {build,device,meter} from './stage.js'
import {change,moods} from './scene.js'

// Los cuatro encuadres se evalúan completos y con el mismo objetivo.
// Se usa un solo contexto WebGL temporal, sin tocar el visor ni el proyecto.
export async function lightSheet(scene,frame){
  const canvas=document.createElement('canvas'),out=document.createElement('canvas')
  const width=640,height=400
  const dev=device(canvas)
  out.width=width*2;out.height=(height+56)*2
  const ctx=out.getContext('2d')
  const readings=[]
  try{
    for(const style of Object.keys(moods)){
      const sample=change(scene,[{op:'light',style}])
      const stage=await build(sample,dev)
      try{
        stage.resize(width,height);stage.pose(frame);stage.draw()
        const m=meter(canvas)
        const x=(readings.length%2)*width,y=Math.floor(readings.length/2)*(height+56)
        ctx.drawImage(canvas,x,y)
        ctx.fillStyle='#182127';ctx.fillRect(x,y+height,width,56)
        ctx.fillStyle='#f0f8f6';ctx.font='600 18px Segoe UI, sans-serif'
        ctx.fillText(style[0].toUpperCase()+style.slice(1),x+20,y+height+34)
        ctx.font='15px Consolas, monospace';ctx.fillStyle='#9dc8c2'
        ctx.fillText('P90 '+m.p90+'    Blancos '+m.whitePct+' %    '+m.deltaEV+' EV',x+202,y+height+34)
        readings.push({style,...m})
      } finally {stage.dispose()}
    }
    return {readings,url:out.toDataURL('image/png')}
  } finally {dev.env.dispose();dev.renderer.dispose();dev.renderer.forceContextLoss()}
}

