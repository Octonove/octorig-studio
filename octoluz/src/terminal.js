// SPDX-License-Identifier: MIT
import {observatorio} from './observatorio.js'
import {aerodromo} from './aerodromo.js'
import {norte} from './norte.js'
import {bahia} from './bahia.js'
import {validate,normalized} from './scene.js'

// Terminal costera a la hora azul. Todas las piezas están en el espacio de la cámara.
// Los materiales brillantes del convoy atraviesan la marquesina con el propio tren.
export function escenario(informes,files,voice,plan,local,general=false,mirador=false){
 const {frames,turnos,fps}=plan,objetos=[],keys=[]
 const regata=plan.entorno==='regata',vigilia=plan.entorno==='vigilia',marea=plan.entorno==='marea'
 const cielo=plan.entorno==='observatorio',aire=cielo||plan.entorno==='aerodromo',puerto=regata||marea||vigilia||plan.entorno==='bahia',montana=aire||plan.entorno==='norte'
 const noche='#102437',azul='#124152',cobre='#d28e4b',oro='#ffcb74',luna='#ffedcd',menta='#85ffeb'
 const crear=(o)=>{objetos.push(o);return o.id}
 const pieza=(type,position,params,color,l=0,rotation=[0,0,0],parent)=>{
    const material={color,metalness:color===cobre?.7:.09,roughness:color===cobre?.29:.56,emissive:l?color:'#000000',glow:l}
    return crear({id:'s'+objetos.length,type,position,params,material,rotation,parent})
 }
 const caja=(x,y,z,width,height,depth,c,l=0,parent,rot=0)=>pieza('box',[x,y,z],{width,height,depth},c,l,[0,0,rot],parent)
 const disco=(x,y,z,radius,c,l=0,parent)=>pieza('cylinder',[x,y,z],{radius,height:.044,segments:64},c,l,[90,0,0],parent)
 const pista=(id,channel,frame,value,ease='smooth')=>keys.push({id,channel,frame,value,ease})
 const grupo=(id,position=[0,0,0])=>crear({id,type:'group',position})
 for(const [i,t] of turnos.entries()){
    const r=informes[i]
    crear({id:'pasajero'+t.id,type:'glb',file:files[i],...r.falloCorporal?{}:{clip:'viaje'},position:[t.x,0,t.z]})
    const a=r.movimiento.interaccion
    if(a?.disponible&&a.mano?.length&&a.tipo==='llevar'){
      const id=grupo('farol'+t.id)
      const [x,y,z]=a.mano[a.inicio],base=y-.255
      caja(t.x+x,base/2,t.z+z,.082,base,.082,azul)
      caja(t.x+x,base-.009,t.z+z,.166,.018,.166,cobre)
      caja(0,0,0,.127,.013,.013,cobre,0,id)
      for(const s of [-1,1])caja(.06*s,-.113,0,.009,.222,.013,cobre,0,id)
      for(const dy of [-.09,-.236])pieza('cylinder',[0,dy,0],{radius:.068,height:.036,segments:18},cobre,0,[0,0,0],id)
      const llama=pieza('cylinder',[0,-.165,0],{radius:.051,height:.119,segments:16},oro,2.4,[0,0,0],id)
      if(puerto||aire){
        pista(llama,'scale',0,[.01,.01,.01])
        pista(llama,'scale',t.habla,[.01,.01,.01])
        pista(llama,'scale',t.habla+11,[1,1,1])
      }
      for(let f=0;f<frames;f++){
        const w=a.mano[Math.max(a.inicio,local(t,f))]
        pista(id,'position',f,[w[0]+t.x,w[1],w[2]+t.z],'linear')
      }
    }
 }
 if(cielo)observatorio({caja,disco,pieza,pista,grupo,crear,turnos,frames})
 else if(aire)aerodromo({caja,disco,pieza,pista,grupo,crear,turnos,frames})
 else if(montana)norte({caja,disco,pieza,pista,grupo,crear,turnos,frames})
 else if(puerto)bahia({regata,marea,vigilia,caja,disco,pieza,pista,grupo,crear,turnos,frames})
 else if(mirador){
 // Mirador de montaña. Las barandillas dejan libre la salida del reparto.
 caja(0,-.116,1,16,.23,8,'#1a2c39')
 for(let j=0;j<20;j++)caja(0,-.001,j*.38-2.66,16,.003,.009,'#0c1826')
 for(const s of [-1,1]){
    for(const x of [3.47,3.54])caja(s*x,.0001,1,.022,.002,8,cobre)
    for(const x of [3.61,4.78,5.95,7.12]){
      caja(s*x,.48,-2.14,.065,.96,.072,azul)
      caja(s*x,.94,-2.14,.086,.04,.10,cobre)
      caja(s*x,.81,-2.095,.015,.17,.011,oro,1.7)
    }
    for(const y of [.37,.65,.91])caja(s*5.49,y,-2.14,3.85,y>.85?.047:.018,.056,cobre)
    for(const z of [-1.76,.04,1.84,3.64]){
      const x=3.85*s
      caja(x,.108,z,.16,.22,.16,noche)
      caja(x,.238,z,.148,.061,.148,oro,2.4)
      caja(x,.285,z,.187,.035,.187,cobre)
    }
 }
 for(const z of [-2.32,2.37,2.43])caja(0,.0001,z,7,.002,.023,z<0?oro:cobre,z<0?.45:0)
 caja(0,-2.2,-19,90,.16,39,'#14283d')
 for(let i=0;i<3;i++){
    const perfil=[[-35,-4],[35,-4]]
    for(let k=17;k>=-17;k--){
       const y=(1.68-i*.66)+.85*Math.cos(k*1.6+i)+.68*Math.sin(k*5.12+i*9)+.43*Math.sin(k*7.1)
       perfil.push([k*2,y+Math.abs(k)*.074])
    }
    pieza('extrude',[0,-.3,-24+i*6.2],{profile:perfil,depth:.17},['#415978','#203653','#152c40'][i],.10)
 }
 // Cúpula de cobre y telescopio con volante y lentes concéntricas.
 const torre=(x,z,base,e)=>{
    const y=base+1.54*e
    const cilindro=(dy,r,h,c,l=0)=>pieza('cylinder',[x,y+dy*e,z],{radius:r*e,height:h*e,segments:44},c,l)
    pieza('sphere',[x,y,z],{radius:.985*e,segments:32},'#397584')
    cilindro(-1.4,1.02,2.85,'#193d50')
    for(const j of [0,-.08,-.43,-.51])cilindro(j,1.052,.032,cobre)
    for(let j=0;j<7;j++){
      const a=(j-3)*.365
      pieza('box',[x+Math.sin(a)*e,y-.255*e,z+Math.cos(a)*e],{width:.135*e,height:.213*e,depth:.09*e},oro,.91,[0,57.296*a,0])
    }
    for(const [d,h,r,c] of [[.88,1.2,.181,noche],[1.41,.21,.211,cobre],[1.55,.09,.18,menta]]){
       pieza('cylinder',[x+.714*d*e,y+.7*d*e,z],{radius:r*e,height:h*e,segments:24},c,c===menta?.52:0,[0,0,-45.6])
    }
 }
 torre(-5.32,-5.95,.08,1.28)
 torre(6.6,-10,.20,.91)
 // Perfil cóncavo abierto al cielo, generado por dos arcos que
 // comparten los extremos. La luna no proyecta un disco de sombra.
 const lunar=[]
 for(let i=0;i<=24;i++){
   const a=Math.PI*(.53+i*1.38/24)
   lunar.push([1.13*Math.cos(a),1.13*Math.sin(a)])
 }
 const [a,b]=[lunar.at(-1),lunar[0]]
 for(let i=1;i<23;i++){
   const u=i/23,f=.73*Math.sin(u*Math.PI)
   lunar.push([a[0]*(1-u)+b[0]*u-f,a[1]*(1-u)+b[1]*u-f*.84])
 }
 pieza('extrude',[7.6,4.56,-22],{profile:lunar,depth:.03},luna,1.67)
 for(let j=0;j<63;j++){
    const x=14*Math.sin(j*2.39996),y=1.28+6.6*((j*.41421356+j*j*.108183)%1)
    if((x-7.6)**2+(y-4.56)**2>1.82)disco(x,y,-19.8,.009+.011*(j%3),j%5?luna:menta,1.68)
 }
 // El tiempo de llegada de cada estela se relaciona con el diálogo.
 function estrella(j,centro,alto,vel,origen){
    const id=grupo('estela'+j)
    const pendiente=.215
    for(let k=0;k<6;k++){
       pieza('box',[-.493*k,pendiente*.493*k,0],{width:.50,height:.033-.005*k,depth:.013},k<2?luna:menta,3.2-.5*k,[0,0,-12.13],id)
    }
    pieza('sphere',[.21,-.045,0],{radius:.057,segments:10},luna,4,[0,0,0],id)
    for(const f of [0,frames-1]){
       const x=vel*(f-centro)
       pista(id,'position',f,[origen+x,alto-pendiente*x,-14.5-j*.73],'linear')
    }
 }
 estrella(1,23,3.54,.48,1)
 estrella(2,turnos[1].habla-3,3.67,.43,-1)
 estrella(3,turnos[3].fin+19,3.78,.44,-.8)
 estrella(4,turnos[3].fin+29,4.7,.37,1.5)
 }else{
 // Andén, latón embutido, travesaños y carriles.
 caja(0,-.111,2,26,.22,8,'#202f43')
 for(let j=0;j<12;j++)caja(0,.0001,j*.64-1.6,22,.001,.006,noche)
 for(const x of [-3.6,-3.51,3.51,3.6])caja(x,.0001,2,.028,.002,8,cobre)
 for(const z of [-1.77,-1.62,2.18])caja(0,.001,z,18,.002,.023,z<0?oro:cobre,z<0?.59:0)
 for(const z of [-3,-4.5])caja(0,-.386,z,35,.12,.08,cobre)
 caja(0,-.58,-4,40,.16,4,noche)
 caja(0,-.86,-14,65,.09,18,'#276384',.18)
 // Viaducto de la aproximación y balizas sobre la bahía.
 caja(-3,.055,-6.8,11.8,.14,.56,'#243545')
 for(let k=0;k<4;k++){
   const x=-7.55+k*2.85
   caja(x,-.38,-6.8,.17,.85,.46,azul)
   caja(x,.35,-6.8,.029,.55,.033,cobre)
   disco(x,.632,-6.78,.036,luna,1.1)
 }
 // Luna, cordillera recortada y ventanas del puerto.
 disco(-6.48,2.94,-14,.93,'#ffb379',1.64)
 const perfil=[[-22,-2],[22,-2],[22,1],[9,1.24],[7,1.82],[5.3,1.07],[4.4,1.52],[2.5,.78],[.8,1.12],[-.7,.58],[-2.8,.82],[-3.4,.46],[-6,1.06],[-8,1.73],[-9,1.04],[-11,1.42],[-22,1.23]]
 pieza('extrude',[0,-.36,-11.8],{profile:perfil,depth:.17},'#273c57',.19)
 for(let j=0;j<12;j++){
    const x=(j-6)*.88,k=.51+.29*Math.sin(j*1.35)
    caja(x,k/2-.23,-8,.81,k+.45,1,noche)
    for(let u=0;u<3;u++)caja(x-.236+.216*u,k-.14,-7.48,.073,.112,.045,(j+u)%3===0?menta:oro,.98)
 }
 for(let j=0;j<10;j++)disco(9.2*Math.sin(j*2.39),1.2+3.4*((j*.687)%1),-13.6,.008+.01*(j%3),'#a2f6ff',1.6)
 for(const s of [-1,1]){
    for(const z of [-1.52,2.7]){
      const x=3.87*s
      caja(x,1.67,z,.221,3.34,.194,azul)
      caja(x,1.56,z+.099,.034,2.86,.016,cobre)
      caja(x,.28,z,.36,.56,.37,noche)
      caja(x,.565,z,.39,.042,.38,cobre)
      caja(x*.882,2.84,z,1.43,.123,.16,azul,0,undefined,46*s)
      caja(x*.882,2.84,z+.09,1.43,.023,.023,oro,.6,undefined,46*s)
    }
    for(let i=0;i<11;i++){
      const a=(i+.5)*Math.PI/22
      caja(s*3.86*Math.sin(a),1.18+2.42*Math.cos(a),-1.61,.62,.083,.15,cobre,0,undefined,-s*Math.atan2(2.42*Math.sin(a),3.86*Math.cos(a))*180/Math.PI)
      if(i%2===0)disco(s*3.86*Math.sin(a),1.18+2.42*Math.cos(a),-1.51,.045,luna,2)
    }
    for(const x of [1.27,2.87]){
      caja(s*x,2.98,-.84,.014,1.14,.017,cobre)
      caja(s*x,2.395,-.84,.228,.065,.223,azul)
      pieza('sphere',[s*x,2.26,-.84],{radius:.119,segments:18},luna,2.52)
    }
 }
 caja(0,3.45,-1.34,13,.157,.72,azul)
 caja(0,3.37,-.98,13,.036,.027,cobre)
 const tren=grupo('expreso')
 caja(0,.97,0,16.58,2.42,1.87,'#0c3944',0,tren)
 caja(0,2.24,0,16.6,.127,2.01,cobre,0,tren)
 caja(0,1.409,.936,16.58,1.09,.035,'#c7ab7d',0,tren)
 for(const y of [.265,.63,2.02])caja(0,y,.972,16.6,.044,.024,cobre,0,tren)
 for(let j=0;j<15;j++){
   const x=(j-7)*1.074
   caja(x,1.41,.97,.832,.805,.06,noche,0,tren)
   caja(x,1.41,1.01,.726,.69,.04,j%3?oro:'#ffa365',j%3?.55:.32,tren)
   if(j%3===0)caja(x,1.603,1.037,.726,.026,.016,noche,0,tren)
 }
 for(const s of [-1,1]){
   caja(s*8.33,1.121,.02,.15,1.79,1.84,azul,0,tren)
   disco(s*8.107,.523,1.02,.089,luna,3,tren)
 }
 const llegada=turnos[1].habla+20
 pista(tren,'position',0,[-24,0,-3.91])
 pista(tren,'position',llegada,[-20,0,-3.91])
 pista(tren,'position',turnos[2].habla+7,[.88,0,-3.91])
 // Reloj en el eje. El segundero recorre la duración real de la escena.
 caja(0,3.04,-1.244,.031,.91,.032,cobre)
 for(const [j,c] of [noche,cobre,noche,luna].entries())disco(0,2.45,-1.19+.051*j,.419-.029*j,c,j===3?.48:0)
 for(let j=0;j<12;j++){
    const a=j*Math.PI/6
    caja(.286*Math.sin(a),2.45+.286*Math.cos(a),-1.007,.014,j%3?.041:.067,.014,azul,0,undefined,-j*30)
 }
 caja(-.042,2.515,-.992,.025,.166,.016,noche,0,undefined,33)
 caja(.084,2.531,-.979,.017,.24,.013,noche,0,undefined,-46)
 grupo('segundero',[0,2.45,-.958]);caja(0,.094,0,.009,.248,.01,'#ac3b30',0,'segundero')
 pista('segundero','rotation',0,[0,0,-89],'linear')
 pista('segundero','rotation',frames,[0,0,-89-frames/4],'linear')
 disco(0,2.45,-.94,.027,cobre)
 }
 crear({id:'principal',type:'sun',position:[-2.85,3.83,4.35],intensity:mirador?2.36:2.86,color:aire?'#ffdab8':'#ffe6cc',shadow:true})
 crear({id:'reflejo',type:'sun',position:[3.8,1.8,2.9],intensity:mirador?1.69:1.34,color:'#b0dcff'})
 crear({id:'recorte',type:'sun',position:[2.15,3.03,-3.7],intensity:3.34,color:'#ffbe82'})
 crear({id:'anden',type:'point',position:[0,2.62,.45],intensity:0,color:'#ffe8ab'})
 pista('anden','intensity',turnos[0].habla+3,0)
 pista('anden','intensity',turnos[0].fin-7,1.27)
 if(mirador){
   crear({id:'rebote',type:'sun',position:[.4,-1.2,3.8],intensity:.74,color:'#c9dfef'})
   crear({id:'estelar',type:'sun',position:[-1,4,0],intensity:0,color:'#9adfff'})
   for(const f of [22,turnos[1].habla,turnos.at(-1).fin+27]){
      pista('estelar','intensity',f-12,0)
      pista('estelar','intensity',f,.94)
      pista('estelar','intensity',f+14,0)
   }
 }
 const planos=[]
 function plano(f,p,d,fov){
    planos.push({f,p,d,fov})
    for(const [channel,value] of Object.entries({position:p,target:d,fov}))pista('camera',channel,f,value)
 }
 const abierto=(f,z=0)=>plano(f,[.83-f/frames*1.6,1.34,(montana||mirador||puerto?7.46:6.94)+z],[0,aire?1.61:montana?1.32:puerto?1.25:mirador?1.16:1.073,z+.29],aire?38:35)
 abierto(0)
 if(!general){
   abierto(34,.21)
   for(const [i,t] of turnos.entries()){
     const r=informes[i],q=r.perfil==='cuadrupedo',a=r.cara?.anatomy
     const ojos=a?.eyes||[],boca=a?.mouths[0]
     const raiz=r.movimiento.raiz,rest=raiz[0],P=raiz[48]
     const ojo=ojos.length?ojos[0].center[1]:r.rig.height*.91
     const cy=r.foco?.[1]??(ojo+(boca?.center[1]??ojo-.08))*.5+(P[1]-rest[1])
     const z=t.z+(r.foco?.[2]??(P[2]-rest[2]+(boca?.center[2]??(q?.55:.1))))
     const x=t.x+(r.foco?.[0]??((P[0]-rest[0])*.25+(boca?.center[0]??0)))
     const ang=q?(r.ventanas?.craneo?.giro??0)*(montana?1:.81):0
     const natural=aire&&boca?.evidence?.semantic==='lengua expuesta'
     const caja=r.rig?.cabeza
     const alto=!a&&caja?.max&&caja?.min?Math.min(1.74,Math.max(.84,(caja.max[1]-caja.min[1])*1.85)):q?Math.min(regata?.88:marea?1.12:.93,Math.max(regata?.54:marea?.69:aire?.48:.55,Math.abs(ojo-(boca?.center[1]??ojo))*3.25)):(regata?.451:aire?.443:.51)
     const inicio=i===0?35:t.habla-5
     if(i===0){
        plano(inicio,[x-.64,1.35,z+2.62],[x-.08,1.13,z],33)
        plano(t.habla+(regata?4:14),[x-.45,1.38,z+2.49],[x-.08,1.24,z],31)
     }
     const perfilCorto=(mirador||puerto||montana)&&q&&boca&&ojos.length===2&&boca.width<.55*Math.abs(ojos[0].center[0]-ojos[1].center[0])
     const primerPlano=(f,lado,escala=1)=>plano(f,[x+Math.sin(ang+lado)*2.21,Math.max(.18,cy-alto*.34,cy+(regata&&q?-.23:natural?-.18:montana&&perfilCorto?-.65:perfilCorto?-.21:(mirador||puerto||montana)&&q?-.084:.055)),z+Math.cos(ang+lado)*2.21],[x,cy+(aire&&!q?.025:.01),z],Math.max(9,Math.min(31,2*Math.atan(alto*escala/4.42)*180/Math.PI)))
     const arranque=i?inicio:t.habla+(regata?5:15)
     if((!mirador||i!==1)&&!(puerto&&i===3)&&!(montana&&i===2))primerPlano(arranque,i%2?-.11:.11,1.07)
     // Dejar ver la llegada del expreso, conservando el reloj de la frase.
     if(montana&&i===2){
       plano(arranque,[-1.42,1.66,6.45],[0,cielo?2.16:aire?1.88:1.28,-.48],cielo?46:aire?42:36)
       plano(t.habla+4,[-1.21,1.64,6.42],[0,cielo?2.09:aire?1.83:1.27,-.48],cielo?46:aire?42:36)
       primerPlano(t.habla+5,natural?.27:.06,1.03)
     }else if(puerto&&i===3){
       const objetivo=f=>marea?[.37,.64,-7.16]:[-12+16*f/(frames-1),1.18,-10.9+4*f/(frames-1)]
       plano(arranque,[.68,1.96,.6],objetivo(arranque),marea?24:30)
       plano(t.habla+5,[.82,1.91,.54],objetivo(t.habla+5),marea?23:28)
       primerPlano(t.habla+6,-.08,1.04)
     }else if(mirador&&i===1){
       // El segundo interlocutor descubre el meteoro en un plano amplio.
       plano(arranque,[.49,1.14,6.89],[0,1.45,.34],37)
       plano(t.habla+8,[.42,1.12,6.81],[0,1.45,.34],37)
       primerPlano(t.habla+9,-.08,1.04)
     }else if(!montana&&!mirador&&!puerto&&i===1&&t.fin-t.habla>68){
       const corte=t.fin-48
       primerPlano(corte-1,-.04,1.02)
       plano(corte,[-1.86,1.42,5.86],[0,1.17,.33],37)
       plano(corte+24,[-1.26,1.24,5.55],[0,1.15,.33],37)
       primerPlano(corte+25,.05,1)
     }
     primerPlano(t.fin-2,natural?.145:i%2?.065:-.065,.97)
     if(i<3){
        const f=turnos[i+1].habla-6
        if(f>t.fin-2)primerPlano(f,0,1.02)
     }
   }
   abierto(turnos[3].fin-1,.54)
 }
 abierto(frames-1,1.39)
 return validate({format:'octoluz/1',title:regata?'La última regata · Isla de la Luz':marea?'La boya roja · Punta de Sal':cielo?'El deseo · Observatorio del cabo':aire?'La señal del viento · Correo de altura':montana?'Línea Boreal · El paso del norte':vigilia?'Guardia de noche · La ensenada':puerto?'La última vela · Bahía del Alba':mirador?'Dos deseos · Mirador de las cumbres':'El último tren · Terminal del mar',fps,frames,voice,
    world:{color:regata?'#81c4f2':marea?'#8dc1df':cielo?'#112953':aire?'#756392':montana?'#41597b':vigilia?'#253767':puerto?'#a7aed4':mirador?'#0c254c':'#173560',exposure:puerto?.83:mirador?.86:.96,env:regata?.69:marea?.64:vigilia?.7:puerto?.54:mirador?.71:.64,fog:vigilia?.013:cielo?.009:puerto?.008:mirador?.012:.022,tone:'ACES',bloom:.084},
    camera:{position:planos[0].p,target:planos[0].d,fov:planos[0].fov},keys,objects:objetos.map(normalized)})
}
