// SPDX-License-Identifier: MIT
// Herramientas que se muestran de entrada y texto en inglés de lo que ve quien usa la tarea principal.
import {abrirGLB} from './face-glb.js'
export const herramientas={
  octorig_talk:'Make a 3D character speak. Give it a character (.glb) and a voice recording, with the words that are spoken. Returns a finished video and the animated GLB, with a new skeleton, facial shapes and a clip. Works with rigged or static models. Takes one to three minutes, so poll job_status. If the face is not found, call octorig_observar, look at the picture and call octorig_talk again with guide.',
  octorig_suspense:'Add a suspense take to an OctoRig 52-bone GLB. Returns GLB, synchronized WAV and JSON timing. Reveal in seconds (3 to 12), optional named morph and air curve [[seconds,volume 0-1],...]. Poll job_status.',
  octorig_rig:'Give a standing character on two legs a 52-bone skeleton and ready-made actions: idle, wave, run, jump, punch and approach. Returns a GLB with one clip per action, for a game or for Blender.',
  job_status:'Progress or result of the job started by octorig_talk, octorig_rig, octorig_corregir or cinema_render.',
  octorig_observar:'Front view of a character as a PNG, without predictions. Look at it and mark the pupils, left to right, and the mouth in pixels, to pass them as guide.',
  octorig_diagnosticar:'Check a finished take by its record id. Lists what to improve, the corrections already tried and the next step. With vistas it returns a contact sheet of the face.',
  octorig_corregir:'Retry chosen areas of a take, such as boca, ojos, manos, marcha, piel or agarre, with the same voice and character. Says which of the two takes is better.',
  asset_list:'List the characters in the library with their clips, bones and facial shapes.',
  scene_help:'Scene format, with editing examples for objects, cameras, lights, curves and materials.',
  scene_read:'Read the current scene, with its revision number.',
  scene_edit:'Edit the scene in one batch. dryRun checks it without saving. Send only {"op":"undo"} or {"op":"redo"} to go back or forward.',
  render_preview:'Quick PNG of the scene at one frame. Pass ops and revision to try a change without saving it.',
  cinema_render:'Final render of the current scene with path tracing, depth of field and soft lights. Pass revision, and also end and voice to get a video.'
}
// Gestos de la cara, con los lados vistos desde el personaje.
const gestos={Apertura1:'jawOpen',ArcoMandibula1:'jawOpenArc',CierreMandibula1:'jawClose',Redondeo1:'mouthRound',Estirar:'mouthStretch',Labiodental:'mouthFV',Sellado:'mouthPress',
  Sonrisa:'mouthSmile',Lengua1:'tongue',Parpadeo1:'blinkRight',Parpadeo2:'blinkLeft',ArcoOcular1:'blinkArcRight',ArcoOcular2:'blinkArcLeft',
  AtencionI:'lookRight',AtencionD:'lookLeft',AtencionBaja:'lookDown',AtencionAlta:'lookUp',Ceja:'browUp'}
