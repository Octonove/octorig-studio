// SPDX-License-Identifier: MIT
import {volumenesOculares,apoyoDePupila} from './eye-volumen.js'
import {project} from './face-view.js'

// En un ojo lateral el detector de la órbita puede centrarse en la ceja
// oscura. Buscar, solo en una vecindad limitada, una isla clara compacta
// rodeada de pigmento oscuro. La posición Z procede de la malla, no del color.
export function centroIris(plano,o){
 const {rgb,z,point,px,cols:n}=plano
 const h=n/2,escala=o.width*px
 const luz=i=>rgb[3*i]*.21+rgb[3*i+1]*.72+rgb[3*i+2]*.07
 const valido=i=>Number.isFinite(z[i])&&Math.abs(z[i]-o.center[2])<o.width*.46
 const res=[]
 for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=y*n+x,l=luz(i)
   if(l<62||!valido(i)||Math.hypot(x-h,y-h)>.75*escala)continue
   let oscuros=0,brillo=0
   for(let j=0;j<20;j++){
     const a=j*Math.PI/10,r=escala*.41
     const k=Math.round(y+r*Math.sin(a))*n+Math.round(x+r*Math.cos(a))
     if(valido(k)&&luz(k)<l*.5){oscuros++;brillo+=l-luz(k)}
   }
   if(oscuros>=12)res.push({x,y,v:brillo})
 }
 if(res.length<.012*escala**2||res.length>.29*escala**2)return
 const suma=res.reduce((s,p)=>s+p.v,0),media=k=>res.reduce((s,p)=>s+p[k]*p.v,0)/suma
 const x=media('x'),y=media('y'),d=Math.hypot(x-h,y-h)/escala
 const radio=Math.sqrt(res.reduce((s,p)=>s+p.v*((p.x-x)**2+(p.y-y)**2),0)/suma)/escala
 if(d<.09||d>.62||radio<.10||radio>.31||!valido(Math.round(y)*n+Math.round(x)))return
 return {center:point(x,y),desplazamiento:d,muestras:res.length,radio}
}

// La abertura del ojo es una zona clara, el iris, cerrada por un borde oscuro.
// Si el centro de partida ya cae en una, manda ella: el pelo blanco de debajo
// del ojo brilla más que el iris y atraería la búsqueda de centroIris.
export function aberturaOcular({rgb,z,point,px,cols:n},o){
 const h=n/2,escala=o.width*px
 const luz=i=>rgb[3*i]*.21+rgb[3*i+1]*.72+rgb[3*i+2]*.07
 const valido=i=>Number.isFinite(z[i])&&Math.abs(z[i]-o.center[2])<o.width*.46
 const lejos=i=>Math.hypot(i%n-h,(i/n|0)-h)/escala
 const claros=[]
 for(let i=0;i<n*n;i++)if(lejos(i)<.2&&valido(i)&&luz(i)>=62)claros.push(i)
 if(claros.length<9)return
 const iris=claros.map(luz).sort((a,b)=>a-b)[claros.length>>1]
 for(const corte of [.4,.5,.6]){
   const zona=new Set(claros.filter(i=>luz(i)>=corte*iris))
   let cerrada=true
   for(const i of zona){
     if(lejos(i)>.62||!valido(i)){cerrada=false;break}
     for(const k of [i-1,i+1,i-n,i+n])if(luz(k)>=corte*iris)zona.add(k)
   }
   if(!cerrada||zona.size<.08*escala**2)continue
   // Los extremos sin el 3 % exterior dan el centro aunque la pupila toque el borde.
   const [x,y,ancho,alto]=[i=>i%n,i=>i/n|0].map(f=>[...zona].map(f).sort((a,b)=>a-b))
     .map(v=>[v[Math.floor(.03*v.length)],v[Math.ceil(.97*v.length)-1]])
     .reduce((s,[a,b],k)=>{s[k]=(a+b)/2;s[k+2]=b-a+1;return s},[])
   if(ancho<alto*.7||ancho>alto*3.2||!valido(Math.round(y)*n+Math.round(x)))return
   return {center:point(x,y),ancho:ancho/px,alto:alto/px,desplazamiento:Math.hypot(x-h,y-h)/escala}
 }
}

