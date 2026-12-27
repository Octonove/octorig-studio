import {z} from 'zod'
import {voicePath,read} from './files.js'
import {render} from './render.js'
import {openDraft} from './director.js'
const frame=z.number().int().min(0).max(3600)
const dimension=z.number().int().min(64).max(4096).multipleOf(2)
const options={
  frame:frame.default(0),end:frame.optional(),width:dimension.default(1280),height:dimension.default(720),
  voice:z.string().regex(/^[\w-]{1,100}\.wav$/i).nullable().optional(),
  samples:z.number().int().min(1).max(512).default(32),bounces:z.number().int().min(1).max(12).default(8),
  exposure:z.number().min(-6).max(6).default(0),aperture:z.number().min(0).max(64).default(2.8),
  focusOffset:z.number().min(-500).max(500).default(0),denoise:z.boolean().default(true),
  estudio:z.boolean().optional(),seed:z.number().int().min(0).max(2147483647).default(41),softness:z.number().min(0).max(8).default(1)
}
export async function cinema(scene,input,progress=()=>{}){
  const {frame,end=frame,width,height,voice:override,...optics}=z.object(options).parse(input)
  if(end<frame||end>scene.frames)throw Error('Intervalo fuera de escena')
  const kind=end===frame?'png':'mp4',audio=[]
  const voice=override===undefined&&kind==='mp4'?scene.voice:override
  if(voice){
    if(kind!=='mp4')throw Error('La voz requiere un vídeo')
    const file=voicePath(voice)
    audio.push('-ss',String(frame/scene.fps),'-f','wav','-i',file,'-map','0:v:0','-map','1:a:0','-af','apad','-ar','48000','-c:a','aac','-b:a','160k','-t',String((end-frame+1)/scene.fps))
  }
  // Quita el grano al codificar, mientras la gráfica pinta el siguiente fotograma.
  const filtros=optics.denoise?['-vf','nlmeans=s=2:p=5:r=9']:[]
  const start=performance.now()
  const result=await render(scene,{width,height,frame,end,kind},progress,{optics,audio,filtros})
  return {...result,width,height,voice,optics,seconds:(performance.now()-start)/1000}
}
// Rodaje de una actuación completa, con su voz.
export const rodar=async(scene,report,progress)=>
  (await cinema(scene,{end:report.tiempo.frames-1,samples:12,bounces:2,aperture:4,softness:1.55},progress)).file
export function installCinema(tool,launch){
  tool('cinema_render','OctoLuz Ray. Trazado de caminos local, cámara con apertura, luces suaves y rebotes. Indica revision o id de art_direct. Usa end inclusivo y voice WAV para vídeo.',{
    revision:z.number().int().positive().optional(),id:z.string().uuid().optional(),...options
  },args=>{
    if(!!args.id===!!args.revision)throw Error('Indica id de propuesta o revisión activa')
    const state=args.id?openDraft(args.id):read()
    if(!args.id&&args.revision!==state.revision)throw Error('Revisión obsoleta')
    return launch(p=>cinema(state.scene,args,p))
  })
}
