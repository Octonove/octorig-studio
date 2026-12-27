// SPDX-License-Identifier: MIT
// Corrector de pesos para clips corporales densos de OctoRig.
// Las coordenadas de reposo y las pistas de animación se mantienen intactas.
import {Matrix4,Quaternion,Vector3} from 'three'
import {abrirGLB,verificar} from './face-glb.js'

function esqueleto(doc,leer){
  const skin=doc.skins[0],clip=doc.animations[0],n=skin.joints.length
  // La pista de formas puede incluir una clave adicional de reposo.
  // El corrector sólo interpola la piel a partir de las pistas óseas.
  const cuerpo=clip.channels.filter(c=>c.target.path!=='weights'&&skin.joints.includes(c.target.node))
  verificar(cuerpo.length,'Sin pistas corporales')
  const reloj=clip.samplers[cuerpo[0].sampler].input,cuadros=doc.accessors[reloj].count
  verificar(n>0&&n<=256&&cuadros>=2&&cuadros<=3001,'Presupuesto de poses')
  const inv=leer(skin.inverseBindMatrices,'MAT4')
  verificar(inv.length===n*16&&cuerpo.every(c=>clip.samplers[c.sampler].input===reloj),'Reloj compartido de reparto')
  const huesos=skin.joints.map((id,k)=>{
    const nodo=doc.nodes[id],padre=skin.joints.findIndex(j=>doc.nodes[j].children?.includes(id))
    const pista=(nombre,tipo)=>{
      const p=clip.channels.find(x=>x.target.node===id&&x.target.path===nombre)
      return p&&leer(clip.samplers[p.sampler].output,tipo)
    }
    const giro=pista('rotation','VEC4'),origen=pista('translation','VEC3')
    verificar(padre<k&&giro?.length===cuadros*4&&(origen?origen.length===cuadros*3:nodo.translation?.length===3)&&
      !nodo.matrix&&!nodo.scale&&!pista('scale','VEC3'),'Transformaciones incompatibles')
    return {nombre:nodo.name,padre,giro,origen,t:nodo.translation,m:new Matrix4(),delta:new Matrix4(),inv:new Matrix4().fromArray(inv,16*k)}
  })
  const q=new Quaternion(),v=new Vector3(),uno=new Vector3(1,1,1)
  function pose(f){
    for(const h of huesos){
      h.m.compose(h.origen?v.fromArray(h.origen,3*f):v.fromArray(h.t),q.fromArray(h.giro,4*f).normalize(),uno)
      if(h.padre>=0)h.m.premultiply(huesos[h.padre].m)
      h.delta.multiplyMatrices(h.m,h.inv)
    }
  }
  return {huesos,cuadros,pose}
}
function longitud(p,i,j){
  const a=3*i,b=3*j,dx=p[a]-p[b],dy=p[a+1]-p[b+1],dz=p[a+2]-p[b+2]
  return Math.sqrt(dx*dx+dy*dy+dz*dz)
}
function area(p,i,j,k){
  i*=3;j*=3;k*=3
  const x=p[i]-p[k],y=p[i+1]-p[k+1],z=p[i+2]-p[k+2],a=p[j]-p[k],b=p[j+1]-p[k+1],c=p[j+2]-p[k+2]
  return Math.hypot(y*c-z*b,z*a-x*c,x*b-y*a)
}
function zonas(huesos){
  return huesos.map(({nombre})=>{
    if(/^(Chest|Spine[12]?|Neck)$/.test(nombre))return 0
    const m=/^(Left|Right)(?:Shoulder|Arm|ForeArm|Hand(?:Thumb|Index|Middle|Ring|Pinky)?[12]?|(?:Front|Hind)(?:Upper|Lower))$/.exec(nombre)
    if(!m)return -1
    return (m[1]==='Left'?1:2)+(nombre.includes('Hind')?2:0)
  })
}
export function soporte34(bytes,report){
  if(!['bipedo','cuadrupedo'].includes(report?.perfil)||report.falloCorporal)return bytes
  const io=abrirGLB(bytes),{doc,leer,atributo}=io,m=doc.meshes?.[0],p=m?.primitives?.[0],a=p?.attributes
  if(!a||m.extras?.soporte34||doc.skins?.length!==1||doc.animations?.length!==1||a.JOINTS_0==null||a.WEIGHTS_0==null||a.JOINTS_1!=null||p.indices==null)return bytes
  const h=report.rig?.height
  if(!Number.isFinite(h)||h<.25||h>5||doc.accessors[a.POSITION].count>220000||doc.accessors[p.indices].count>1200000)return bytes
  const {huesos,cuadros,pose}=esqueleto(doc,leer),lado=zonas(huesos)
  const pos=leer(a.POSITION,'VEC3'),j=leer(a.JOINTS_0,'VEC4',[5121,5123]),w=leer(a.WEIGHTS_0,'VEC4')
  const tri=leer(p.indices,'SCALAR',[5121,5123,5125]),n=pos.length/3
  verificar(j.length===n*4&&j.length===w.length&&tri.length%3===0&&tri.every(v=>v<n),'Malla incompatible')
  const sel=new Int8Array(n),cabecera=new Map(),clave=new Uint32Array(n)
  const miembros=[],bloqueados=new Set()
  for(let i=0;i<n;i++){
    let grupo=0,total=0
    for(let k=4*i;k<4*i+4;k++)if(w[k]>0){
      const z=lado[j[k]]
      if(z===undefined||z<0||(z>0&&grupo>0&&grupo!==z)){grupo=-1;break}
      if(z>0)grupo=z
      total+=w[k]
    }
    const xyz=pos[i*3]+','+pos[i*3+1]+','+pos[i*3+2]
    const c=cabecera.get(xyz)??i
    if(i===c)cabecera.set(xyz,i)
    else for(let k=0;k<4;k++)if(j[4*c+k]!==j[4*i+k]||w[4*c+k]!==w[4*i+k])bloqueados.add(c)
    clave[i]=c
    if(grupo>0&&Math.abs(total-1)<.00001){sel[i]=grupo;miembros.push(i)}
  }
  const minimo=Math.max(.0001,h*.00005),vistas=new Set(),aristas=[]
  for(let k=0;k<tri.length;k++){
    const i=tri[k],u=tri[k%3===2?k-2:k+1]
    if(!sel[i]||sel[i]!==sel[u]||bloqueados.has(clave[i])||bloqueados.has(clave[u]))continue
    const id=Math.min(i,u)*n+Math.max(i,u)
    if(vistas.has(id))continue
    vistas.add(id)
    const l=longitud(pos,i,u)
    if(l>=minimo)aristas.push({i,u,l,pico:0})
  }
  const sum=new Float64Array(pos.length),vec=new Vector3(),otro=new Vector3()
  function deformar(ids,indices,pesos,out){
    for(const i of ids){
      let x=0,y=0,z=0
      for(let k=4*i;k<4*i+4;k++)if(pesos[k]){
        vec.fromArray(pos,3*i).applyMatrix4(huesos[indices[k]].delta)
        x+=vec.x*pesos[k];y+=vec.y*pesos[k];z+=vec.z*pesos[k]
      }
      out[i*3]=x;out[i*3+1]=y;out[i*3+2]=z
    }
  }
  const datos={metodo:'continuidad de piel 1',cuadros,umbral:3.5,aristas:aristas.length,afectadas:0,antes:1,despues:1,cambios:0}
  const terminar=estado=>{
    m.extras??={};m.extras.soporte34={...datos,estado}
    return io.cerrar()
  }
  if((aristas.length+miembros.length)*cuadros>62000000)return terminar('presupuesto excedido')
  for(let f=0;f<cuadros;f++){
    pose(f);deformar(miembros,j,w,sum)
    for(const e of aristas)e.pico=Math.max(e.pico,longitud(sum,e.i,e.u)/e.l)
  }
  const puntos=new Set()
  for(const e of aristas){
    datos.antes=Math.max(datos.antes,e.pico)
    if(e.pico>datos.umbral){puntos.add(clave[e.i]);puntos.add(clave[e.u]);datos.afectadas++}
  }
  datos.despues=datos.antes
  if(!puntos.size)return terminar('sin corrección')
  if(puntos.size>600)return terminar('discontinuidad extensa')
  // La misma interpolación en los dos lados de una costura UV.
  const vecinos=new Map([...puntos].map(i=>[i,new Map()]))
  for(const {i,u,l,pico} of aristas)for(const [x,y] of [[clave[i],clave[u]],[clave[u],clave[i]]]){
    if(puntos.has(x))vecinos.get(x).set(y,Math.max(1,pico*pico)/(l+h*.002))
  }
  const alterados=miembros.filter(i=>puntos.has(clave[i])),contorno=new Set(),caras=[],bordes=[]
  const usados=new Set()
  for(let k=0;k<tri.length;k+=3){
    const t=[tri[k],tri[k+1],tri[k+2]]
    if(!t.some(i=>puntos.has(clave[i])))continue
    const inicial=area(pos,...t)
    if(inicial>minimo*minimo)caras.push([...t,inicial])
    for(let a=0;a<3;a++){
      const i=t[a],u=t[(a+1)%3]
      contorno.add(i)
      const id=Math.min(i,u)*n+Math.max(i,u)
      if(usados.has(id))continue
      usados.add(id)
      const l=longitud(pos,i,u)
      if(l>=minimo)bordes.push([i,u,l])
    }
  }
  // Si el salto está entre palma y dedo, también ensayar la propagación
  // desde la falange hacia el tejido vecino, sin bloquear la articulación.
  const falange=i=>/Hand[A-Z]/.test(huesos[j[i*4]].nombre)
  const asimetrico=alterados.some(falange)&&alterados.some(i=>!falange(i))
  const ajustes=asimetrico?[[.46,true],[.34,true],[.46,false],[.29,false]]:[[.68,false],[.46,false],[.29,false],[.15,false]]
  if(activosExcesivos())return terminar('parche fuera de presupuesto')
  function activosExcesivos(){return (bordes.length+caras.length+contorno.size)*cuadros>6500000}
  const candidatos=ajustes.map(([intensidad,dirigida])=>{
    const ids=j.slice(),pesos=w.slice()
    for(const i of alterados){
      const factor=intensidad*(dirigida&&falange(i)?.12:1)
      const ady=vecinos.get(clave[i]),freq=new Map()
      const total=[...ady.values()].reduce((s,v)=>s+v,0)
      function sumar(u,v){
        for(let k=u*4;k<u*4+4;k++)if(w[k])freq.set(j[k],(freq.get(j[k])??0)+v*w[k])
      }
      sumar(i,1-factor)
      for(const [u,v] of ady)sumar(u,factor*v/total)
      const top=[...freq].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const esc=top.reduce((s,q)=>s+q[1],0)
      for(let k=0;k<4;k++){
        ids[i*4+k]=top[k]?.[0]??0
        pesos[i*4+k]=(top[k]?.[1]??0)/esc
      }
    }
    return {factor:intensidad,dirigida,ids,pesos,pico:1,delta:0,perdidas:0,energia:0}
  })
  const base={pico:1,perdidas:0,energia:0},propuesta=sum.slice(),activos=[...contorno]
  function medir(p,r){
    for(const [i,u,l] of bordes){
      const est=longitud(p,i,u)/l
      r.pico=Math.max(r.pico,est);r.energia+=(est-1)**2
      if(est<.25)r.perdidas++
    }
    for(const [i,u,k,inicial] of caras)if(area(p,i,u,k)<inicial*.17)r.perdidas++
  }
  for(let f=0;f<cuadros;f++){
    pose(f);deformar(activos,j,w,sum);medir(sum,base)
    for(const c of candidatos){
      deformar(activos,c.ids,c.pesos,propuesta);medir(propuesta,c)
      for(const i of alterados)c.delta=Math.max(c.delta,vec.fromArray(sum,3*i).distanceTo(otro.fromArray(propuesta,3*i)))
    }
  }
  datos.opciones=candidatos.map(({factor,dirigida,pico,delta,perdidas,energia})=>({factor,dirigida,pico,delta,perdidas,energia}))
  datos.base=base
  const aptas=candidatos.filter(c=>c.pico<datos.antes*.93&&c.delta<h*.009&&c.perdidas<=base.perdidas&&c.energia<base.energia*.94)
  // Priorizar una reducción de colapsos locales siempre que el pico ya
  // esté bajo el umbral. La dirección del movimiento sigue en las pistas.
  const coste=x=>x.pico+Math.min(1,x.perdidas/Math.max(1,base.perdidas))
  const mejor=aptas.sort((a,b)=>coste(a)-coste(b))[0]
  if(!mejor)return terminar('se conserva el original')
  datos.despues=mejor.pico;datos.factor=mejor.factor;datos.dirigida=mejor.dirigida;datos.cambios=alterados.length
  for(const e of aristas)if(!puntos.has(clave[e.i])&&!puntos.has(clave[e.u]))datos.despues=Math.max(datos.despues,e.pico)
  atributo(mejor.ids,'VEC4',{target:34962,sustituir:a.JOINTS_0})
  atributo(mejor.pesos,'VEC4',{target:34962,sustituir:a.WEIGHTS_0})
  return terminar('corregido')
}