// Copia para Blender o un juego. Cambia los nombres y quita los apuntes internos del motor.
export function entregar(bytes){
  const io=abrirGLB(bytes),{meshes:[m],animations,skins,materials}=io.doc
  m.extras={targetNames:m.extras?.targetNames?.map(n=>gestos[n]??n)}
  skins[0].name='OctoRig'
  for(const a of animations)if(a.name==='actuacion')a.name='talk'
  // Sin brillo, para que Blender y los visores no reflejen el cielo dentro de la boca.
  for(const x of materials)if(x.name==='Interior oral'){
    x.name='Mouth interior'
    x.extensions={...x.extensions,KHR_materials_specular:{specularFactor:0}}
    io.doc.extensionsUsed=[...new Set([...io.doc.extensionsUsed??[],'KHR_materials_specular'])]
  }
  return io.cerrar()
}
const frases={
  'Esqueleto y cara':'Skeleton and face','referencia':'first take','geometría':'second take, adjusted to the shape','reducción de carga':'third take, softer movement',
  'reconstrucción facial aislada':'third take, face only','ajuste labial parcial':'third take, lips only','Ajustando el cuerpo':'Fitting the body','Comprobando la piel':'Checking the skin',
  'Propuesta lista para revisar':'Ready to review','Comprobando pesos':'Checking the weights','Animando el esqueleto':'Animating the skeleton','Guardado':'Saved',
  'Sin toma válida.':'No take was good enough.',
  'RTMPose no disponible. Comprueba ONNX Runtime y los pesos de animal.onnx':'Characters on four legs need ONNX Runtime. Run: python -m pip install -e ".[vision]"',
  'Se requiere un GLB de hasta 128 MiB':'The character must be a .glb file of up to 128 MB',
  'Se necesita un GLB 2.0 válido de hasta 192 MiB':'The character must be a valid GLB 2.0 file of up to 192 MB',
  'El GLB debe incluir imágenes y datos internos':'The GLB must contain its own textures and data. Export it as a single .glb file',
  'El GLB debe llevar texturas y buffers internos sin URI':'The GLB must contain its own textures and data. Export it as a single .glb file',
  'Cabecera o secciones GLB no válidas':'The GLB file is damaged','El GLB requiere una escena con mallas':'The GLB has no model inside',
  'Decodifica primero ':'The model is compressed. Export it again without ',
  'Se requiere una escena con un personaje':'The GLB has no character inside',
  'El personaje necesita al menos 1000 vértices':'The character needs at least 1,000 vertices',
  'El modelo está comprimido (Draco o similar) o no usa triángulos. Expórtalo como GLB sin compresión':'The model is compressed (Draco or similar) or is not made of triangles. Export it as a GLB without compression',
  'Datos comprimidos o vista fuera de límites':'The model is compressed or damaged. Export it as a GLB without compression',
  'Transformación singular o reflejada':'The model has a mirrored or zero scale. Apply its transforms before exporting it',
  'Jerarquía no válida o repetida':'The node hierarchy is not valid','Esqueleto incompleto':'The skeleton in the file is incomplete',
  'Pesos del esqueleto incompletos':'The skin weights in the file are incomplete','Hueso fuera del esqueleto':'A skin weight points to a missing bone',
  'Malla o esqueleto no válidos':'The mesh or its skeleton is not valid','Referencia de material no válida':'The file points to a missing material',
  'El material utiliza texturas y falta TEXCOORD_0 en alguna pieza':'A textured part of the model has no UV map',
  'El material necesita otro canal UV. Unifica las texturas en TEXCOORD_0':'A texture uses the second UV map. Bake it to the first one before exporting the model',
  'Una textura usa otro canal UV o está desplazada. Aplica ese cambio al modelo antes de exportarlo':'A texture uses another UV map or an offset. Apply that change to the model before exporting it',
  'Una textura se repite más de 16 veces sobre el personaje. Reduce esa repetición antes de exportarlo':'A texture repeats more than 16 times across the character. Reduce the tiling before exporting it',
  'Falta una textura del personaje':'A texture of the character is missing',
  'No se pudo leer una textura del personaje. Usa PNG, JPEG o WebP':'A texture could not be read. Use PNG, JPEG or WebP','No se pudo leer una textura del personaje':'A texture could not be read',
  'No se pudo crear la textura única. Comprueba que FFmpeg está instalado':'The textures could not be merged. Check that FFmpeg is installed',
  'La geometría y las texturas exceden 128 MiB':'The geometry and textures exceed 128 MB','La malla con pesos supera el máximo de 128 MiB':'The rigged model exceeds 128 MB',
  'No se pudo identificar la postura estrecha de pie. Revisa los ejes up y front':'The character does not look like it is standing. Use a standing pose, with its arms open or down',
  'No se pudo determinar el frente a partir de los pies':'The feet do not show which way the character faces',
  'No se pudieron aislar estas zonas anatómicas: ':'These parts of the body could not be told apart: ',
  'No se pudieron aislar las manos por encima de las rodillas.':'The hands could not be found above the knees.',
  'No se pudo determinar el centro de una sección anatómica.':'A part of the body could not be measured.',
  'Se necesita una pose A de pie con hueco visible entre brazos y tronco.':'The character must stand with a visible gap between the arms and the body.',
  'Falta una sección horizontal del cuerpo en y=':'The body has a gap at height ','Faltan dos apoyos':'Two feet on the ground are needed',
  'No hay órganos confirmados en las ventanas superiores':'no eyes and mouth were recognised on the head',
  'Falta una cara frontal reconocible junto al hueso de la cabeza. Revisa orientación, oclusiones y textura.':'no face was recognised at the front of the head',
  'No se confirmó simultáneamente al menos un ojo y una boca':'an eye and a mouth were not recognised at the same time',
  'No se reconoce una boca separada de los ojos.':'no mouth was recognised.','Sin evidencia ocular frontal o lateral suficiente.':'the eyes were not recognised.',
  'Se han encontrado dos caras posibles.':'two possible faces were found.','Evidencia insuficiente de ojos y boca.':'the eyes and the mouth were not clear enough.',
  'No se pudieron confirmar las dos cuencas y la nariz.':'both eyes and the nose were not clear enough.',
  'Los rasgos no están a la altura esperada sobre el cuello. Revisa los ejes y la pose.':'the features are not where a face should be.',
  'La guía corresponde a otra imagen':'The guide belongs to another picture. Call octorig_observar again','La guía cae fuera de la malla':'A point of the guide falls outside the character',
  'La guía atraviesa superficies distintas':'The guide crosses separate surfaces','La guía requiere dos ojos y una boca':'The guide needs two eyes and a mouth',
  'Guía sin evaluar.':'The guide could not be used.','Anatomía no confirmada':'The anatomy was not confirmed',
  'Divide la toma larga en frases':'The recording is longer than 26 seconds. Split it into sentences','Divide las intervenciones largas':'The recording is longer than 26 seconds. Split it into sentences',
  'No hay diálogo audible':'No speech was heard in the recording','Diálogo demasiado breve':'The recording is too short','No se pudo alinear la toma':'The text does not match the recording',
  'No hay tiempo para el texto proporcionado':'The text is too long for the recording. Check that it matches the words spoken',
  'Indica una intervención de hasta 256 palabras':'Use up to 256 words','Separa las instrucciones del texto pronunciado':'Write only the words spoken, without directions in brackets',
  'Error local con ffmpeg · ENOENT':'FFmpeg is not installed. Get it at https://ffmpeg.org/download.html and open the terminal again','Error local con ffmpeg':'FFmpeg could not read the recording',
  'Configura OCTOLUZ_BROWSER con la ruta de Chrome, Edge o Chromium':'Install Chrome or Edge, or set OCTOLUZ_BROWSER to the path of a Chromium browser',
  'Hay un trabajo activo. Consulta job_status.':'A job is still running. Check job_status.','Trabajo no encontrado en esta sesión':'Job not found in this session',
  'Mantén este cliente conectado y consulta job_status.':'Keep this client connected and poll job_status.',
  'No existe el GLB ':'Not in the library: ','Nombre GLB no válido':'Use a name from asset_list','Se necesita un modelo sin expresiones':'The model already has facial shapes',
  'Revisión obsoleta':'The scene has changed. Call scene_read again','Conflicto de revisión':'The scene has changed. Call scene_read again',
  'Esclerótica visible fuera de la zona central al cerrar':'a little white shows at the edge when it closes','Ojo 1 · ':'Eye 1: ','Ojo 2 · ':'Eye 2: ',
  'Globo rígido visible en el cierre fuera del control central':'a little of the eye shows when it closes',
  'Superficie ocular expuesta durante el cierre':'a little of the eye shows when it closes',
  'No se alcanza el cierre completo en la actuación':'it does not close completely',
  'Separación entre piel y raíz superior al 25 % del ancho ocular':'the eyelids stand a little away from the skin',
  'Separación o deriva de la banda palpebral':'the eyelids stand a little away from the skin',
  'Nuevas intersecciones de triángulos durante la actuación':'the eyelids cross the skin when it closes',
  'Intersección o margen no verificable en la cuenca reconstruida':'the eyelids touch the eye socket',
  'Cambio de orientación superior al 2 % del área móvil':'the eyelids fold a little when it closes',
  'El tono del cierre difiere del entorno en tres o más vistas':'the closed eyelid and the skin around it have different colours',
  'Variación estimada del volumen ocular superior al 2 %':'the eyeball changes shape when it closes',
  'La actuación desplaza vértices del globo rígido':'the eyeball moves with the eyelids',
  'Cruces de tejido presentes en reposo':'some skin around the eye already crosses in the model',
  'Órgano cubierto, no evaluable':'it is covered in the model','Sin ojos para evaluar':'The mouth moves. There are no eyes to blink',
  'Sin movimiento palpebral local, falta el canal de cierre':'it does not blink','Sin movimiento palpebral local':'it does not blink',
  'Proporciones orbitales ambiguas':'the shape of the eye is not clear','Órbitas superpuestas':'the two eyes overlap',
  'Conflicto entre órbita y costura oral':'the eye touches the mouth','Globo sin profundidad medible':'the eyeball has no depth',
  'Falta una única frontera orbital continua y no hay apoyo suficiente por rayos':'the edge of the eye is not clear',
  'Presupuesto de vértices orbitales':'the model has too many vertices for the eyelids',
  // La medida del parpadeo quedó incompleta. A quien lo usa le basta con mirarlo.
  'Corrección de contacto saturada':'check the blink in the video',
  'Intervalos sin clave intermedia para el arco de contacto':'check the blink in the video',
  'No se pudo verificar el volumen ocular completo':'check the blink in the video',
  'Exceso de caras en la órbita, control incompleto':'check the blink in the video',
  'Presupuesto de poses orbitales agotado, control incompleto':'check the blink in the video',
  'Límite de pruebas de colisión, control incompleto':'check the blink in the video',
  'Evidencia insuficiente en una o más vistas':'check the blink in the video',
  'Muestra incompleta del volumen del globo':'check the blink in the video',
  'Apoyos de la banda palpebral sin verificar':'check the blink in the video',
  'Muestra de material insuficiente en el cierre':'check the blink in the video',
  'No se pudo aislar el globo preservado en el GLB':'check the blink in the video',
  'Muestra insuficiente del globo completo en una o más vistas':'check the blink in the video',
  'Superficie ocular insuficiente en reposo':'check the blink in the video',
  'Fuera del volumen · ':'Bones close to the surface: ','Huesos sin peso':'Bones without weight','Volumen indeterminado en ':'Bones that could not be measured: ',
  'proporción de brazo o mano':'unusual arm or hand proportions','proporción de pierna':'unusual leg proportions',
  'Distancia entre labios estimada por oclusión':'The gap between the lips was estimated','La red independiente vetó una o más localizaciones':'One of the detected points was discarded',
  'Solo movimiento oral. Faltan ojos verificados.':'The mouth moves. The eyes were not clear enough to blink.','El ojo ya está cerrado en la malla de entrada':'An eye is already closed in the model',
  // Diagnóstico y correcciones
  'Medición incompleta':'Incomplete measurement','Distensión de piel':'Stretched skin','Choque de envolventes':'Two parts of the body touch',
  'Mano sin influencia de falanges':'Closed or simplified hands. Their fingers move together','Presión, fricción o límites':'Weight or friction outside the limits',
  'Agarre sin verificar':'Grip not verified','Agarre no disponible':'Grip not available','Pérdida de apoyo':'A foot slides or lifts',
  'Contacto no resuelto':'Unresolved contact','Desequilibrio en pausa':'Off balance while standing','Rotación excesiva':'A joint turns too fast',
  'Discontinuidad o bloqueo de silueta':'A sudden jump, or no movement','Supervisión incompleta':'Incomplete review','Cara no reconstruida':'Face not rebuilt',
  'Revisión de la expresión':'Expression to review','Pérdida de canales':'Fewer facial shapes','Pérdida de avance':'Shorter walk',
  'Mayor recorrido verificado':'Longer walk','Reloj o voz diferente':'Different timing or voice',
  'Comprobar la orientación y la visibilidad de la cara en tres vistas.':'Check that the face is visible in the three views.',
  'Revisar el soporte de los párpados en la vista oblicua.':'Check the eyelids from an angle.',
  'Aumentar el margen de la piel y comprobar todo el cierre.':'Give the eyelids more room and check the whole blink.',
  'Contrastar los gestos de apertura y cierre con el fotograma neutro.':'Compare the open and closed mouth with the resting face.',
  'Probar un giro de menor amplitud sin cambiar el sentido.':'Try a smaller turn in the same direction.',
  'Acortar la zancada y recalcular la presión de las plantas.':'Shorten the stride and recalculate the weight on the feet.',
  'Moderar la aceleración de las articulaciones.':'Soften the acceleration of the joints.',
  'Anclar los apoyos y volver a medir el clip exportado.':'Anchor the feet and measure the exported clip again.',
  'Separar las ramas de la malla y redistribuir pesos de piel.':'Separate the parts of the mesh and spread the skin weights again.',
  'Comprobar las costuras y las influencias de los huesos vecinos.':'Check the seams and the neighbouring bones.',
  'Recalcular el movimiento con menor demanda de carga.':'Recalculate the movement with less load.',
  'Buscar ramas independientes para los dedos y el pulgar.':'Look for separate fingers and thumb in the mesh.',
  'Comprobar oposición, fuerza y cruce del asa. No certificar el agarre por proximidad.':'Check how the hand closes around the handle.',
  'La lectura independiente discrepa de la malla. Revisar la superficie y la profundidad.':'The guide and the mesh disagree. Check the surface and its depth.',
  'Reconstruir el borde entre las comisuras visibles y confirmar su ubicación en perfil.':'Rebuild the lips between their visible corners and check them from the side.',
  'Contrastar los cierres bilabiales y las pausas de la pista exportada.':'Compare the closed lips in m, b and p and the pauses with the audio.',
  'Comprobar el corte central, las coronas y el desplazamiento de ambos labios.':'Check the opening of the mouth, the teeth and both lips.',
  'Contrastar pupila y superficie después del ajuste orbital.':'Compare the pupils with the surface.',
  'Inspeccionar las vistas y tratar los controles pendientes.':'Look at the views and correct what is pending with octorig_corregir.',
  'Validar fotogramas, audio y referencia anatómica independiente.':'Look at the frames and listen to the audio.',
  'Volver a inspeccionar antes de aprobar. Para montar en grupo, solicita el reparto con la política elegida.':'Look at the new take before you accept it.',
  'Usa el identificador de registro local':'Use the record id returned by octorig_talk','No hay diagnóstico. Activa adaptar para este actor.':'This take has no diagnosis',
  'El GLB ha cambiado desde el diagnóstico':'The GLB has changed since the diagnosis','Las entradas originales han cambiado':'The original character or voice has changed',
  'Registro sin fuentes reproducibles. Vuelve a actuar con esta versión.':'This take cannot be repeated. Call octorig_talk again',
  'Indica id de propuesta o revisión activa':'Pass the revision from scene_read','Intervalo fuera de escena':'Those frames are outside the scene','La voz requiere un vídeo':'A voice needs a video. Pass end too'
}
const largas=Object.keys(frases).filter(k=>k.includes(' ')).sort((a,b)=>b.length-a.length)
export function ingles(texto){
  if(frases[texto])return frases[texto]
  for(const k of largas)texto=texto.replaceAll(k,()=>frases[k])
  return texto
}
// Nombres de las medidas al comparar dos tomas.
const medidas={cara:'face',ojos:'eyes',crucesOculares:'eyelid folds',gesto:'gesture',contactos:'self contact',apoyos:'foot support',
  limiteAngular:'joint speed',deslizamiento:'foot sliding',estiramiento:'skin stretch',maximoPiel:'worst skin stretch',fisica:'balance',
  manos:'hands',pinza:'grip',guiaVisual:'guide',centroLabial:'lip centre',sincronia:'lip sync',denticion:'teeth',desvioIris:'iris offset',
  perfil:'body type',accion:'action','Párpados':'Eyelids'}
// Las palabras sueltas pueden ser nombres que ha puesto el usuario.
export const traducir=(v,clave)=>typeof v==='string'?(clave==='veto'||clave==='mejoras')&&medidas[v]||(v.includes(' ')?ingles(v):v):
  Array.isArray(v)?v.map(x=>traducir(x,clave)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,traducir(x,k)])):v
