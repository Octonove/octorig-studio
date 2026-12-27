// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {abrirGLB} from './face-glb.js'
import {project} from './face-view.js'
export function abrir(b){
  const io=abrirGLB(b),doc=io.doc,base=28+b.readUInt32LE(12)
  const offset=a=>base+(doc.bufferViews[a.bufferView].byteOffset||0)+(a.byteOffset||0)
  const datos=doc.meshes[0].primitives.map(p=>{
    const pos=io.leer(p.attributes.POSITION,'VEC3'),tri=io.leer(p.indices,'SCALAR',[5125,5123])
    const ids=io.leer(p.attributes._OCTO_REGION,'SCALAR')
    const formas=p.targets.map(t=>{
      const a=doc.accessors[t.POSITION],r=a.sparse
      const d=new Float32Array(pos.length)
      if(!r)return d
      assert.equal(r.indices.componentType,5125)
      const idx=offset(r.indices),val=offset(r.values)
      for(let j=0;j<r.count;j++){
        const i=b.readUInt32LE(idx+4*j)
        for(let k=0;k<3;k++)d[i*3+k]=b.readFloatLE(val+12*j+k*4)
      }
      return d
    })
    return {pos,tri,ids,formas}
  })
  const anim=doc.animations.find(a=>a.name==='dialogo')
  const s=anim.samplers[anim.channels.find(c=>c.target.path==='weights').sampler]
  const pesos=io.leer(s.output,'SCALAR')
  return {io,datos,pesos}
}
const deformar=({pos,formas},w)=>{
  const v=pos.slice()
  for(let k=0;k<formas.length;k++)if(w[k])for(let i=0;i<pos.length;i++)v[i]+=w[k]*formas[k][i]
  return v
}
// Entrada de confianza generada por el motor, con el perfil del informe.
// Devuelve las dos mediciones y, si hacía falta ajuste, un GLB nuevo.
export function comprobar(b,perfil){
  const {io,datos:[ext,int],pesos}=abrir(b)
  const stride=ext.formas.length
  const ojos=perfil.regions.eyes.filter(o=>!o.covered)
  const casos=[]
  // Se usa la pose completa del clip en el espacio de la cabeza antes del
  // skinning. El área medida excluye el canto y la unión con la ceja.
  for(let i=0;i<pesos.length;i+=stride)if(pesos[i+6]>.35){
    const w=pesos.subarray(i,i+stride),piel=deformar(ext,w)
    for(const o of ojos){
      const [cx,cy]=o.center,ancho=o.width,alto=o.height
      const cam={cx,top:cy+.75*ancho,span:1.5*ancho,cols:240,rows:240}
      const obstaculo=pesos.length/stride<=320?project({pos:piel,tri:ext.tri},cam):null
      casos.push({o,w,cam,obstaculo,i:i/stride})
    }
  }
  function medir(){
    return casos.map(({o,w,cam,obstaculo,i})=>{
      obstaculo??=project({pos:deformar(ext,w),tri:ext.tri},cam)
      const pose=deformar(int,w),vista=project({pos:pose,tri:int.tri},cam)
      let pixeles=0,cruces=0,peor=0
      for(let j=0;j<vista.z.length;j++){
        const u=(j%240-120)/160,v=(Math.floor(j/240)-120)/160*o.width/o.height
        if((u/.415)**2+(v/.385)**2>1||!Number.isFinite(obstaculo.z[j]))continue
        const delta=(obstaculo.z[j]-vista.z[j])/o.width
        if(!Number.isFinite(delta)&&w[6]<.999)continue
        pixeles++
        if(delta>0){cruces++;peor=Math.max(peor,delta)}
      }
      return {lado:o.side,f:i,peso:w[6],pixeles,cruces,peor}
    })
  }
  const inicio=medir(),delta=new Float32Array(int.ids.length)
  for(const [c,{o,w,obstaculo,cam}] of casos.entries()){
    if(!inicio[c].cruces)continue
    const v=obstaculo??project({pos:deformar(ext,w),tri:ext.tri},cam)
    const pose=deformar(int,w)
    for(let i=0;i<int.ids.length;i++)if(int.ids[i]===15){
      const x=pose[3*i],y=pose[3*i+1],z=pose[3*i+2]
      const u=(x-o.center[0])/o.width,t=(y-o.center[1])/o.height
      if((u/.5)**2+(t/.47)**2>1)continue
      const j=Math.round(120+u*160),k=Math.round((v.top-y)*v.px)
      let tope=-Infinity
      for(let a=-3;a<=3;a++)for(let d=-3;d<=3;d++)tope=Math.max(tope,v.z[(k+a)*240+j+d]??-Infinity)
      const empuje=(tope-z+.009*o.width)/w[6]
      if(empuje>0)delta[i]=Math.max(delta[i],Math.min(empuje,o.width*.105))
    }
  }
  // Envolvente suavizada en el espacio tridimensional de la pose cerrada.
  // Los dos bordes coincidentes reciben así el mismo desplazamiento.
  const final=deformar(int,[0,0,0,0,0,0,1,0,0,0,0])
  const cambios=[]
  for(let i=0;i<delta.length;i++)if(delta[i]>0)cambios.push(i)
  for(let i=0;i<int.ids.length;i++)if(int.ids[i]===15){
    let avance=delta[i]
    for(const j of cambios){
      const l=Math.hypot(final[3*i]-final[3*j],final[3*i+1]-final[3*j+1],final[3*i+2]-final[3*j+2])
      avance=Math.max(avance,delta[j]-.38*l)
    }
    int.formas[6][3*i+2]+=avance
  }
  const fin=cambios.length?medir():inicio
  if(!cambios.length)return {inicio,fin}
  const morfo=io.doc.meshes[0].primitives[1].targets[6].POSITION
  const mapa=new Map()
  for(let i=0;i<int.ids.length;i++)if(int.ids[i]===15)mapa.set(i,Array.from(int.formas[6].subarray(3*i,3*i+3)))
  io.forma(int.ids.length,mapa)
  io.doc.accessors[morfo]=io.doc.accessors.pop()
  const salida=io.cerrar()
  return {inicio,fin,salida}
}

