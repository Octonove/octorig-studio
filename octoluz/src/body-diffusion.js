// SPDX-License-Identifier: MIT
// Difusión por aristas en la unión de brazo, clavícula y ropa. Las
// costuras de UV se resuelven sólo en el grafo, sin soldar la malla.
export function suavizarMangas(pos,h,{raw,tri},{joints,regions},{indices,weights,metrics}){
  const n=pos.length/3,grupo=new Uint32Array(n),unicos=new Map()
  const aristas=new Map()
  const rig=joints.map(j=>j.name)
  const brazo=rig.map(s=>/Arm|Hand|Shoulder/.test(s))
  const delimitar=rig.map(s=>/Head|Neck|Hand.+\d$/.test(s))
  for(let i=0;i<n;i++){
    const [x,y,z]=[pos[3*i],pos[3*i+1],pos[3*i+2]]
    grupo[i]=i
    if(y<.3*h||y>.88*h)continue
    const key=x+'/'+y+'/'+z
    if(unicos.has(key)){grupo[i]=unicos.get(key);continue}
    unicos.set(key,i)
    if(Math.abs(x)<.04*h||delimitar[indices[4*i]])continue
    const g=regions[x>0?'Left':'Right']
    if(y/h>g.shoulderY+.06)continue
    const lateral=y/h<g.shoulderY-.106
    if(lateral&&Math.abs(x)/h>g.wristX+.062)continue
    // El borde de la axila necesita una transición más ancha que
    // la de una muñeca o un dedo separados del costado.
    const axila=!g.horizontal&&g.gaps&&Math.abs(y/h-g.shoulderY+.12)<.074
    aristas.set(i,{vecinos:new Map(),lateral,axila})
  }
  const vertice=i=>grupo[raw.readUIntLE(tri.start+i*tri.stride,tri.size??4)]
  function enlazar(i,j){
    if(i===j)return
    const a=aristas.get(i),b=aristas.get(j)
    if(!a&&!b||a?.vecinos.has(j))return
    const largo=Math.hypot(pos[3*i]-pos[3*j],pos[3*i+1]-pos[3*j+1],pos[3*i+2]-pos[3*j+2])/h
    if(largo>.046||largo===0)return
    const peso=1/(.002+largo)
    a?.vecinos.set(j,peso)
    b?.vecinos.set(i,peso)
  }
  for(let i=0;i<tri.count;i+=3){
    const a=vertice(i),b=vertice(i+1),c=vertice(i+2)
    enlazar(a,b);enlazar(b,c);enlazar(c,a)
  }
  // En ropa cerrada, detectar si la manga está soldada al costado
  // ya a la altura de la muñeca. Por debajo de la unión, el componente
  // de la mano no pertenece al pantalón aunque coincidan sus cotas.
  const unidas=[]
  for(const [lado,s] of [['Left',1],['Right',-1]]){
    const g=regions[lado]
    if(g.horizontal||g.wristX>.19||g.wristY>.59)continue
    const muneca=joints.find(j=>j.name===lado+'Hand').position
    let inicio,dist=Infinity
    for(const i of aristas.keys()){
      if(s*pos[i*3]<.08*h)continue
      const d=Math.hypot(pos[i*3]-muneca[0],pos[i*3+1]-muneca[1],pos[i*3+2]-muneca[2])
      if(d<dist){dist=d;inicio=i}
    }
    if(inicio===undefined||dist>.05*h)continue
    function recorrer(y){
      const visitados=new Set([inicio])
      for(const i of visitados){
        if(s*pos[i*3]<.065*h)return null
        for(const j of aristas.get(i).vecinos.keys()){
          if(aristas.has(j)&&pos[3*j+1]<=y*h)visitados.add(j)
        }
      }
      return visitados
    }
    if(recorrer(g.wristY+.079))continue
    unidas.push(lado)
    const corte=Math.max(g.wristY+.012,pos[3*inicio+1]/h+.003)
    const mano=recorrer(corte)
    if(!mano||mano.size<8)continue
    for(const [i,info] of aristas){
      if(s*pos[i*3]<.05*h)continue
      info.unida=true
      if(pos[3*i+1]/h>corte)continue
      let total=0
      for(let k=i*4;k<i*4+4;k++){
        if(brazo[indices[k]]!==mano.has(i))weights[k]=0
        total+=weights[k]
      }
      if(!total){
        indices[i*4]=rig.indexOf(mano.has(i)?lado+'Hand':lado+'UpLeg')
        weights[i*4]=1
      }else for(let k=i*4;k<i*4+4;k++)weights[k]/=total
    }
  }
  const anterior=weights.slice(),huesos=indices.slice()
  const vector=new Float64Array(joints.length)
  function sumar(i,t){
    for(let k=4*i;k<4*i+4;k++)vector[huesos[k]]+=anterior[k]*t
  }
  const pasadas=unidas.length?13:regions.Left.gaps?10:5
  for(let iter=0;iter<pasadas;iter++){
    anterior.set(weights);huesos.set(indices)
    for(const [i,{vecinos,lateral,unida,axila}] of aristas){
      if(!vecinos.size||!unida&&!axila&&iter>=5)continue
      vector.fill(0)
      let total=0
      for(const [j,w] of vecinos){sumar(j,w);total+=w}
      sumar(i,total*(lateral?.72:.51))
      const lista=[]
      let q=0
      for(let j=0;j<vector.length;j++)if(vector[j]>1e-8){
        lista.push(j)
        if(brazo[j])q+=vector[j]
      }
      // En el costado deben seguir separados el guante y el pantalón
      // aunque los dos ocupen la misma franja horizontal.
      if(!unida&&!axila&&lateral&&q>0&&iter>=2){
        q/=total*1.72
        for(const j of lista)vector[j]*=brazo[j]?.12+q:1.12-q
      }
      lista.sort((a,b)=>vector[b]-vector[a])
      lista.length=Math.min(4,lista.length)
      const suma=lista.reduce((s,j)=>s+vector[j],0)
      if(!(suma>0))continue
      for(let k=0;k<4;k++){
        indices[4*i+k]=lista[k]??0
        weights[4*i+k]=k<lista.length?vector[lista[k]]/suma:0
      }
    }
  }
  for(let i=0;i<n;i++){
    if(grupo[i]!==i)for(let k=0;k<4;k++){
      weights[4*i+k]=weights[4*grupo[i]+k]
      indices[4*i+k]=indices[4*grupo[i]+k]
    }
    let suma=0,influencias=0
    for(let k=4*i;k<4*i+4;k++)if(weights[k]>0){
      suma+=weights[k];influencias++
      metrics.minWeight=Math.min(metrics.minWeight,weights[k])
    }
    metrics.maxWeightError=Math.max(metrics.maxWeightError,Math.abs(suma-1))
    metrics.maxInfluences=Math.max(metrics.maxInfluences,influencias)
  }
  metrics.mangas={vertices:aristas.size,pasadas,unidas}
}
