// El editor comparte exactamente el contrato MCP de un agente local.
import path from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {root} from './files.js'
const allowed=new Set(['asset_list','octorig_detect','octorig_face','octorig_anatomy','octorig_face_review','octorig_history','octorig_review','octorig_skin','octorig_prepare','art_direct','art_review','art_apply','job_status'])
let connection
async function start(){
  const mcp=new Client({name:'octoluz-editor',version:'0.20.1'})
  const channel=new StdioClientTransport({command:process.execPath,args:[path.join(root,'mcp.js')],env:{...process.env}})
  await mcp.connect(channel)
  mcp.onclose=()=>{connection=null}
  return mcp
}
export async function assistant({name,args={}}){
  if(!allowed.has(name))throw Error('Herramienta no autorizada para el editor')
  if(!connection)connection=start().catch(error=>{connection=null;throw error})
  const client=await connection
  const result=await client.callTool({name,arguments:args},undefined,{timeout:240000})
  const txt=result.content.find(c=>c.type==='text')?.text
  if(result.isError)throw Error(txt||'Fallo de la herramienta')
  const report=JSON.parse(txt)
  const [picture,mask]=result.content.filter(c=>c.type==='image'&&c.mimeType==='image/png')
  if(picture)report.imageData='data:image/png;base64,'+picture.data
  if(mask)report.maskData='data:image/png;base64,'+mask.data
  return report
}
export function closeBridge(){
  connection?.then(client=>client.close()).catch(e=>console.error(e.message))
}
