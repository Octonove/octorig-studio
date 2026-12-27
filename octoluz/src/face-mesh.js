// SPDX-License-Identifier: MIT
// Proyectar etiquetas sobre la malla refinada y propagarlas únicamente por
// aristas 3D de la misma superficie. La cara oculta no hereda la delantera.
export const regiones=['otro','piel','esclerotica','iris','ceja','pestanas','labioSuperior','dientes','cavidad','vello','cubierta','labioInferior','paladar','lengua','encia','parpado']
const maxMin=(x,a,b)=>Math.max(a,Math.min(x,b))
const mediana=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]

// La banda de contacto se expresa en unidades de 1/48 de boca y se
// suaviza en el espacio de las comisuras, sin redondear x al deformar.
export function medirBanda(p,v,mapa){
  const u=p.mouthWidth*v.px/48,y0=(v.top-p.mouth[1])*v.px
  if(u<.5||u>7||y0<0||y0>448)return
  let pelo=0,total=0
  const perfiles=[],esmalte=[]
  for(let x=-30;x<=30;x++){
    const ys=[],diente=[]
    for(let i=-1;i<=1;i++)for(let y=Math.max(0,Math.floor(y0-18*u));y<Math.min(448,y0+17*u);y++){
      const tag=mapa[y*448+224+Math.round(x*u)+i]
      const a=(y0-y)/u
      if(Math.abs(x)<20&&a>5){pelo+=Number(tag===9);total++}
      if(tag===7&&Math.abs(a)<15)diente.push(a)
      if((tag===7||tag===8)&&Math.abs(a)<15)ys.push(a)
    }
    const rango=ys.length>=Math.max(4,u*2)?[Math.min(...ys),Math.max(...ys)]:null
    perfiles.push(rango)
    esmalte.push(diente.length>=3?Math.min(...diente):null)
  }
  p.regions.mouth.upperHair=total?pelo/total:0
  if(p.mode==='beard'&&total&&pelo/total<.19&&p.regions.mouth.labios>250&&p.regions.mouth.support>=16){
    p.mode='closed'
    p.teeth=false
  }
  if(p.mode==='mask'||perfiles.filter(Boolean).length<27)return
  const curva=[]
  for(let i=0;i<61;i++){
    const vecinos=perfiles.slice(Math.max(0,i-3),i+4).filter(Boolean)
    if(vecinos.length<3){curva.push(null);continue}
    curva.push([0,1].map(k=>mediana(vecinos.map(a=>a[k]))))
  }
  if(!curva[30])return
  const altura=curva.slice(22,39).filter(Boolean).map(a=>a[1]-a[0])
  if(!altura.length||mediana(altura)<(p.exposedTeeth?3:2.6))return
  // Extender tangencialmente en las esquinas y atenuar sobre la piel.
  for(const s of [-1,1])for(let i=30+s;i>=0&&i<61;i+=s)curva[i]??=curva[i-s]
  const lisa=curva.map((_,i)=>[0,1].map(k=>[1,2,3,4,3,2,1].reduce((z,w,j)=>z+w*curva[maxMin(i+j-3,0,60)][k],0)/16))
  p.regions.mouth.band=lisa
  // Abrir por el límite entre el esmalte y la sombra en lugar de partir
  // por la mitad una hilera de dientes pintados.
  if(p.exposedTeeth&&esmalte.filter(x=>x!==null).length>=34){
    const trazo=Array.from({length:25},(_,j)=>{
      const x=6+2*j
      const muestra=esmalte.slice(x-3,x+4).filter(t=>t!==null)
      const borde=muestra.length>=3?mediana(muestra)-.25:(lisa[x][0]+lisa[x][1])*.5
      return p.mouth[1]+maxMin(borde,-10,10)*p.mouthWidth/48
    })
    p.regions.mouth.contact=trazo.map((y,i)=>.5*y+.25*((trazo[i-1]??y)+(trazo[i+1]??y)))
  }
}

export function separarMalla(datos,indices,perfil,plano,{vista:v,mapa}){
  const {POSITION:{a:pos},NORMAL:{a:norm}}=datos
  const n=pos.length/3,clase=new Uint8Array(n),activo=new Uint8Array(n)
  const vecinos=new Map(),unidad=perfil.mouthWidth/48
  let superficie=0,interiores=0,aristas=0
  for(let i=0;i<n;i++){
    const k=3*i,x=Math.round((pos[k]-v.cx)*v.px+224),y=Math.round((v.top-pos[k+1])*v.px)
    if(x<0||x>=448||y<0||y>=448)continue
    const j=448*y+x,delta=(v.z[j]-pos[k+2])*v.px
    if(!Number.isFinite(delta)||delta>Math.max(9,unidad*v.px*6))continue
    activo[i]=1
    if(delta>Math.max(1.7,unidad*v.px*.67)){interiores++;continue}
    superficie++
    const label=mapa[j]
    clase[i]=label===6&&pos[k+1]<plano(pos[k])?11:label
  }
  function vecino(i,j,peso){
    let a=vecinos.get(i)
    if(!a)vecinos.set(i,a=[])
    a.push(j,peso)
  }
  function conectar(i,j){
    if(!activo[i]||!activo[j])return
    const a=3*i,b=3*j
    let l=0,dot=0
    for(let k=0;k<3;k++){
      l+=(pos[a+k]-pos[b+k])**2
      dot+=norm[a+k]*norm[b+k]
    }
    if(dot<.48||l>(unidad*5)**2||Math.abs(pos[a+2]-pos[b+2])>unidad*3.1)return
    const peso=dot**2/(1+l/(unidad*unidad*2.7))
    vecino(i,j,peso);vecino(j,i,peso);aristas++
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    conectar(a,b);conectar(b,c);conectar(c,a)
  }
  // Dos pasos síncronos para evitar sesgos por el orden de los índices.
  const votos=new Float64Array(regiones.length)
  let propagados=0
  for(let it=0;it<2;it++){
    const origen=clase.slice()
    for(const [i,a] of vecinos){
      votos.fill(0)
      let mejor=origen[i]
      votos[mejor]=mejor?2.3:.55
      for(let j=0;j<a.length;j+=2){
        const id=origen[a[j]]
        if(id&&((id!==6&&id!==11)||((pos[3*i+1]>=plano(pos[3*i]))===(id===6)))){
          votos[id]+=a[j+1]
          if(votos[id]>votos[mejor])mejor=id
        }
      }
      if(!origen[i]&&mejor)propagados++
      clase[i]=mejor
    }
  }
  return {clase,medidas:{superficie,interiores,propagados,aristas}}
}

export function resumenMalla(id,tri){
  const vertices=regiones.map(()=>0),caras=regiones.map(()=>0)
  for(const x of id)vertices[x]++
  for(let k=0;k<tri.length;k+=3){
    const a=id[tri[k]],b=id[tri[k+1]],c=id[tri[k+2]]
    caras[a===b||a===c?a:b===c?b:0]++
  }
  return {vertices,caras}
}
