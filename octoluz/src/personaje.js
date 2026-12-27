// SPDX-License-Identifier: MIT
// El activo de identidad no contiene marcas de habla, poses del guion ni audio.
import {volumen} from './volumen.js'
import {createHash} from 'node:crypto'
import {abrirGLB,verificar} from './face-glb.js'
import {rigBody} from './body.js'
import {animateBody} from './motion.js'
import {rigFace,orcFaceProfile} from './face.js'
import {audit} from './octo.js'
import {suave} from './face-voice.js'
export const huella=b=>createHash('sha256').update(b).digest('hex')
const nombres=['Desden','Entrecejo']
function expresiones(io,perfil){
 const {doc,leer,forma}=io,m=doc.meshes[0]
 const {mouth,eye,scale}=perfil
 const n=m.extras.targetNames.length
 for(const p of m.primitives){
  const pos=leer(p.attributes.POSITION,'VEC3'),N=pos.length/3,desden=new Map(),tension=new Map()
  for(let i=0;i<N;i++){
   const x=(pos[i*3]-mouth[0])/scale,y=(pos[i*3+1]-mouth[1])/scale,z=(pos[i*3+2]-mouth[2])/scale
   if(Math.abs(x)>.109||y<-.064||y>.16||z<-.095)continue
   const a=Math.abs(x),lado=Math.sign(x),dy=y-(eye[1]-mouth[1])/scale
   const intensidad=1-.56*suave(-.011,.016,x)
   // El surco sigue hacia atrás bajo las defensas. La piel y la costura
   // interior reciben el mismo campo en los extremos de la incisión.
   const lateral=suave(.002,.035,a)*suave(.099,.062,a)
   const arco=suave(.026,.061,a)
   const frente=suave(-.039-.04*arco,-.013-.025*arco,z)
   const pliegue=lateral*frente*suave(-.064,-.018,y)*suave(.074,.006,y)
   // Limitar el arrastre de las defensas, que están soldadas a la piel.
   const defensa=suave(.024,.051,a)*suave(-.046,-.024,z)*suave(-.014,.042,y)
   const mejilla=suave(.018,.056,a)*suave(.101,.067,a)*suave(-.094,-.046,z)*
    suave(.003,.043,y)*suave(.089,.053,y)
   const raiz=suave(.003,.024,dy)*suave(.073,.026,dy)*suave(-.09,-.036,z)
   const alzar=suave(.004,.042,a)*suave(.081,.05,a)*raiz
   const risa=pliegue*intensidad*(1-.5*defensa)
   const pomulo=mejilla*intensidad*(1-.65*defensa),ceja=alzar*suave(.01,-.023,x)
   if(risa+pomulo+ceja>.0001)desden.set(i,[
    lado*(.006*risa+.004*pomulo+.002*ceja)*scale,
    ((.018+.005*arco)*risa+.007*pomulo+.010*ceja)*scale,
    (-.003*risa+.005*pomulo+.002*ceja)*scale])
   // Contracción medial de la frente y tensión al lado de la nariz.
   // El gesto no añade apertura entre los dos labios durante el sellado.
   const fruncir=suave(.066,.017,a)*raiz
   const nariz=suave(.005,.023,a)*suave(.048,.026,a)*suave(-.046,-.016,z)*
    suave(-.006,.019,y)*suave(.075,.042,y)
   if(fruncir+nariz+pliegue>.0001)tension.set(i,[
    lado*(.002*nariz-.004*suave(0,.015,a)*fruncir)*scale,
    (-.009*fruncir+.005*nariz-.005*pliegue)*scale,
    (.003*fruncir+.002*nariz+.001*pliegue)*scale])
  }
  verificar(p.targets.length===n,'Controles incompatibles')
  for(const gesto of [desden,tension])p.targets.push({POSITION:forma(N,gesto)})
 }
 m.extras.targetNames=[...m.extras.targetNames,...nombres]
 m.weights=[...m.weights,0,0]
 for(const o of doc.nodes)if(o.mesh===0&&o.weights)o.weights=[...o.weights,0,0]
}
// El perfil histórico sólo se puede aplicar a su fuente verificada.
export async function prepararPersonaje(b,{perfil='auto',altura=2.1,huellaFuente,huellaRig,guia}={},avisar=()=>{}){
 const fuente=huella(b)
 if(huellaFuente)verificar(fuente===huellaFuente,'La fuente ha cambiado')
 const {doc:base}=abrirGLB(b)
 verificar(!base.skins?.length&&!base.animations?.length,'Se esperaba una malla estática')
 avisar(0,3,'Esqueleto y pesos')
 const piel=await rigBody(b,{height:altura})
 const esqueleto=huella(piel.bytes)
 if(huellaRig)verificar(huellaRig===esqueleto,'El esqueleto ya no coincide con la referencia')
 const ver=audit(piel.bytes)
 verificar(ver.valid&&ver.weighted===ver.vertices,'La piel no supera la inspección')
 const orco=perfil==='orco'
 if(orco)verificar(huellaFuente==='c987626bb1455fc2b21e041d64ea670f9fa2bc832863b215efc17a9a948173c0'&&huellaRig==='fe2bb0ec78607ee9748511a3fb37f5bf6aecb1c149c07ec517e7f2725edc43af'&&altura===2.1,'Perfil de orco sin referencias o escala incompatible')
 avisar(1,3,'Construcción de cara e interior bucal')
 const {bytes}=animateBody(piel.bytes)
 const neutro={duration:.5,mouthCues:[{start:0,end:.5,value:'X'}]}
 const cara=await rigFace(bytes,{profile:orco?{}:'auto',guide:guia,fps:24,cues:neutro})
 const io=abrirGLB(cara.bytes),{doc}=io
 doc.animations=doc.animations.filter(a=>a.name!=='dialogo')
 const nodo=doc.nodes[cara.report.nodo],m=doc.meshes[nodo.mesh]
 nodo.name='OctoRig_Personaje_'+fuente.slice(0,10)
 if(orco)expresiones(io,orcFaceProfile)
 const tejidos=orco?volumen(io,m,doc.skins[nodo.skin]):[]
 const r=cara.report
 const ficha={version:1,perfil,tejidos,fuente,esqueleto,altura,nodo:nodo.name,boca:orco?orcFaceProfile.mouth:r.profile?.mouth,
  ojos:orco?orcFaceProfile.eye:r.profile?.eye,primero:r.verticesOriginales,labios:r.verticesLabios,interior:r.verticesInterior,segmentos:r.segmentosBoca}
 m.extras.octorig=ficha
 avisar(2,3,'Verificación de identidad')
 const activo=io.cerrar(),prueba=audit(activo)
 verificar(prueba.valid&&prueba.weighted===prueba.vertices&&prueba.expressions.length>=6,'Rig incompleto')
 return {bytes:activo,ficha,sha256:huella(activo),prueba}
}
