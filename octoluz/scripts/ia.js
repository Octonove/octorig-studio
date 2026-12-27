// Cliente MCP local de referencia para pruebas reproducibles sin interfaz.
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {root} from '../src/files.js'
import path from 'node:path'
import fs from 'node:fs'
const client=new Client({name:'octoluz-direccion',version:'0.20.1'})
const transport=new StdioClientTransport({command:process.execPath,args:[path.join(root,'mcp.js')],env:{OCTOLUZ_TOOLS:'all',...process.env}})
const [name,input='{}',out,png]=process.argv.slice(2)
async function request(tool,args){
  const res=await client.callTool({name:tool,arguments:args},undefined,{timeout:240000})
  const result=JSON.parse(res.content[0].text)
  if(res.isError)throw Error(result.error)
  if(png&&tool===name){
    const picture=res.content.find(c=>c.type==='image'&&c.mimeType==='image/png')
    if(!picture)throw Error('Esta operación no devuelve ninguna imagen')
    fs.writeFileSync(png,Buffer.from(picture.data,'base64'),{flag:'wx'})
  }
  return result
}
try {
  await client.connect(transport)
  const args=JSON.parse(input.startsWith('@')?fs.readFileSync(input.slice(1),'utf8').replace(/^\uFEFF/,''):input)
  let result=name?await request(name,args):(await client.listTools()).tools.map(t=>t.name)
  if(result.status==='rendering'){
    let last=''
    const started=Date.now()
    const {job}=result
    while(result.status==='rendering' && Date.now()-started<3600000){
      await new Promise(resolve=>setTimeout(resolve,1250))
      result=await request('job_status',{job})
      const status=result.total?(result.phase??'Rendering')+' '+result.frame+'/'+result.total:last
      if(status!==last){console.error(status);last=status}
    }
    if(result.status!=='done')throw Error(result.error||'Timed out. Check the files in the library folder')
    result=result.result
  }
  const report=JSON.stringify(result,null,2)
  if(out)fs.writeFileSync(out,report,{flag:'wx'})
  console.log(report)
}catch(e){
  // `octorig talk` guía el marcado de la cara por su cuenta.
  const cara=/^The face was not found/.test(e.message)
  console.error(cara&&out?e.message.split('. Call ')[0]+'.':e.message)
  process.exitCode=cara?3:1
}finally{await client.close()}

