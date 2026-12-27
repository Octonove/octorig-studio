// SPDX-License-Identifier: MIT
import {abrirGLB} from './face-glb.js'
import {suave} from './face-voice.js'

// Tres grados de libertad por mechón o panel. Integración de la aceleración de la raíz en
// su marco móvil. El límite con el forro es unilateral. La distancia al anclaje es fija.
export function cadena(trayectoria,fps,h,{largo=.22,perdida=4,rigidez=30}={}){
 const L=largo*h/3,dt=1/(fps*6)
 const x=[0,0,0,0],v=x.slice(),serie=[]
 let contactos=0,max=0
 for(let f=0;f<trayectoria.length;f++){
   const anterior=trayectoria[Math.max(f-1,0)],p=trayectoria[f],siguiente=trayectoria[Math.min(f+1,trayectoria.length-1)]
   const ac=d=>f===0||f===trayectoria.length-1?0:(anterior[d]+siguiente[d]-2*p[d])*fps**2
   const viento=Math.min(5,Math.max(-5,ac(2)*.7+ac(0)*.3))
   for(let j=0;j<6;j++){
     const origen=x.slice()
     for(let i=1;i<=3;i++){
       const a=viento-(9.81/largo/h+rigidez)*x[i]+(x[i-1]+(x[i+1]??x[i])-2*x[i])*110
       v[i]=(v[i]+dt*a)*Math.exp(-perdida*dt)
       x[i]+=dt*v[i]
     }
     for(let k=0;k<4;k++)for(let i=1;i<4;i++){
       // En reposo el panel está sobre el forro. Impedir que la inercia lo arrastre al interior.
       if(x[i]<0){x[i]=0;if(!k)contactos++}
       const d=x[i]-x[i-1],ex=d-Math.min(L*.27,Math.max(-L*.27,d))
       x[i]-=i===1?ex:ex*.5
       if(i!==1)x[i-1]+=ex*.5
     }
     for(let i=1;i<4;i++)v[i]=(x[i]-origen[i])/dt
   }
   const y=x.slice(1).reduce((s,w,i)=>s+L-Math.sqrt(Math.max(0,L*L-(w-x[i])**2)),0)
   max=Math.max(max,Math.abs(x[3]))
   serie.push([x[3],y])
 }
 return {serie,contactos,max}
}

// Compresión modal de la deformación. Los vértices repetidos en las costuras comparten campo.
export function tejidos(bytes,r,cues){
 const io=abrirGLB(bytes),{doc,leer}=io,m=doc.meshes[0],p=m.primitives[0],clip=doc.animations[0]
 const canal=clip.channels.find(c=>c.target.path==='weights')
 if(!canal||!r.cara)return {bytes}
 // Datos en la superficie original para el sombreado local. Se excluyen labios y cavidad.
 m.extras.octoluzPiel={h:r.rig.height,animal:r.perfil==='cuadrupedo',
   ojos:r.cara.anatomy.eyes.map(o=>[...o.center,o.width,o.height]),
   boca:r.cara.anatomy.mouths.map(o=>[...o.center,o.width])}
 const h=r.rig.height,W=m.weights.length,a=p.attributes,pos=leer(a.POSITION,'VEC3')
 const t=r.tiempo,cuatro=r.perfil==='cuadrupedo',dob=r.rig.weights?.prendas?.dobladillo||0
 const base=r.movimiento.raiz,campos={Tejido:[],Caida:[],Cabello:[],Respiracion:[]}
 const peso=leer(a.WEIGHTS_0,'VEC4'),hueso=leer(a.JOINTS_0,'VEC4',[5121,5123])
 const cabeza=doc.skins[0].joints.map(id=>doc.nodes[id].name)
 const centro=r.cara.anatomy.eyes[0]?.center??[0,h*.91,0]
 const n=Math.min(pos.length/3,r.cara.gazeLimit??r.integracion.originales)
 const panel=cadena(base,t.fps,h,{}),pelo=cadena(base,t.fps,h,{largo:.095,perdida:6,rigidez:54})
 const fijos=new Set()
 for(const o of m.extras.octoluzOrbits||[])for(let i=0;i<o.count;i++)fijos.add(i+o.first)
 for(let i=0;i<n;i++){
   if(fijos.has(i))continue
   const x=pos[3*i]/h,y=pos[3*i+1]/h,z=pos[3*i+2]/h
   let pecho=0,nuca=0,cadera=0
   for(let j=i*4;j<i*4+4;j++){
     const b=cabeza[hueso[j]]
     if(/^(Spine[12]?|Chest)$/.test(b))pecho+=peso[j]
     if(/^(Head|Neck)$/.test(b))nuca+=peso[j]
     if(/Hips|UpLeg/.test(b))cadera+=peso[j]
   }
   if(!cuatro){
     // La falda se desplaza más en el bajo. Sin falda, limitar la oscilación al contorno de la cintura.
     const largo=dob?suave(.48,dob,y)*suave(dob-.05,dob+.03,y)*.031:
       suave(.39,.46,y)*suave(.56,.48,y)*cadera*.0032
     const g=suave(.19,.12,Math.abs(x))*largo*h
     if(g>1e-6){
       campos.Tejido.push([i,[.14*g,0,-g]])
       campos.Caida.push([i,[0,g*.25,0]])
     }
     const atras=suave(.065,.115,centro[2]/h-z)*suave(.977,.88,y)*suave(.76,.84,y)*nuca
     if(atras>.03)campos.Cabello.push([i,[atras*h*.002,0,-atras*h*.006]])
   }
   const w=pecho*suave(.18,.1,Math.abs(x))
   if(w>.03)campos.Respiracion.push([i,[x*w*h*.014,w*.0008*h,cuatro?0:w*.0017*h]])
 }
 const activos=Object.entries(campos).filter(([,v])=>v.length).slice(0,128-W)
 if(!activos.length)return {bytes}
 for(const [nom,campo] of activos){
   for(const q of m.primitives)q.targets.push({POSITION:io.forma(doc.accessors[q.attributes.POSITION].count,p===q?campo:[])})
   m.weights.push(0);m.extras.targetNames.push(nom)
 }
 const s=clip.samplers[canal.sampler],viejo=leer(s.output,'SCALAR'),M=m.weights.length
 const nuevo=new Float32Array(viejo.length/W*M)
 const rango=x=>Math.min(1,Math.max(0,x))
 for(let i=0;i<viejo.length/W;i++){
    nuevo.set(viejo.subarray(i*W,i*W+W),i*M)
    const j=Math.min(i,base.length-1),[dx,dy]=panel.serie[j]
    const fase=i/t.fps*1.94+(r.animo==='alegre'?.54:0)
    const valores={Tejido:dx/(h*.044),Caida:dy/(h*.008),Cabello:pelo.serie[j][0]/(h*.022),
       Respiracion:.4+.35*Math.sin(fase)+.22*(cues.energy[j]||0)}
    activos.forEach(([nom],k)=>nuevo[i*M+W+k]=rango(valores[nom]))
 }
 doc.animations=[]
 s.output=io.atributo(nuevo,'SCALAR',{sustituir:s.output})
 doc.animations=[clip]
 r.cara.canales=m.extras.targetNames;r.cara.controls=r.cara.canales
 r.secundario={vertices:Object.fromEntries(activos.map(([k,a])=>[k,a.length])),limitePanel:panel.contactos,
    limitePelo:pelo.contactos,amplitudPanel:panel.max,amplitudPelo:pelo.max}
 return {bytes:io.cerrar()}
}
