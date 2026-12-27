import {init,read} from '../src/files.js'
import {render} from '../src/render.js'
init()
const [kind='png',f,w,h,last]=process.argv.slice(2)
const {scene}=read()
const settings={kind,frame:Number(f||0),width:Number(w||1280),height:Number(h||720)}
if(last)settings.end=Number(last)
console.log(JSON.stringify(await render(scene,settings,(a,b)=>{if(b>1&&a%12===0)console.error(a+'/'+b)}),null,2))

