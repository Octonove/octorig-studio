// SPDX-License-Identifier: MIT
import {Quaternion,Matrix4,Vector3 as V,Triangle,Box3} from 'three'
import {abrirGLB} from './face-glb.js'

const dedos=['Thumb','Index','Middle','Ring','Pinky']
const fundir=x=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t)}
const eje=(a,p)=>new V().crossVectors(a,p).normalize()
const base=(a,p)=>new Matrix4().makeBasis(eje(a,p),a,p)
// La sección del asa es la misma que la pieza renderizada. Positivo fuera.
export function distanciaAsa(x,y,z){
  const u=Math.abs(x)-.0635,v=Math.abs(y)-.0065,w=Math.abs(z)-.0065
  return Math.hypot(Math.max(0,u),Math.max(0,v),Math.max(0,w))+Math.min(0,Math.max(u,v,w))
}
function medirMano(rig,bytes){
 const {doc,leer}=abrirGLB(bytes),a=doc.meshes[0].primitives[0].attributes
 const pos=leer(a.POSITION,'VEC3'),j=leer(a.JOINTS_0,'VEC4',[5121,5123]),w=leer(a.WEIGHTS_0,'VEC4')
 const huesos=doc.skins[0].joints.map(k=>doc.nodes[k].name)
 const tri=leer(doc.meshes[0].primitives[0].indices,'SCALAR',[5121,5123,5125])
 const seleccion=[],ids=new Map(),caras=[]
 const incluir=i=>{
    if(ids.has(i))return ids.get(i)
    let suma=0,max=0,id
    const links=[]
    for(let k=i*4;k<i*4+4;k++)if(w[k]){
       const n=huesos[j[k]],b=rig.bones[n]
       if(n.startsWith('RightHand')){
          suma+=w[k]
          if(max<w[k]){max=w[k];id=n.slice(9)||'Palma'}
       }
       links.push([b,new V().fromArray(pos,3*i).sub(b.rest),w[k]])
    }
    const n=seleccion.push({links,id,suma})-1
    ids.set(i,n)
    return n
 }
 for(let i=0;i<pos.length/3;i++){
    let suma=0
    for(let k=i*4;k<i*4+4;k++)if(huesos[j[k]].startsWith('RightHand'))suma+=w[k]
    if(suma>.45)incluir(i)
 }
 const n=seleccion.length
 for(let k=0;k<tri.length;k+=3){
    const t=[tri[k],tri[k+1],tri[k+2]]
    if(t.some(i=>ids.has(i)&&ids.get(i)<n))caras.push(t.map(incluir))
 }
 const v=new V()
 return mano=>{
   const puntos=seleccion.map(({links,id})=>{
      const p=new V()
      for(const [b,r,w] of links)p.addScaledVector(v.copy(r).applyQuaternion(b.w).add(b.p),w)
      return {id,p:p.sub(mano.p)}
   })
   const piel=puntos.slice(0,n)
   piel.tri=caras.map(t=>{
     const [a,b,c]=t.map(i=>puntos[i].p)
     return {t:new Triangle(a,b,c),y0:Math.min(a.y,b.y,c.y),y1:Math.max(a.y,b.y,c.y),
        z0:Math.min(a.z,b.z,c.z),z1:Math.max(a.z,b.z,c.z)}
   })
   return piel
 }
}
// Contacto por falange sobre la piel deformada. Fuerza normal efectiva según
// compresión de una capa de 3 mm y límite friccional de Coulomb.
export function crucesAsa(tri,c,margen=0){
 const r=new V(.0635,.0065,.0065).addScalar(margen)
 const caja=new Box3(c.clone().sub(r),c.clone().add(r))
 let k=0
 for(const x of tri){
   if(x.y1<caja.min.y||x.y0>caja.max.y||x.z1<caja.min.z||x.z0>caja.max.z)continue
   if(caja.intersectsTriangle(x.t))k++
 }
 return k
}
export function medirPinza(puntos,c,margen=0){
 const d={},lado={},radio=.003
 let min=Infinity,penetran=0
 for(const {p,id} of puntos){
   const u=distanciaAsa(p.x-c.x,p.y-c.y,p.z-c.z)
   if(u<0)penetran++
   min=Math.min(min,u)
   if(u<(d[id]??Infinity)){
     d[id]=u
     if(id)lado[id]=[p.y-c.y,p.z-c.z]
   }
 }
 const dedosActivos=dedos.filter(n=>[1,2,3].some(k=>d[n+k]<radio))
 const fuerzas=Object.fromEntries(Object.entries(d).filter(([,u])=>u<radio).map(([k,u])=>[k,Math.min(12,(radio-u)*3800)]))
 // Dilucidar si el pulgar cierra por el otro lado del asa. Solo cuentan
 // los contactos de las falanges que comprimen piel, nunca la palma.
 let oposicion=1
 for(const [k,f] of Object.entries(fuerzas))if(f>.5&&k.startsWith('Thumb')){
   const a=lado[k]
   for(const [q,g] of Object.entries(fuerzas))if(g>.5&&/^(Index|Middle|Ring|Pinky)/.test(q)){
      const b=lado[q]
      oposicion=Math.min(oposicion,(a[0]*b[0]+a[1]*b[1])/Math.max(1e-10,Math.hypot(...a)*Math.hypot(...b)))
   }
 }
 return {dedos:dedosActivos,penetran,min,cruces:crucesAsa(puntos.tri??[],c,margen),normal:Object.values(fuerzas).reduce((a,b)=>a+b,0),fuerzas,oposicion}
}
export function prepararPinza(ctx,pose,bytes){
 const {rig,A,planes,fps}=ctx,{arm,along,palm,b}=rig.limbs[1]
 const mano=arm[2],medir=medirMano(rig,bytes)
 const a=new V(0,-.42,.9075).normalize(),p=new V(0,-a.z,a.y)
 let agarre=new Quaternion().setFromRotationMatrix(base(a,p).multiply(base(along,palm).invert()))
 const u=b('HandMiddle1').rest.clone().sub(mano.rest).applyQuaternion(agarre)
 const pinza={fps,masaKg:.9,mu:.68,radio:.003,solucion:null}
 const h=planes[A].hands[1],respaldo={...h}
 const ejes={Thumb:eje(b('HandThumb3').rest.clone().sub(b('HandThumb1').rest),
    b('HandIndex1').rest.clone().sub(mano.rest).addScaledVector(palm,.044)).toArray()}
 if(Math.hypot(...ejes.Thumb)<.8)delete ejes.Thumb
 const cierre=f=>Object.fromEntries(dedos.map((n,i)=>[n,(i?[57+i*2,76+i*2,47]:[28,38,27]).map(v=>v*f[i])]))
 let oponer=new Quaternion()
 const nube=f=>{
   Object.assign(h,{agarre,cerrar:1,ejes,falanges:cierre(f),oponer})
   pose(rig,planes[A])
   return medir(mano)
 }
 const escala=Math.min(1.3,Math.max(.7,u.length()/.092))
 // Estimar la demanda antes de buscar los centros. La auditoría usa la
 // trayectoria final tras la compensación del equilibrio.
 const ruta=planes.slice(A).map(m=>{pose(rig,m);return mano.p.clone()})
 const demanda=Math.max(9.81,...ruta.slice(1,-1).map((x,i)=>ruta[i].clone()
   .add(ruta[i+2]).addScaledVector(x,-2).multiplyScalar(fps*fps).add(new V(0,9.81,0)).length()))
 const meta=Math.max(26,demanda*pinza.masaKg/pinza.mu*1.14)
 pinza.objetivoNormal=meta
 let mejor,explorar=true,prioridad=false
 const candidatos=new Map()
 function probar(f,puntos,centro,preferido){
   const lectura=medirPinza(puntos,centro,.00022)
   if(!Number.isFinite(lectura.min))return
   const coste=1000*lectura.cruces+100*lectura.penetran+5000*Math.max(0,.00048-lectura.min)+
     950*Math.max(0,lectura.min-.0009)+
     1.65*(5-lectura.dedos.length)+1.4*Math.max(0,meta-lectura.normal)+28*Math.max(0,2-lectura.dedos.length)+
     34*centro.distanceTo(preferido)+.12*f.reduce((s,x)=>s+Math.abs(1-x),0)+
     10*Math.max(0,lectura.oposicion+.6)+12*Math.max(0,16.5-lectura.normal)+
     .68*oponer.angleTo(new Quaternion())+(prioridad&&lectura.oposicion>-.25?23:0)
   const actual={coste,f,centro,lectura,orientacion:agarre.toArray(),pulgar:oponer.toArray()}
   if(!mejor||coste<mejor.coste)mejor=actual
   if(explorar&&!lectura.cruces&&!lectura.penetran&&lectura.dedos.some(n=>n!=='Thumb')){
     const key=[Math.round(centro.y/.009),Math.round(centro.z/.009),Math.round(5*f[1])].join(',')
     const fuerza=Object.entries(lectura.fuerzas).reduce((s,[id,w])=>s+(/^(Index|Middle|Ring|Pinky)/.test(id)?w:0),0)
     const interes=fuerza-130*centro.distanceTo(preferido)
     if(interes>(candidatos.get(key)?.interes??0))candidatos.set(key,{...actual,interes})
   }
 }
 const preferido=u.clone().addScaledVector(p,.026*escala).addScaledVector(a,-.009*escala)
 for(const t of [.72,.88,1.02,.58]){
   const f=[t,t,t,t,t],puntos=nube(f)
   for(let j=-11;j<=11;j++)for(let k=-7;k<=15;k++){
     probar(f,puntos,preferido.clone().addScaledVector(a,j*.004).addScaledVector(p,k*.003),preferido)
   }
 }
 if(!mejor){Object.assign(h,respaldo);delete h.agarre;delete h.falanges;return null}
 // Una pinza paralela al asa puede descargar el anular. Inclinar la
 // muñeca y recentrar el asa en el nuevo plano de las falanges.
 if(mejor.lectura.normal<meta||mejor.lectura.dedos.length<3||mejor.lectura.cruces){
   const ref=agarre.clone(),inicial=mejor
   for(const ejeGiro of [p,a])for(const ang of [-.24,.24,-.12,.12,-.054,.054]){
     const giro=new Quaternion().setFromAxisAngle(ejeGiro,ang)
     agarre=giro.clone().multiply(ref)
     for(const f of [inicial.f,[.72,.72,.72,.72,.72],[.92,.92,.92,.92,.92]]){
       const puntos=nube(f),c=inicial.centro.clone().applyQuaternion(giro)
       for(let j=-5;j<=5;j++)for(let k=-5;k<=5;k++)
         probar(f,puntos,c.clone().add(new V(0,j*.0013,k*.0013)),preferido)
     }
   }
   agarre=new Quaternion().fromArray(mejor.orientacion)
 }
 // Oposición de la articulación carpometacarpiana. Orientar la falange
 // distal al lado opuesto de la sección respecto del dedo que carga.
 explorar=false
 if(mejor.lectura.oposicion>-.50||mejor.lectura.normal<meta){
   prioridad=true
   if(mejor.lectura.oposicion>-.25)mejor.coste+=23
   function oponerEn(centros,amplio=false){
     for(const c of centros){
       agarre=new Quaternion().fromArray(c.orientacion)
       oponer=new Quaternion()
       const superficie=nube(c.f)
       let distancia=Infinity,normal
       for(const {id,p} of superficie)if(/^(Index|Middle|Ring|Pinky)/.test(id)){
         const d=p.clone().sub(c.centro),r=distanciaAsa(d.x,d.y,d.z)
         if(r<distancia){distancia=r;normal=d.setX(0).normalize()}
       }
       if(!normal)continue
       const objetivo=c.centro.clone().addScaledVector(normal,-.015)
       const raiz=b('HandThumb1').p.clone().sub(mano.p)
       objetivo.x=Math.max(-.043,Math.min(.043,raiz.x))
       for(const t of (amplio?[.04,.38,.72]:[.18,.52,.86])){
         const f=c.f.slice();f[0]=t
         oponer=new Quaternion()
         nube(f)
         const origen=b('HandThumb3').p.clone().sub(b('HandThumb1').p)
         const vuelta=agarre.clone().invert()
         const q=new Quaternion().setFromUnitVectors(origen.applyQuaternion(vuelta).normalize(),
           objetivo.clone().sub(raiz).applyQuaternion(vuelta).normalize())
         const maxFraccion=.94/Math.max(.001,q.angleTo(new Quaternion()))
         for(const relativa of (amplio?[.68,.82,.92,1,1.12,1.34]:[.42,.58,.78,.93,1.08,1.25])){
           oponer=new Quaternion().slerp(q,Math.min(relativa,maxFraccion))
           const puntos=nube(f)
           const malla=amplio?[-.0005,0,.0005]:[-.001,-.00035,0,.00035,.001]
           for(const dy of malla)for(const dz of malla)
             probar(f,puntos,c.centro.clone().add(new V(0,dy,dz)),preferido)
           if(relativa>=maxFraccion)break
         }
       }
     }
   }
   oponerEn([...candidatos.values()].sort((a,b)=>b.interes-a.interes).slice(0,24))
   // La base del pulgar puede tapar el espacio de pinza en reposo. Generar
   // destinos a partir de las falanges largas y comprobar la piel completa
   // únicamente tras oponer el pulgar. Ninguna propuesta preliminar participa
   // en la clasificación final sin pasar la medida de triángulos completa.
   if(mejor.lectura.oposicion>-.25||mejor.lectura.normal<15){
     const alternos=new Map()
     const baseMano=new Quaternion().setFromRotationMatrix(base(a,p).multiply(base(along,palm).invert()))
     for(const ang of [0,-.18,.18])for(const t of [.58,.72,.86,1.01]){
       agarre=new Quaternion().setFromAxisAngle(a,ang).multiply(baseMano)
       oponer=new Quaternion()
       const f=[.25,t,t,t,t],puntos=nube(f).filter(({id})=>id&&!id.startsWith('Thumb'))
       const raiz=b('HandThumb1').p.clone().sub(mano.p)
       const largo=b('HandThumb3').p.distanceTo(b('HandThumb1').p)
       for(let j=-9;j<=6;j++)for(let k=-4;k<=8;k++){
         const centro=preferido.clone().addScaledVector(a,j*.0037).addScaledVector(p,k*.0031)
         const distancia=Math.hypot(centro.y-raiz.y,centro.z-raiz.z)
         if(distancia>largo+.033)continue
         const lectura=medirPinza(puntos,centro)
         if(lectura.min<-.0002||!lectura.dedos.length)continue
         const interes=lectura.normal-120*Math.abs(distancia-largo)
         const clave=[Math.round(centro.y/.004),Math.round(centro.z/.004),ang,t].join(',')
         if(interes>(alternos.get(clave)?.interes??0))alternos.set(clave,{centro,f,interes,orientacion:agarre.toArray()})
       }
     }
     oponerEn([...alternos.values()].sort((a,b)=>b.interes-a.interes).slice(0,32),true)
   }
   if(mejor.lectura.oposicion>-.25||mejor.lectura.normal<15){
     // En manos con falanges unidas los contactos más fuertes pueden
     // quedar en el dorso. Buscar también un hueco interior alcanzable
     // entre el pulgar distal y los dedos largos parcialmente extendidos.
     const origen=new Quaternion().setFromRotationMatrix(base(a,p).multiply(base(along,palm).invert()))
     const destinos=[]
     for(const giro of [0,-.17,.17])for(const flexion of [.24,.36,.48,.6,.77,.94]){
       agarre=new Quaternion().setFromAxisAngle(p,giro).multiply(origen)
       oponer=new Quaternion()
       const f=[.18,flexion,flexion,flexion,flexion]
       const superficie=nube(f).filter(({id})=>!id?.startsWith('Thumb'))
       const basePulgar=b('HandThumb1').p.clone().sub(mano.p)
       const radio=b('HandThumb3').p.distanceTo(b('HandThumb1').p)+.015
       const opciones=[]
       for(let j=-13;j<=10;j++)for(let k=-6;k<=12;k++){
         const centro=preferido.clone().addScaledVector(a,j*.0037).addScaledVector(p,k*.0031)
         const lectura=medirPinza(superficie,centro)
         if(lectura.min<.00012||!lectura.dedos.length)continue
         let mejorDist=Infinity,normal
         for(const {p,id} of superficie)if(id&&id!=='Palma'){
           const u=distanciaAsa(p.x-centro.x,p.y-centro.y,p.z-centro.z)
           if(u<mejorDist){mejorDist=u;normal=p.clone().sub(centro).setX(0).normalize()}
         }
         if(!normal)continue
         const alcance=centro.clone().addScaledVector(normal,-.016).sub(basePulgar)
         const distancia=Math.hypot(alcance.y,alcance.z)
         if(distancia>radio+.006)continue
         const interes=lectura.normal-170*Math.abs(distancia-radio)
         opciones.push({centro,f,normal,interes,orientacion:agarre.toArray()})
       }
       destinos.push(...opciones.sort((a,b)=>b.interes-a.interes).slice(0,5))
     }
     for(const c of destinos){
       agarre=new Quaternion().fromArray(c.orientacion)
       for(const t of [.03,.42,.81]){
         const f=c.f.slice();f[0]=t
         oponer=new Quaternion()
         const piel=nube(f).filter(({id})=>id==='Thumb3')
         if(!piel.length)continue
         const raiz=b('HandThumb1').p.clone().sub(mano.p)
         const vuelta=agarre.clone().invert()
         const origen=piel.reduce((v,r)=>v.add(r.p),new V()).divideScalar(piel.length).sub(raiz)
         for(const lateral of [-.034,-.012,.013]){
           const objetivo=c.centro.clone().addScaledVector(c.normal,-.016)
           objetivo.x=Math.max(-.05,Math.min(.05,raiz.x+lateral))
           const q=new Quaternion().setFromUnitVectors(origen.clone().applyQuaternion(vuelta).normalize(),
              objetivo.sub(raiz).applyQuaternion(vuelta).normalize())
           const max=.94/Math.max(.001,q.angleTo(new Quaternion()))
           for(const w of [.71,.9,1,1.13]){
             oponer=new Quaternion().slerp(q,Math.min(w,max))
             const puntos=nube(f)
             for(const dy of [-.0006,0,.0006])for(const dz of [-.0006,0,.0006])
               probar(f,puntos,c.centro.clone().add(new V(0,dy,dz)),preferido)
             if(w>=max)break
           }
         }
       }
     }
   }
   agarre=new Quaternion().fromArray(mejor.orientacion)
   oponer=new Quaternion().fromArray(mejor.pulgar)
 }
 for(const paso of [.002,.00065,.00025]){
   for(let i=0;i<5;i++){
     const origen=mejor
     for(const delta of [-.16,-.08,.08,.16]){
       const f=origen.f.slice();f[i]=Math.max(.44,Math.min(1.11,f[i]+delta))
       probar(f,nube(f),origen.centro,preferido)
     }
   }
   const {f,centro}=mejor,puntos=nube(f)
   for(let i=-1;i<=1;i++)for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++)
     probar(f,puntos,centro.clone().add(new V(i*paso,j*paso,k*paso)),preferido)
 }
 pinza.solucion={...mejor,centro:mejor.centro.toArray()}
 const angulos=cierre(mejor.f)
 for(const [i,m] of planes.entries()){
   const t=(i-A)/fps,g=m.hands[1],peso=fundir((t+.79)/.69)
   if(!peso)continue
   const flex=fundir((t+.38)/.36)
   Object.assign(g,{agarre,cerrar:peso,ejes,oponer:new Quaternion().slerp(oponer,flex),falanges:Object.fromEntries(dedos.map((n,j)=>{
     const origen=(j?[67,84,48]:[31,46,29]).map(x=>x*Math.min(1,g.curl*(.9+j*.05)))
     return [n,origen.map((x,k)=>x*(1-peso)+peso*angulos[n][k]*(.06+.94*flex))]
   }))})
 }
 rig.pinza={medir,centro:mejor.centro}
 return {...pinza,muestras:[]}
}
// Interpolar las rotaciones locales tal y como se reproducen en glTF.
// El asa interpola linealmente su posición en el espacio de la escena,
// mientras el extremo de la cadena describe una curva entre las claves.
export function reservarHolgura({rig,planes},pose,interaccion){
 const {inicio,fin,pinza}=interaccion
 if(!pinza||!rig.pinza||fin<=inicio)return
 const {medir,centro}=rig.pinza,mano=rig.limbs[1].arm[2]
 const origen=centro.clone(),huesos=[...rig.joints.values()]
 const hijos=new Map(huesos.map(j=>[j,[]]))
 for(const j of huesos)if(j.parent)hijos.get(j.parent).push(j)
 const orden=[]
 function visitar(j){orden.push(j);for(const h of hijos.get(j))visitar(h)}
 visitar(rig.bones.Hips)
 function captura(i){
   pose(rig,planes[i])
   return {p:rig.bones.Hips.p.clone(),q:orden.map(j=>j.q.clone()),mano:mano.p.clone()}
 }
 const claves=planes.slice(inicio,fin+1).map((_,i)=>captura(i+inicio))
 function piel(i,t){
   const a=claves[i],b=claves[i+1]||a
   for(const [k,j] of orden.entries()){
     j.q.copy(a.q[k]).slerp(b.q[k],t)
     if(j.parent){
       j.w.copy(j.parent.w).multiply(j.q).normalize()
       j.p.copy(j.offset).applyQuaternion(j.parent.w).add(j.parent.p)
     }else{
       j.w.copy(j.q)
       j.p.copy(a.p).lerp(b.p,t)
     }
   }
   return medir({p:a.mano.clone().lerp(b.mano,t)})
 }
 const criticas=[]
 const muestras=(fin-inicio)*4+1
 const medirEn=k=>piel(Math.floor(k/4),(k%4)/4)
 const cruce=(pts,c)=>crucesAsa(pts.tri,c,.000035)>0
 let fallos=0
 for(let k=0;k<muestras;k++){
   const puntos=medirEn(k)
   if(cruce(puntos,origen)){
     fallos++
     if(criticas.length<6)criticas.push(puntos)
   }
 }
 const resultado={muestras,antes:fallos,despues:fallos,desplazamientoMM:0}
 pinza.barrido=resultado
 if(!fallos)return
 const apoyo=medirEn(0)
 let pico=9.81
 for(let i=1;i<claves.length-1;i++){
   const a=claves[i-1].mano.clone().add(claves[i+1].mano).addScaledVector(claves[i].mano,-2)
   a.multiplyScalar(pinza.fps**2);a.y+=9.81
   pico=Math.max(pico,a.length())
 }
 const candidatos=[]
 // Si el primer plano no contiene un centro de agarre estable, sondear
 // secciones contiguas del asa antes de descartar la pinza.
 for(const x of [0,-.00075,.00075,-.0015,.0015]){
 if(x&&candidatos.length>=6)break
 const paso=x?.000095:.00005
 for(let j=-8;j<=8;j++)for(let k=-8;k<=8;k++){
   const c=origen.clone().add(new V(x,paso*j,paso*k))
   if(criticas.some(p=>cruce(p,c)))continue
   const l=medirPinza(apoyo,c,.000035)
   if(l.dedos.length<2||l.oposicion>-.25||l.normal*pinza.mu<pico*pinza.masaKg||l.cruces||l.penetran)continue
   candidatos.push({c,l,coste:c.distanceTo(origen)/.00005-.5*l.normal})
 }
 }
 for(const {c,l} of candidatos.sort((a,b)=>a.coste-b.coste).slice(0,6)){
   if(criticas.some(p=>cruce(p,c)))continue
   let valido=true
   for(let k=0;k<muestras;k++){
     const puntos=medirEn(k)
     if(cruce(puntos,c)){valido=false;criticas.push(puntos);break}
     if(k%4===0){
       const m=medirPinza(puntos,c)
       if(m.dedos.length<2||m.oposicion>-.25||m.normal*pinza.mu<pico*pinza.masaKg||m.penetran){
         valido=false;break
       }
     }
   }
   if(!valido)continue
   centro.copy(c)
   pinza.solucion.centro=c.toArray()
   pinza.solucion.lectura=l
   resultado.despues=0;resultado.desplazamientoMM=1000*c.distanceTo(origen)
   break
 }
}

