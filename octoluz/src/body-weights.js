// SPDX-License-Identifier: MIT
// Campos continuos en espacio de reposo. No dependen de la teselación,
// del índice del vértice, de su UV ni de la normal de cada isla.
const smooth=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
const blend=(m,w,x)=>smooth(m-w,m+w,x)
const mix=(a,b,t)=>a+(b-a)*t
const clamp=x=>Math.max(0,Math.min(1,x))
const digits=['Thumb','Index','Middle','Ring','Pinky']
export function skinWeights(positions,height,{joints,regions,palms=false}){
  const count=positions.length/3,indices=new Uint8Array(count*4),weights=new Float32Array(count*4)
  const ids=new Map(joints.map((j,i)=>[j.name,i]))
  const p=joints.map(j=>j.position.map(n=>n/height))
  const temp=new Float64Array(joints.length),sums=new Float64Array(joints.length)
  const sides=['Left','Right'].map(side=>{
    const bone=name=>ids.get(side+name)
    const shoulder=bone('Shoulder'),arm=bone('Arm'),fore=bone('ForeArm'),hand=bone('Hand'),thigh=bone('UpLeg')
    const g=regions[side]
    const fingers=digits.map(name=>bone('Hand'+name+'1'))
    return {shoulder,arm,fore,hand,thigh,g,fingers}
  })
  const head=ids.get('Head'),neck=ids.get('Neck')
  let maxWeightError=0,minWeight=1,maxInfluences=0
  for(let i=0;i<count;i++){
    const x=Math.abs(positions[3*i])/height,y=positions[3*i+1]/height,z=positions[3*i+2]/height
    const {shoulder,arm,fore,hand,thigh,g,fingers}=sides[positions[3*i]<0?1:0]
    temp.fill(0)
    // El costado real desvía la frontera en cada altura. Al desaparecer el
    // hueco, la transición atraviesa el deltoides y termina en la clavícula.
    let core
    if(palms){
      const {shoulderX:sx,shoulderY:sy,elbowX:ex,elbowY:ey,wristX:wx,wristY:wy}=g
      const length=Math.hypot(wx-sx,wy-sy)
      const axis=((x-sx)*(wx-sx)+(y-sy)*(wy-sy))/length
      const elbowDistance=Math.hypot(ex-sx,ey-sy)
      let edge=g.horizontal?sx*.93:sx*.83+clamp((sy-y)/(sy-wy))*(wx-sx)*.57
      if(g.costado?.length){
        const fila=clamp((sy-y)/(sy-g.costado.at(-1).y))*(g.costado.length-1)
        edge=mix(g.costado[Math.floor(fila)].x,g.costado[Math.ceil(fila)].x,fila%1)
      }
      const top=g.horizontal?1-smooth(sy+.054,sy+.079,y):1-smooth(sy+.016,sy+.092,y)
      const inferior=g.horizontal?Math.min(g.tipY-.008,sy-.085):g.tipY-.008
      const zona=g.contorno?mix(.012,.036,smooth(sy-.12,sy,y)):.039
      const limb=blend(edge,zona,x)*smooth(inferior-.047,inferior,y)*top
      const collar=smooth(sx*.35,sx*.99,x)*smooth(sy-.096,sy,y)*top
      const shoulderMix=.40*(1-smooth(.002,.059,axis))
      core=(1-limb)*(1-collar)
      temp[shoulder]=collar*(1-limb)+limb*shoulderMix
      const elbowWeight=blend(elbowDistance,length*.143,axis)
      const wristWeight=blend(length,length*.092,axis)
      const base=limb*(1-shoulderMix)
      temp[arm]=base*(1-elbowWeight)
      temp[fore]=base*elbowWeight*(1-wristWeight)
      temp[hand]=base*elbowWeight*wristWeight
    }else{
      const gaps=g.gaps
      let gap=gaps[0].x
      if(y>=gaps.at(-1).y)gap=mix(gaps.at(-1).x,g.shoulderX*.98,clamp((y-gaps.at(-1).y)/.10))
      else if(y>gaps[0].y) {
        let j=1
        while(j<gaps.length-1&&gaps[j].y<y)j++
        const a=gaps[j-1],b=gaps[j]
        gap=mix(a.x,b.x,(y-a.y)/(b.y-a.y))
      }
      const sleeve=smooth(.593,.715,y)
      const boundary=blend(gap,.010+.045*sleeve,x)
      const limb=boundary*smooth(g.tipY-.045,g.tipY-.006,y)*(1-smooth(.79,.90,y))
      const clavicle=blend(g.shoulderX*.59,.06,x)*smooth(.69,.794,y)*(1-smooth(.80,.89,y))
      core=(1-limb)*(1-clavicle)
      temp[shoulder]=(1-limb)*clavicle
      if(limb>0) {
        const t=blend(0,.067,(x-g.elbowX)*.53+(g.elbowY-y)*.83+(z-p[fore][2])*.11)
        const w=blend(0,.045,(x-g.wristX)*.38+(g.wristY-y)*.94+(z-p[hand][2])*.20)
        const collar=.48*smooth(.73,.84,y)*(1-smooth(g.shoulderX-.01,g.shoulderX+.085,x))
        temp[shoulder]+=limb*collar
        temp[arm]=limb*(1-collar)*(1-t)
        temp[fore]=limb*(1-collar)*t*(1-w)
        const palm=limb*(1-collar)*t*w
        if(palm>0){
          const thumb=(1-blend(g.wristX-.006,.019,x))*smooth(g.depth.mid-.012,g.depth.mid+.030,z)
          const roots=1-blend(g.tipY+.064,.019,y)
          const thumbRoot=1-blend(p[fingers[0]][1],.024,y)
          let allocated=0
          for(let d=0;d<5;d++) {
            const base=fingers[d]
            let portion=thumb*thumbRoot
            if(d>0){
              const hi=d===1?1:1-blend((p[base][2]+p[fingers[d-1]][2])/2,.0055,z)
              const low=d===4?1:blend((p[base][2]+p[fingers[d+1]][2])/2,.0055,z)
              portion=(1-thumb)*roots*hi*low
            }
            if(portion<=0)continue
            const a=1-blend(p[base+1][1],.012,y),b=1-blend(p[base+2][1],.010,y)
            const dose=palm*portion
            temp[base]=dose*(1-a)
            temp[base+1]=dose*a*(1-b)
            temp[base+2]=dose*a*b
            allocated+=dose
          }
          temp[hand]=Math.max(0,palm-allocated)
        }
      }
    }
    const central=smooth(0,.048,x)
    const relative=palms?y*.775/g.shoulderY:y
    // Hasta las proximidades de la unión real, la cara interna del
    // muslo sigue al fémur. Anclarla al tronco estira la entrepierna.
    const legs=g.entrepierna===undefined?
      core*(1-blend(.477,.077,relative))*mix(1,central,smooth(.33,.392,relative)):
      core*(1-blend(p[thigh][1],.077,y))*mix(1,central,smooth(g.entrepierna-.065,g.entrepierna+.008,y))
    const trunk=core-legs
    if(legs>0){
      const scale=palms?g.shoulderY/.775:1
      const shin=1-blend(p[thigh+1][1],.072*scale,y)
      const foot=1-blend(p[thigh+2][1],.044*scale,y)
      const toe=blend(p[thigh+3][2],.044,z)*(1-smooth(.035,.081,relative))
      temp[thigh]=legs*(1-shin)
      temp[thigh+1]=legs*shin*(1-foot)
      temp[thigh+2]=legs*shin*foot*(1-toe)
      temp[thigh+3]=legs*shin*foot*toe
    }
    const a=blend(.574,.072,relative),b=blend(.651,.063,relative),c=blend(.728,.071,relative)
    // Una hombrera alta puede compartir la cota de la mandíbula. Limitar
    // el cuello por anchura hasta superar la sección estrecha bajo las orejas.
    const throat=palms?smooth(p[neck][1]-.052,p[neck][1]+.017,y):
      blend(p[neck][1]-.02,.041,y)*mix(1-smooth(.043,.081,x),1,smooth(.910,.931,y))
    // La mandíbula se une al cráneo algo antes que la nuca.
    const skull=blend(p[head][1]-.013,.025,y+Math.max(0,z)*.14)
    temp[0]=trunk*(1-a)
    temp[1]=trunk*a*(1-b)
    temp[2]=trunk*a*b*(1-c)
    temp[3]=trunk*a*b*c*(1-throat)
    temp[neck]=trunk*a*b*c*throat*(1-skull)
    temp[head]=trunk*a*b*c*throat*skull
    const offset=i*4
    let total=0,active=0
    for(let k=0;k<joints.length;k++){
      const value=temp[k]
      if(value<=1e-7||value<=weights[offset+3])continue
      let j=3
      while(j>0&&value>weights[offset+j-1]){
        indices[offset+j]=indices[offset+j-1];weights[offset+j]=weights[offset+j-1];j--
      }
      indices[offset+j]=k;weights[offset+j]=value
    }
    for(let j=offset;j<offset+4;j++)total+=weights[j]
    if(!(total>0&&Number.isFinite(total)))throw Error('Vértice sin peso válido')
    let sum=0
    for(let j=offset;j<offset+4;j++){
      if(!weights[j])continue
      weights[j]/=total;sum+=weights[j]
      minWeight=Math.min(minWeight,weights[j]);sums[indices[j]]+=weights[j]
      active++
    }
    maxInfluences=Math.max(maxInfluences,active)
    maxWeightError=Math.max(maxWeightError,Math.abs(sum-1))
  }
  const passive=palms?joints.filter(j=>/Hand\w+[123]$/.test(j.name)).map(j=>j.name):[]
  const unused=joints.filter((j,i)=>sums[i]<.001&&!passive.includes(j.name)).map(j=>j.name)
  if(unused.length)throw Error('No se pudieron aislar estas zonas anatómicas: '+unused.join(', '))
  return {indices,weights,metrics:{maxWeightError,maxInfluences,minWeight,unused,passive,
    influence:Object.fromEntries(joints.map((j,i)=>[j.name,+sums[i].toFixed(3)]))}}
}
