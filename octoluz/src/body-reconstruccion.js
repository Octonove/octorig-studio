// SPDX-License-Identifier: MIT
// Reconstrucción de pesos en escaneos cerrados. No duplica vértices,
// no corta la textura ni presupone que una mano oculta tenga cinco ramas.
const lados=['Left','Right']
function suave(x,a,b){
  const u=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return u*u*(3-2*u)
}
const distancia=(p,q)=>Math.hypot(...p.map((x,k)=>x-q[k]))
function datos(modelo){
  const {tri,raw}=modelo
  if(!tri?.count||tri.count>1800000)return
  return Uint32Array.from({length:tri.count},(_,i)=>raw.readUIntLE(tri.start+i*tri.stride,tri.size??4))
}

// Sección de la malla en las tres vistas ortogonales. Sólo se consideran
// cuerdas completas con paridad válida. Un hueco nunca aporta un centro.
function cuerda(p,t,eje,v,h,max){
  const j=(eje+1)%3,k=(eje+2)%3,c=[]
  const u=v[j],w=v[k]
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],d=3*t[i+2]
    const x=p[a+j],y=p[b+j],z=p[d+j]
    if(u<Math.min(x,y,z)||u>Math.max(x,y,z))continue
    const l=p[a+k],m=p[b+k],n=p[d+k]
    if(w<Math.min(l,m,n)||w>Math.max(l,m,n))continue
    const det=(y-x)*(n-l)-(z-x)*(m-l)
    if(!det)continue
    const f=((u-x)*(n-l)-(w-l)*(z-x))/det,g=((w-l)*(y-x)-(u-x)*(m-l))/det
    if(f<0||g<0||f+g>1)continue
    c.push((1-f-g)*p[a+eje]+f*p[b+eje]+g*p[d+eje])
  }
  c.sort((a,b)=>a-b)
  const cruces=c.filter((x,i)=>!i||x-c[i-1]>1e-7*h)
  if(cruces.length%2)return
  let mejor
  for(let i=0;i<cruces.length;i+=2){
    const a=cruces[i],b=cruces[i+1]
    const error=Math.max(0,a-v[eje],v[eje]-b)
    if(b-a<h*.012||error>max*h||mejor&&error>=mejor.error)continue
    mejor={a,b,error}
  }
  return mejor
}

export function reconstruirPivotes(p,h,modelo,fit,volumen){
  const resultado={pivotes:[],rechazos:[]}
  const j=Object.fromEntries(fit.joints.map(a=>[a.name,a]))
  const t=datos(modelo)
  if(!t||!p.length){
    resultado.rechazos.push('Sin triángulos suficientes o fuera del límite de inspección')
    return resultado
  }
  function proponer(nombre,objetivo,centrarX=false){
    const anterior=j[nombre].position,v=objetivo.slice()
    const fallo=motivo=>resultado.rechazos.push(nombre+' · '+motivo)
    const corte=cuerda(p,t,2,v,h,.042)
    if(!corte||corte.b-corte.a>.25*h)return fallo('perfil no concluyente')
    v[2]=nombre==='Neck'?Math.min(corte.b-.014*h,Math.max(corte.a+.014*h,v[2])):(corte.a+corte.b)/2
    if(centrarX){
      const ancho=cuerda(p,t,0,v,h,.022)
      if(!ancho||ancho.a*ancho.b<=0||ancho.b-ancho.a>.15*h)return fallo('ramas sin separar')
      v[0]=(ancho.a+ancho.b)/2
    }
    const delta=distancia(v,anterior)/h
    if(delta>.08||delta<.002)return fallo('fuera del margen local')
    const interior=[0,1,2].map(e=>{
      const c=cuerda(p,t,e,v,h,0)
      return c?Math.min(v[e]-c.a,c.b-v[e])/h:0
    })
    if(Math.min(...interior)<.006)return fallo('sin margen en tres vistas')
    resultado.pivotes.push({nombre,anterior,propuesto:v,interior,delta})
    j[nombre].position=v
  }
  if(volumen.fuera.includes('Neck'))proponer('Neck',j.Neck.position)
  // Corregir sólo si se midieron las dos palmas y el ajuste inicial
  // trasladó ambas cadenas hacia el suelo en una postura abierta.
  if(fit.pose!=='A'||fit.manos?.length!==2||
     !lados.every(l=>j[l+'UpLeg'].position[1]<.45*h&&j[l+'Leg'].position[1]<.25*h&&
       Math.abs(j[l+'Hand'].position[0])>.27*h&&j[l+'Arm'].position[1]<.78*h))return resultado
  for(const l of lados){
    const punto=n=>j[l+n].position
    const a=punto('Arm'),w=punto('Hand'),b=punto('UpLeg'),pie=punto('Foot')
    // Proponer el centro bajo la tangente superior del deltoides.
    let cima=0,n=0
    for(let i=0;i<p.length;i+=3)if(Math.abs(p[i]-a[0])<h*.009&&Math.abs(p[i+2]-a[2])<h*.065){
      cima=Math.max(cima,p[i+1]);n++
    }
    if(n>=10&&cima>.80*h&&cima<.88*h){
      proponer(l+'Arm',[a[0]*.91,cima-.033*h,a[2]])
      proponer(l+'ForeArm',punto('Arm').map((x,k)=>x+.5*(w[k]-x)),true)
    }
    const c=j.Hips.position[1]
    proponer(l+'UpLeg',[b[0],c,b[2]])
    proponer(l+'Leg',punto('UpLeg').map((x,k)=>x+.5*(pie[k]-x)),true)
  }
  return resultado
}