export function auditarPinza(datos,rig,f){
 const {pinza:a,inicio,fin}=datos
 if(!a||f<inicio)return
 const mano=rig.limbs[1].arm[2]
 const l=medirPinza(rig.pinza.medir(mano),rig.pinza.centro)
 a.muestras.push({f,...l})
 if(f!==fin)return
 const serie=a.muestras,fallos=[]
 let pico=0
 for(const m of serie){
   const i=m.f
   const aceleracion=datos.mano[i].map((x,k)=>i===inicio||i===fin?0:
      (datos.mano[i+1][k]-2*x+datos.mano[i-1][k])*a.fps**2)
   aceleracion[1]+=9.81
   m.necesaria=a.masaKg*Math.hypot(...aceleracion)
   m.disponible=a.mu*m.normal
   pico=Math.max(pico,m.necesaria)
   if(m.disponible<m.necesaria||m.penetran||m.cruces||m.dedos.length<2||m.oposicion>-.25)fallos.push(i)
 }
 a.resumen={picoN:pico,fallos,viable:!fallos.length&&!a.barrido?.despues,cruces:serie.filter(m=>m.cruces).length,penetracion:serie.filter(m=>m.penetran).length,
  minDedos:Math.min(...serie.map(m=>m.dedos.length)),sinFriccion:serie.filter(m=>m.necesaria>m.disponible).length,
  oposicion:serie.every(m=>m.oposicion<=-.25),sinOposicion:serie.filter(m=>m.oposicion>-.25).length}
}
