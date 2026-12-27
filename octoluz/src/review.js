import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {data,putAsset} from './files.js'
import {audit,attribute,digest} from './octo.js'
import {animateBody} from './motion.js'
import {browser} from './render.js'
const home=path.join(data,'octo')
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function work(id){
  if(!uuid.test(id))throw Error('Trabajo inválido')
  const dir=path.join(home,id),state=json(path.join(dir,'job.json')),result=path.join(dir,'final.json')
  if(fs.existsSync(result))Object.assign(state,json(result))
  return {state,dir,result}
}
export function history(){
  if(!fs.existsSync(home))return []
  return fs.readdirSync(home).filter(n=>uuid.test(n)&&fs.existsSync(path.join(home,n,'job.json'))).map(n=>work(n).state).sort((a,b)=>b.created.localeCompare(a.created)).slice(0,40)
}
function verified(dir,state){
  const b=fs.readFileSync(path.join(dir,'rig.glb'))
  if(state.sha256!==digest(b))throw Error('Se ha modificado la propuesta')
  return b
}
export async function review(job){
  const {dir,state}=work(job),b=verified(dir,state)
  const {joints,height}=json(path.join(dir,'ajuste.json'))
  const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  const pos=attribute(b,j,j.meshes[0].primitives[0].attributes.POSITION)
  const points=[]
  for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/115000)))for(let c=0;c<3;c++)points.push(Math.round(10000*pos.get(i,c)/height))
  const issues=[],warnings=[]
  for(const q of joints)if(!q.position.every(Number.isFinite)||q.position[1]<-.01*height||q.position[1]>height*1.03||q.parent&&!joints.some(t=>t.name===q.parent))issues.push(q.name)
  const metrics={ok:issues.length===0,bones:joints.length,issues,warnings}
  const review=randomUUID(),image=path.join(dir,review+'.png'),app=await browser()
  try {
    const page=await app.newPage()
    const png=await page.evaluate(({points,joints,height,hash})=>{
      const c=document.createElement('canvas'),g=c.getContext('2d')
      c.width=1350;c.height=880
      g.fillStyle='#0c1521';g.fillRect(0,0,c.width,c.height)
      g.fillStyle='#edf6ff';g.font='600 25px Segoe UI';g.fillText('OctoLuz    /    Revisión del esqueleto',44,50)
      g.fillStyle='#92a9c5';g.font='17px Consolas';g.fillText(joints.length+' huesos    ·    '+height+' m    ·    '+hash.slice(0,16),810,48)
      for(const side of [false,true]){
        const x=side?1030:357,l=700,f=795,k=side?2:0
        g.fillStyle='#92a9c5';g.font='18px Segoe UI';g.fillText(side?'Perfil':'Frente',x-24,851)
        g.fillStyle='#60768c';g.fillRect(x-295,f,590,1)
        g.fillStyle='rgba(151,184,218,0.44)'
        for(let i=0;i<points.length;i+=3)g.fillRect(x+points[i+k]*l/10000-1.6,f-points[i+1]*l/10000-1.6,3.2,3.2)
        const xy=q=>[x+l*q.position[k]/height,f-l*q.position[1]/height]
        for(const q of joints){
          const p=joints.find(t=>t.name===q.parent)
          const [a,b]=xy(q)
          if(p){
            g.beginPath();g.moveTo(...xy(p));g.lineTo(a,b);g.strokeStyle='#092330';g.lineWidth=7;g.stroke()
            g.strokeStyle='#30ffce';g.lineWidth=3;g.stroke()
          }
          g.beginPath();g.arc(a,b,4,0,Math.PI*2);g.fillStyle='#ffcb74';g.fill()
        }
      }
      return c.toDataURL()
    },{points,joints,height,hash:state.sha256})
    fs.writeFileSync(image,Buffer.from(png.split(',')[1],'base64'),{flag:'wx'})
  }finally{await app.close()}
  const out={job,review,image,metrics,sha256:state.sha256}
  fs.writeFileSync(path.join(dir,review+'.json'),JSON.stringify(out),{flag:'wx'})
  return out
}
export async function finish({job,review,sha256,observations,actions},progress=()=>{}){
  if(!uuid.test(review)||observations?.trim().length<15)throw Error('Falta la revisión')
  const {dir,state,result}=work(job)
  const evidence=json(path.join(dir,review+'.json'))
  if(!evidence.metrics.ok||evidence.job!==job||evidence.review!==review||sha256!==state.sha256||sha256!==evidence.sha256)throw Error('La revisión no coincide con la propuesta')
  const b=verified(dir,state)
  if(fs.existsSync(result))return json(result)
  progress(0,2,'Comprobando pesos')
  const validation=audit(b)
  if(!validation.valid||validation.weighted!==validation.vertices)throw Error('Piel inválida')
  const out={job,status:'complete',sha256,review,observations,validation,asset:putAsset(b,'rig')}
  if(actions?.length){
    progress(1,2,'Animando el esqueleto')
    const {bytes,report}=animateBody(b,{actions})
    out.animation=putAsset(bytes,'movimiento')
    out.motion=report
  }
  fs.writeFileSync(result,JSON.stringify(out,null,2),{flag:'wx'})
  progress(2,2,'Guardado')
  return out
}

