// SPDX-License-Identifier: MIT
import {abrir,comprobar} from './face-poses.js'
import {simularVolumen} from './fem.js'
import {fibras,campo} from './musculos.js'
import {superficies,revisarParpadosSuperficie} from './face-surfaces.js'
import {resolver,revisarParpados} from './face-sweep.js'
import {libertadOrbital,revisarOrientacion} from './lid-skin.js'

function preparar(io,primitiva,p,perfil,datos,m,interior){
  const u=p.unidad=perfil.mouthWidth/48
  p.local=Float64Array.from(p.pos,(x,k)=>(x-perfil.mouth[k%3])/u)
  const n=p.ids.length
  // Propagar ambos apoyos una corona topológica más allá de la costura.
  // Los vértices de esmalte pintado también están soldados al borde real.
  const borde=new Uint8Array(n)
  if(!interior&&datos.verticesLabios){
    const inicio=n-datos.verticesLabios
    for(let i=0;i<p.tri.length;i+=3){
      const a=p.tri[i],b=p.tri[i+1],c=p.tri[i+2]
      const par=a>=inicio?a:b>=inicio?b:c>=inicio?c:-1
      if(par<0)continue
      for(const j of [a,b,c])if(j<inicio){
        const id=p.ids[par]
        borde[j]=borde[j]&&borde[j]!==id?255:id
      }
    }
  }
  const ancho=Math.min(...perfil.regions.eyes.map(o=>o.width))
  const orbital=!interior&&datos.lids?.integrated?
    Float32Array.from({length:n},(_,i)=>libertadOrbital(datos.lids,p.pos,i)):null
  for(let k=0;k<m.length+3;k++){
    const mapa=new Map(),d=new Float32Array(p.pos.length)
    for(let i=0;i<n;i++){
      const id=p.ids[i],q=p.local.subarray(3*i,3*i+3)
      if(!interior&&(Math.abs(q[1])>160||Math.abs(q[0])>110||Math.abs(q[2])>100))continue
      // Anillos de anclaje en cada pared. La primera fila se cose al
      // labio inferior y la última al superior con idéntico movimiento.
      const pared=interior&&datos.cavity&&i<datos.segmentosBoca*34
      const t=pared?Math.floor(i%34/2)/16:null
      const clase=pared&&t===0?11:pared&&t===1?6:borde[i]&&borde[i]!==255?borde[i]:id
      let v
      if(k<m.length)v=campo(m[k],q,clase,u,interior,orbital?.[i])
      else if(k===m.length&&(clase===6||clase===11||pared)){
        const lado=pared?t*2-1:clase===6?1:-1
        const peso=(1-((q[0]/25)**2+(q[1]/10)**2+(q[2]/14)**2)/3.24)
        if(peso>0)v=[0,lado*u*peso**3*1.6,0]
      }
      else if(k===m.length+1&&interior&&(id===7||id===14))v=[0,0,-u*6.5]
      else if(k===m.length+2&&interior&&id===15)v=[0,0,.118*ancho]
      if(v&&v.some(x=>x!==0)){mapa.set(i,v);d.set(v,i*3)}
    }
    primitiva.targets.push({POSITION:io.forma(n,mapa)})
    p.formas.push(d)
  }
}

export function dinamica(b,perfil,datos,tiempos){
  const {io,datos:geometrias,pesos}=abrir(b)
  const m=fibras(perfil),{estados,datos:tejido}=simularVolumen(m,tiempos,pesos,perfil)
  const channels=[...m.map(f=>f.nombre),'ApoyoLabial','RetraerDientes','ResguardoOcular']
  const mesh=io.doc.meshes[0],base=mesh.weights.length
  mesh.extras.targetNames.push(...channels)
  mesh.weights.push(...channels.map(()=>0))
  const stride=mesh.weights.length,claves=new Float32Array(stride*estados.length)
  const poses=estados.map((estado,i)=>{
    const fila=claves.subarray(i*stride,(i+1)*stride)
    fila.set(pesos.subarray(i*base,(i+1)*base))
    fila.set(estado,base)
    return fila
  })
  geometrias.forEach((g,i)=>preparar(io,mesh.primitives[i],g,perfil,datos,m,i===1))
  const ccd=resolver(...geometrias,perfil,datos,poses,base+m.length)
  ccd.superficies=superficies(...geometrias,perfil,datos,poses,base+m.length)
  const clip=io.doc.animations.find(c=>c.name==='dialogo')
  const s=clip.samplers[clip.channels.find(c=>c.target.path==='weights').sampler]
  io.atributo(claves,'SCALAR')
  io.doc.accessors[s.output]=io.doc.accessors.pop()
  const salida=io.cerrar()
  const ver=datos.lids?.contact?.length?comprobar(salida,perfil):{inicio:[],fin:[]}
  if(ver.salida){
    // La verificación de píxeles puede cambiar la trayectoria del párpado.
    const {datos:[,actual]}=abrir(ver.salida)
    geometrias[1].formas[6]=actual.formas[6]
  }
  if(ver.salida||ccd.superficies.parpados.ajustes)
    ccd.parpados.restantes=revisarParpados(...geometrias,perfil,poses,stride-1).contactos
  if(ver.salida)ccd.superficies.parpados.restantes=revisarParpadosSuperficie(...geometrias,perfil,poses,stride-1).contactos
  const sumar=a=>a.reduce((s,v)=>s+v.cruces,0)
  const maxima=channels.map((_,j)=>poses.reduce((a,w)=>Math.max(a,w[base+j]),0))
  const report={channels,maxima,tejido,ccd,unidad:perfil.mouthWidth/48,
    poses:{vistas:ver.fin.length,antes:sumar(ver.inicio),despues:sumar(ver.fin),corregida:!!ver.salida}}
  if(datos.lids?.integrated)report.orientacionParpados=revisarOrientacion(geometrias[0],poses)
  return {bytes:ver.salida??salida,report}
}