// Se requiere un camino medido en ambas mangas por suavizarMangas y
// ausencia de ramas digitales. El campo continuo evita saltos al truncar
// a cuatro influencias. El orden de los huesos en el GLB es irrelevante.
export function reconstruirCosturas(p,h,modelo,fit,{indices,weights,metrics}){
  if(fit.pose!=='vertical'||fit.manos?.length||!lados.every(l=>metrics.mangas?.unidas?.includes(l)))return
  const t=datos(modelo)
  if(!t)return
  const id=Object.fromEntries(fit.joints.map((a,i)=>[a.name,i]))
  const y=n=>fit.joints[id[n]].position[1]/h
  const x=n=>Math.abs(fit.joints[id[n]].position[0])/h
  const hombro=y('LeftArm'),codo=y('LeftForeArm'),mano=y('LeftHand')
  if(!(mano>.40&&mano<.56&&codo>mano+.075&&hombro>codo+.095))return
  // Identificar aristas que cruzan el plano medio. En perneras realmente
  // separadas la mezcla bilateral se limita a la zona de la entrepierna.
  let cruces=0,puente=.42
  for(let i=0;i<t.length;i++){
    const a=3*t[i],b=3*t[i%3===2?i-2:i+1]
    if(p[a]*p[b]<=0){
      puente=Math.min(puente,p[a+1]/h,p[b+1]/h)
      if(p[a+1]<h*.33)cruces++
    }
  }
  const apoyo=cruces>0
  const tronco=['Hips','Spine','Spine1','Spine2','Neck','Head']
  const alturas=[.505,.59,.655,hombro-.015,y('Neck')-.008,y('Head')+.007]
  if(alturas.some((v,i)=>!Number.isFinite(v)||i&&v<=alturas[i-1]))return
  const cadena=(nombres,cotas)=>({ids:nombres.map(n=>id[n]),cotas})
  const torso=cadena(tronco,alturas)
  const piernas=lados.map(l=>cadena(['Foot','Leg','UpLeg'].map(n=>l+n),[.046,.098,.325]))
  const mangas=lados.map(l=>cadena(['Hand','ForeArm','Arm','Shoulder'].map(n=>l+n),[Math.max(.474,mano-.012),mano+.085,codo+.064,hombro+.032]))
  // El límite del tronco sigue la pendiente del hombro. Dejar una
  // banda ancha de transición junto a la prenda y estrecharla al cuello.
  const zonas=lados.map(l=>[Math.max(.074,x(l+'ForeArm')*.62),Math.max(.035,x(l+'Arm')*.55)])
  const punta=lados.map(l=>[id[l+'ToeBase'],fit.joints[id[l+'ToeBase']].position[2]/h])
  let costura=0,ambos=0
  // Las dos columnas aportan dos huesos adyacentes cada una.
  function poner(k,{ids,cotas},y,s,punta){
    let n=1
    while(n<cotas.length-1&&y>cotas[n])n++
    const q=suave(y,punta&&n===2 ? .207 : cotas[n-1],cotas[n])
    indices[k]=ids[n-1];weights[k]=s*(1-q)
    indices[k+1]=ids[n];weights[k+1]=s*q
    if(punta&&y<=cotas[0]){
      const z=p[3*(k>>2)+2]/h
      const u=suave(z,punta[1]-.02,punta[1]+.028)*(1-suave(y,.025,cotas[0]))
      indices[k+1]=punta[0];weights[k+1]=s*u
      weights[k]=s*(1-u)
    }
  }
  const corte=.473
  const altos=fit.joints.map(()=>0)
  const guardarIndices=indices.slice(),guardarPesos=weights.slice()
  for(let i=0;i<p.length/3;i++){
    const k=4*i,u=p[i*3]/h,v=p[i*3+1]/h,l=u>0?0:1
    const alto=suave(v,codo,hombro)
    const limite=zonas[l][0]*(1-alto)+zonas[l][1]*alto
    const banda=Math.min(limite,.084-.05*alto)
    const q=suave(Math.abs(u),limite-banda,limite+banda)*(.67+.33*suave(v,mano,codo))*
      suave(v,.33,Math.max(.49,mano+.018))*(1-suave(v,hombro+.013,hombro+.068))
    if(v<corte){
      // Fijar primero las suelas. El peso lateral debe converger antes
      // de la primera arista que une las dos botas, no después.
      const inicio=Math.max(.002,puente-.125)
      const progreso=Math.min(1,Math.max(0,(v-inicio)/(Math.max(.008,puente)-inicio)))
      const paso=progreso*(1.15-.15*progreso)
      const ql=(1-paso)*(u>0?1:0)+paso*suave(u,-.095,.095)
      if(ql>0&&ql<1)ambos++
      if(v<.33){
        poner(k,piernas[0],v,ql,punta[0])
        poner(k+2,piernas[1],v,1-ql,punta[1])
      }else{
        const pelvis=suave(v,.33,corte)
        indices[k]=piernas[0].ids[2];weights[k]=ql*(1-q)*(1-pelvis)
        indices[k+1]=piernas[1].ids[2];weights[k+1]=(1-ql)*(1-q)*(1-pelvis)
        indices[k+2]=id.Hips;weights[k+2]=pelvis*(1-q)
        indices[k+3]=mangas[l].ids[0];weights[k+3]=q
        if(q>0)costura++
      }
    }else{
      const a=q
      if(a>0&&a<1)costura++
      poner(k,torso,v,1-a)
      poner(k+2,mangas[l],v,a)
    }
    let mayor=k
    for(let d=k+1;d<k+4;d++)if(weights[d]>weights[mayor])mayor=d
    altos[indices[mayor]]++
  }
  const dominantes=lados.map(l=>altos[id[l+'Hand']])
  if(dominantes.some(n=>n<12)){
    indices.set(guardarIndices);weights.set(guardarPesos)
    return {rechazo:'ninguna región dominante de la muñeca en uno o ambos lados',dominantes}
  }
  return {dominantes,puente,metodo:'interpolación continua de mangas, bolsillos y perneras',costura,ambos,cruces,
    falanges:'sin reconstruir por falta de ramas',perneras:apoyo?'mezcla bilateral por contacto en el plano medio':'separadas'}
}
