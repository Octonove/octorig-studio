import {physicsHelp,physicsDemo,emberPreset} from './physics.js'

export function installPhysics(tool,launch){
  tool('physics_help','Consulta simulación de tela, pelo y partículas, ejemplos de anclaje y escena de ensayo. Usa scene_edit para aplicar.',{},()=>({
    ...physicsHelp,
    ascuas:{op:'physics',effects:[emberPreset]},
    cabello:{type:'hair',id:'mechon',object:'nova',bone:'Cabeza',position:[0,.27,-.29],spread:.14,length:.7,wind:[.2,0,-1.2]},
    prueba:physicsDemo,
    aviso:'La prueba completa empieza por new. Úsala en un proyecto de prueba o como vista previa con render_preview.'
  }),true)
}
