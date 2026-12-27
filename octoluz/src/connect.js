import path from 'node:path'
import {root} from './files.js'
export function clients(){
  const command=process.execPath.replaceAll('\\','/')
  const args=[path.join(root,'mcp.js').replaceAll('\\','/')]
  const json=JSON.stringify({mcpServers:{octoluz:{command,args}}},null,2)
  const toml='[mcp_servers.octoluz]\ncommand = '+JSON.stringify(command)+'\nargs = '+JSON.stringify(args)+'\ntool_timeout_sec = 180'
  return {
    'Codex':{where:'Fragmento para config.toml. También puedes usar el comando de registro.',text:toml,command:'codex mcp add octoluz -- "'+command+'" "'+args[0]+'"'},
    'Claude Code':{where:'En .mcp.json, en la raíz del proyecto. Confirma la conexión desde /mcp.',text:json,command:'claude mcp add --transport stdio --scope local octoluz -- "'+command+'" "'+args[0]+'"'},
    'Claude Desktop':{where:'Configuración de desarrollador, Editar configuración. Integra la entrada en mcpServers y reinicia.',text:json},
    'Antigravity':{where:'Configuración MCP del IDE o .agents/mcp_config.json en un espacio de trabajo de confianza.',text:json,command:'agy mcp add octoluz -- "'+command+'" "'+args[0]+'"'}
  }
}

