// SPDX-License-Identifier: MIT
// Compuerta de geometría global previa a la localización. El procedimiento
// observa el volumen completo en reposo, sin conocer el material ni la lista
// de órganos candidatos. El eje vertical es Y y el frente del modelo es +Z.
import {project} from './face-view.js'

const n=160,mitad=n/2
const redondear=x=>Math.round(x*1e5)/1e5
const tramo=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)))
const omitir=reason=>({veto:false,score:0,reason,evidence:{usable:false}})

function mapas(pos,tri){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(let i=0;i<pos.length;i+=3)for(let k=0;k<3;k++){
    min[k]=Math.min(min[k],pos[i+k]);max[k]=Math.max(max[k],pos[i+k])
  }
  const ancho=max[0]-min[0],alto=max[1]-min[1]
  if(!(ancho>0&&alto>0&&Number.isFinite(ancho+alto+min[2]+max[2])))return null
  const escala=(n-6)/Math.max(ancho,alto),centro=max.map((x,k)=>(x+min[k])/2)
  const p=Float32Array.from(pos,(x,k)=>(x-centro[k%3])*escala)
  const camara={cx:0,top:mitad,span:n,rows:n,cols:n}
  const frente=project({pos:p,tri},camara).z
  for(let i=2;i<p.length;i+=3)p[i]=-p[i]
  const dorso=project({pos:p,tri},camara).z
  return {frente,dorso}
}

function medir({frente:p,dorso:q}){
  const espesores=[],filas=[],columnas=[]
  let planos=0,lisos=0,muestras=0,radiales=0,axiales=0,anchura=0,altura=0
  for(let i=0;i<n;i++){
    let inicio=n,fin=-1,primero=n,ultimo=-1
    for(let j=0;j<n;j++){
      if(Number.isFinite(p[n*j+i])){primero=Math.min(primero,j);ultimo=j}
      const k=n*i+j
      if(!Number.isFinite(p[k]+q[k]))continue
      inicio=Math.min(inicio,j);fin=j
      espesores.push(Math.max(0,p[k]+q[k]))
      if(i<4||j<4||i>=n-4||j>=n-4)continue
      const a=p[k-4],b=p[k+4],c=p[k-4*n],d=p[k+4*n]
      if(!Number.isFinite(a+b+c+d))continue
      const curva=Math.hypot(a+b-2*p[k],c+d-2*p[k])/8
      if(curva<.019)lisos++
      if(curva<.019&&Math.hypot(a-b,c-d)<.96)planos++
      muestras++
    }
    if(ultimo>=primero){
      columnas.push(ultimo-primero+1)
      altura=Math.max(altura,ultimo-primero+1)
    }
    if(fin<inicio)continue
    const ancho=fin-inicio+1
    filas.push(ancho)
    anchura=Math.max(anchura,ancho)
    // Una pieza torneada o acanalada mantiene secciones casi elípticas
    // alrededor del mismo eje. Verificar los dos lados de cada sección
    // y la coincidencia entre puntos opuestos tras media vuelta.
    const radio=p[n*i+mitad]
    if(!(radio>7)||Math.abs(inicio+fin-n)>3||radio<.32*ancho||radio>ancho)continue
    let total=0,bien=0,opuestos=0
    for(let j=inicio;j<=fin;j++){
      const k=n*i+j,u=(j-mitad)*2/ancho
      if(Math.abs(u)>.9)continue
      total++
      const error=Math.max(Math.abs(Math.hypot(p[k]/radio,u)-1),
        Math.abs(Math.hypot(q[k]/radio,u)-1))
      if(error<.08)bien++
      if(Math.abs(p[k]-q[n*i+n-j])<.015*radio)opuestos++
    }
    if(total&&bien>=.90*total&&opuestos>=.92*total){radiales+=ancho;axiales++}
  }
  const area=espesores.length
  if(area<512||muestras<192||filas.length<20||columnas.length<20)return null
  espesores.sort((a,b)=>a-b)
  const espesor=f=>espesores[Math.floor(area*f)]/Math.sqrt(area)
  const plana=(lista,limite)=>lista.filter(x=>x>=limite*.94).length/lista.length
  // Buscar una constricción entre el reborde superior y el cuerpo. Una
  // esfera uniforme y un elipsoide no son prueba de fabricación.
  let cuello=0
  for(let i=5;i<.45*filas.length;i++){
    const borde=Math.max(...filas.slice(0,i-3)),cuerpo=Math.max(...filas.slice(i+4))
    const local=(filas[i-1]+filas[i]+filas[i+1])/3
    cuello=Math.max(cuello,Math.min(tramo(borde/local,1.03,1.16),tramo(cuerpo/local,1.2,1.6)))
  }
  return {samples:area,fill:area/(filas.length*columnas.length),plateauX:plana(filas,anchura),
    plateauY:plana(columnas,altura),flat:planos/muestras,smooth:lisos/muestras,
    thickness50:espesor(.5),thickness85:espesor(.85),neck:cuello,
    axialArea:Math.min(1,radiales/area),axialRows:axiales/filas.length}
}

export function evaluarObjeto(g){
  if(!g?.pos?.length||!g?.tri?.length)return omitir('Sin superficie suficiente')
  const m=mapas(g.pos,g.tri),r=m&&medir(m)
  if(!r)return omitir('Silueta no concluyente')
  // Reglas de conjunción. La puntuación mide la fuerza de los indicios,
  // no una probabilidad de clase ni una confianza anatómica.
  const uniforme=r.thickness50>.02?tramo(r.thickness85/r.thickness50,1.35,1.10):0
  const panel=Math.min(tramo(r.fill,.80,.92),tramo(Math.min(r.plateauX,r.plateauY),.45,.69),
    Math.max(uniforme,tramo(r.flat,.02,.11)),tramo(r.thickness85,1,.75))
  // Una reconstrucción abierta puede tener el mismo primer y último
  // impacto en casi todos los píxeles. Pedir grosor real o una hoja plana.
  const lamina=Math.min(tramo(r.thickness50,.19,.10),tramo(r.thickness85,.30,.15),
    Math.max(tramo(r.thickness50,.006,.04),tramo(r.flat,.06,.24)))
  const torno=Math.min(tramo(r.axialArea,.55,.88),tramo(r.axialRows,.55,.88),r.neck)
  const score=Math.max(panel,lamina,torno),veto=score>=.8
  const reason=!veto?'Sin indicio geométrico suficiente':score===panel?'Panel rectangular':
    score===lamina?'Superficie laminar':'Perfil axial con cuello y reborde'
  const evidence=Object.fromEntries(Object.entries({...r,panel,lamina,torno}).map(([k,v])=>[k,redondear(v)]))
  return {veto,score:redondear(score),reason,evidence:{usable:true,...evidence}}
}