export function ajustarSuperficies(datos,tri,map,ojos,bocas,{rescate=false}={}){
 const geo={pos:datos.POSITION.a,tri,uv:datos.TEXCOORD_0.a,map}
 const ventana=o=>project(geo,{cx:o.center[0],top:o.center[1]+1.25*o.width,span:2.5*o.width,cols:96,rows:96})
 const cambios=[]
 let volumenes
 for(const [j,o] of ojos.entries()){
   if(o.covered||o.evidence?.semantic!=='órbita en varias vistas')continue
   const plano=ventana(o),abertura=aberturaOcular(plano,o)
   if(abertura){
     cambios.push({ojo:j+1,tipo:'abertura visible',origen:o.center,...abertura})
     o.center=abertura.center
     continue
   }
   const propuesta=centroIris(plano,o)
   if(!propuesta)continue
   if(rescate){
     volumenes??=volumenesOculares(geo.pos,tri)
     const apoyo=apoyoDePupila(geo.pos,tri,volumenes,o)
     if(apoyo){
       cambios.push({ojo:j+1,tipo:'pupila sobre globo visible',center:[...o.center],alternativa:propuesta.center,apoyo})
       o.evidence.volumenVisible=apoyo.visibles
       continue
     }
   }
   const ancho=o.width*Math.max(1,Math.min(1.45,propuesta.radio*7.3))
   cambios.push({ojo:j+1,origen:o.center,...propuesta,ancho})
   o.center=propuesta.center
   o.evidence.irisFotometrico=true
   o.height*=ancho/o.width;o.width=ancho
 }
 if(ojos.length===2){
   const separacion=Math.abs(ojos[1].center[0]-ojos[0].center[0])
   for(const [j,m] of bocas.entries()){
     if(m.kind!=='lips'||m.evidence?.semantic!=='borde maxilar'||m.width>=.46*separacion)continue
     // En labios que miran hacia abajo, medir el apoyo en la misma
     // superficie que el centro. Un mapa frontal corta contra la nariz.
     if(m.evidence.meridianos>=6&&m.evidence.inclinacion>.62&&m.width<.38*separacion){
       const w=m.width,[cx,cy,cz]=m.center
       const bandas=Array.from({length:18},()=>[false,false])
       const p=geo.pos
       for(let i=0;i<p.length;i+=3){
         const x=(p[i]-cx)/w,y=(p[i+1]-cy)/w,z=(p[i+2]-cz)/w
         if(Math.abs(x)>1.1||Math.abs(y)>.31||Math.abs(z)>.49)continue
         const b=Math.floor(Math.abs(x)*15)
         if(b<bandas.length)bandas[b][x>0?1:0]=true
       }
       // Una arista de una malla poco densa puede atravesar varias bandas.
       for(let k=0;k<tri.length;k+=3)for(let l=0;l<3;l++){
          const a=3*tri[k+l],b=3*tri[k+(l+1)%3]
          if(Math.abs(p[a]-cx)>1.65*w||Math.abs(p[a+1]-cy)>.79*w||Math.abs(p[a+2]-cz)>.91*w)continue
          if(Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2])>.94*w)continue
          for(let t=0;t<=1;t+=.0625){
            const x=((1-t)*p[a]+t*p[b]-cx)/w,y=((1-t)*p[a+1]+t*p[b+1]-cy)/w,z=((1-t)*p[a+2]+t*p[b+2]-cz)/w
            const f=Math.floor(Math.abs(x)*15)
            if(f<bandas.length&&Math.abs(y)<.21&&Math.abs(z)<.41)bandas[f][x>0?1:0]=true
          }
       }
       const limite=bandas.findIndex((b,i)=>i>=6&&!b.every(Boolean))
       const ancho=Math.min(w*1.28,separacion*.48,w*(limite<0?18:limite)*1.8/15)
       if(ancho>w*1.1){
          m.height*=ancho/w;m.width=ancho
          cambios.push({boca:j+1,anterior:w,ancho,tipo:'soporte inferior bilateral'})
          continue
       }
     }
     const plano=ventana(m)
     const {z,px}=plano
     if(m.width<.4*separacion){
       // Ajustar sobre un semiancho continuo en los dos lados. Un hocico
       // inclinado puede hacer desaparecer una esquina del corte recto.
       let mejor
       for(let dy=-2;dy<=(m.evidence?.contraste<14?5:2);dy++)for(let dx=-6;dx<=6;dx++){
          const x=48+dx,y=48-dy,h=z[y*96+x],amplitud=Math.min(.59*separacion,1.97*m.width)
          if(!Number.isFinite(h)||Math.abs(h-m.center[2])>.25*m.width)continue
          let r=0
          for(let j=1;j<=amplitud*px/2;j++){
            const permiso=.248*amplitud
            if(![-j,j].every(a=>[-1,0,1].every(b=>Math.abs(z[(y+b)*96+x+a]-h)<permiso)))break
            r=j
          }
          const valor=r-.28*Math.abs(dx)-.42*Math.abs(dy)
          if(!mejor||valor>mejor.valor)mejor={valor,x,y,r}
       }
       if(mejor&&mejor.r>m.width*px*.64){
         const ancho=mejor.r*2/px
         cambios.push({boca:j+1,anterior:m.width,ancho,centroAnterior:[...m.center],tipo:'apoyo maxilar'})
         m.center=plano.point(mejor.x,mejor.y)
         m.height*=ancho/m.width
         m.width=ancho
         continue
       }
     }
     // Continuidad visible de la línea maxilar y de ambas orillas.
     let radio=.50
     // Cuando hay un morro prominente comprobar la costura desde el plano
     // tangente en vez de contar la propia nariz como borde del labio.
     const profundidad=z[48*96+48]
     if(!Number.isFinite(profundidad)||Math.abs(profundidad-m.center[2])>.44*m.width)continue
     for(let r=.52;r<=.85;r+=.025){
       const dx=Math.round(r*px*m.width)
       // Medir la profundidad relativa al ancho que tendría el corte,
       // con soporte simultáneo de ambas comisuras y de las orillas.
       const longitud=Math.min(2*r*m.width,.57*separacion)
       const ok=[-dx,dx].every(x=>[-1,0,1].every(y=>Math.abs(z[(48+y)*96+48+x]-profundidad)<.31*longitud))
       if(!ok)break
       radio=r
     }
     if(radio<=.54)continue
     const ancho=Math.min(2*radio*m.width,.57*separacion)
     cambios.push({boca:j+1,anterior:m.width,ancho})
     m.height*=ancho/m.width;m.width=ancho
   }
 }
 return cambios
}

// Invertir el giro de la cabeza sobre el vector entre el punto de partida
// y la propuesta evita duplicar el origen del marco.
export function restituirCentros(origen,local,ajustada){
 const rad=origen.audit?.giro||0,c=Math.cos(rad),s=Math.sin(rad)
 for(const clave of ['eyes','mouths'])for(const [i,p] of ajustada[clave].entries()){
   const [x,y,z]=p.center.map((v,k)=>v-local[clave][i].center[k])
   const delta=[x*c+z*s,y,z*c-x*s]
   p.center=origen[clave][i].center.map((v,k)=>v+delta[k])
 }
 return ajustada
}
