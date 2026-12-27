import {clients} from '../src/connect.js'
console.log('OctoLuz · Elige un cliente y añade solo la entrada octoluz. Conserva los demás servidores.')
for(const [name,c] of Object.entries(clients())) console.log('\n'+name+'\n'+c.where+'\n'+c.text+'\n'+(c.command||''))

