// Guarda la vista frontal de un personaje y escribe el código que une unas marcas con ella.
// Uso: node scripts/frente.js personaje.glb vista.png
import fs from 'node:fs'
import {vistaIA} from '../src/vista-ia.js'
import {esCuadrupedo} from '../src/quad.js'
import {ingles} from '../src/ingles.js'
const [personaje,png]=process.argv.slice(2)
try{
  const b=fs.readFileSync(personaje),{foto,hash}=vistaIA(b,esCuadrupedo(b))
  fs.writeFileSync(png,foto)
  console.log(hash)
}catch(e){console.error(ingles(e.message));process.exitCode=1}
