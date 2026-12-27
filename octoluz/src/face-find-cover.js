// SPDX-License-Identifier: MIT
// Análisis bilateral en la segunda proyección de la cara. Las medidas están
// normalizadas a la distancia entre pupilas de la primera pasada (200 px).
const limitar=(v,a,b)=>Math.max(a,Math.min(v,b))
const media=a=>a.reduce((s,v)=>s+v,0)/a.length
const cuant=(a,t)=>a.sort((a,b)=>a-b)[Math.floor(t*(a.length-1))]
const serie=(a,b,s=1)=>Array.from({length:Math.max(0,Math.floor((b-a)/s)+1)},(_,i)=>a+s*i)
const enBoca=[-32,-16,0,16,32]
function muestra(view){
  const {cols,rgb,z,px}=view
  return (x,y)=>{
    const i=Math.round(y)*cols+400+Math.round(x),k=i*3
    const r=rgb[k],g=rgb[k+1],b=rgb[k+2],l=(r+g+b)/3
    return {r,g,b,l,z:z[i]*px,s:Math.max(r,g,b)-Math.min(r,g,b)}
  }
}
function franjas(valores,pasa){
  const tramos=[]
  let actual
  for(const v of valores){
    if(!pasa(v)){actual=null;continue}
    if(!actual){actual=[];tramos.push(actual)}
    actual.push(v)
  }
  return tramos.sort((a,b)=>b.length-a.length)
}
// Los rasgos de una máscara son un límite de tela continuo bajo los ojos,
// un cambio brusco de tono y una banda de tejido opaco en torno al mentón.
function tela(m){
  const oscura=p=>p.l<112&&p.b>p.r*1.07&&p.b>p.g*1.25
  const zona=franjas(serie(245,427),y=>enBoca.every(i=>oscura(m(i,y))))[0]
  if(!zona||zona.length<64)return
  const top=zona[0],centro=top+zona.length*.45
  const claras=p=>p.l>161&&p.s<51
  const xs=[],ys=[]
  for(let y=top-76;y<=top;y+=2)for(let x=28;x<155;x+=2){
    if(claras(m(-x,y))&&claras(m(x,y))){xs.push(x);ys.push(y)}
  }
  if(xs.length<74||!enBoca.every(i=>m(i,top-12).r>145))return
  const exterior=cuant(xs,.976),interior=cuant(xs,.018)
  const superior=cuant(ys,.02),inferior=cuant(ys,.985)
  const e={x:(interior+exterior)*.5,y:(superior+inferior)*.5,
    w:Math.max(exterior-interior,exterior*.72),h:(inferior-superior)*1.13,eyes:'preserve'}
  const radius=e.x*1.08
  if(e.h<12||radius<35||m(radius,centro).l>145)return
  return {e,s:{y:centro,radius,curve:0,bend:0},mode:'mask',height:zona.length*.56,evidence:'tejido'}
}
// Una cavidad abierta tiene un mínimo de profundidad interior bilateral,
// limitado por una superficie superior e inferior más claras. Las muestras
// por parejas evitan confundir el punto de la nariz con los incisivos.
function cavidad(m,nose){
  const borde=p=>p.r>128&&p.g>94&&p.b>62&&p.g>p.r*.61&&p.b>p.g*.59
  const buscar=(x,y,sentido,z)=>{
    for(let d=3;d<98;d+=2){
      const p=m(x,y+sentido*d)
      if(borde(p)&&p.z-z>40)return {y:y+sentido*d,z:p.z}
    }
  }
  const muestras=[]
  for(let signo of [-1,1])for(let x=18;x<87;x+=4){
    let mejor
    for(let y=Math.max(269,Math.round(nose+25));y<=356;y+=3){
      const p=m(signo*x,y)
      if(p.r>=139||p.g>=59||p.b>=57||!Number.isFinite(p.z))continue
      if(mejor&&p.z>=mejor.z)continue
      const sup=buscar(signo*x,y,-1,p.z),inf=buscar(signo*x,y,1,p.z)
      if(!sup||!inf||inf.y-sup.y>115)continue
      mejor={x:signo*x,y,z:p.z,sup,inf}
    }
    if(mejor)muestras.push(mejor)
  }
  if(muestras.filter(t=>t.x<0).length<6||muestras.filter(t=>t.x>0).length<6)return
  const cima=cuant(muestras.map(t=>t.sup.y),.5),base=cuant(muestras.map(t=>t.inf.y),.5)
  if(base-cima<18)return
  const medio=(cima+base)*.5
  const dist=cuant(muestras.map(t=>Math.abs(t.x)),.62)
  function limite(d,y,dir){
    let fin=0
    for(let i=0;i<42;i++){
      const p=m(d,y+i*dir)
      if(borde(p))fin=i
      if(i-fin>4)break
    }
    return fin
  }
  const coronas=[-dist,dist]
  const superior=media(coronas.map(d=>limite(d,cima,-1)))
  const inferior=media(coronas.map(d=>limite(d,base,1)))
  const altura=base-cima+superior+inferior
  const z=cuant(muestras.flatMap(t=>[t.sup.z,t.inf.z]),.66)
  function lateral(signo){
    let extremo=0
    for(let d=dist;d<=185;d+=2){
      const contiene=serie(medio-altura*.85,medio+altura*.15,4).some(y=>{
        const p=m(d*signo,y)
        return p.z<z-52&&p.g<76&&p.r<128&&p.b<68&&p.r>p.g*1.3
      })
      if(contiene)extremo=d
      if(d-Math.max(dist,extremo)>16)break
    }
    return extremo
  }
  const radius=limitar((lateral(-1)+lateral(1))*.5+4,dist*1.65,178)
  const curve=limitar((radius-1.05*altura)*1.25,0,radius*.46)
  return {s:{y:medio+.5*(inferior-superior),radius,curve,bend:200*curve/radius**2,z},mode:'open',
    height:altura,exposedTeeth:false,evidence:'cavidad'}
}
function dentadura(m,nose){
  // Excluir la esclerótica y exigir bandas alternas de piel y esmalte.
  const marfil=p=>p.l>158&&p.s<54&&p.b>141
  const ventana=serie(Math.max(235,Math.round(nose+25)),405)
  const grupos=franjas(ventana,y=>enBoca.filter(x=>marfil(m(x,y))).length>=4)
  const zona=grupos[0]
  if(!zona||zona.length<20||zona.length>72||zona[0]===ventana[0]||zona.at(-1)===405)return
  const top=zona[0],base=zona.at(-1)
  if(enBoca.some(x=>marfil(m(x,top-21))||marfil(m(x,base+19))))return
  const lim=dir=>{
    let last=0
    for(let x=2;x<176&&x-last<12;x+=2){
      const cuenta=serie(top-17,base,3).filter(y=>marfil(m(dir*x,y))).length
      if(cuenta>=3)last=x
    }
    return last
  }
  const left=lim(-1),right=lim(1)
  if(Math.min(left,right)<24||Math.max(left,right)<48)return
  const radius=Math.max(left,right)*1.1
  const medio=(top+base)*.5
  const contorno=serie(top-25,base+8).filter(y=>marfil(m((left>right?-1:1)*radius*.73,y)))
  const curva=contorno.length?limitar(medio-media(contorno),0,radius*.33):0
  return {s:{y:medio,radius,curve:curva,bend:curva*200/radius**2},mode:'open',height:base-top+11,exposedTeeth:true,evidence:'esmalte'}
}

function pestañas(m){
  const xs=[],ys=[]
  for(let x=55;x<=266;x+=2){
    const tramos=franjas(serie(118,228),y=>m(x,y).l<51&&m(-x,y).l<51)
    for(const t of tramos)if(t.length>=5&&t.length<=24&&m(x,t[0]-8).l>96&&m(-x,t.at(-1)+13).l>108){
      xs.push(x);ys.push(media(t));break
    }
  }
  if(xs.length<39)return
  return {x:media(xs),y:media(ys),w:xs.at(-1)-xs[0],h:44,eyes:'preserve',eyeClosed:true}
}
export function regionesEspeciales(view,eye,seam,nose,gap){
  const m=muestra(view)
  if(gap<=76){
    const oscuro=p=>p.r<124&&p.r>p.g*1.9&&p.g<57
    const banda=franjas(serie(Math.round(nose),431),y=>enBoca.every(x=>oscuro(m(x,y))))[0]
    if(banda&&banda.length>110&&seam.score<.23){
      return {e:eye,s:{...seam,radius:103},height:83,mode:'mask',evidence:'barba tupida'}
    }
    return
  }
  const mascara=tela(m)
  if(mascara)return mascara
  const hueco=cavidad(m,nose)
  const abierta=hueco||dentadura(m,nose)
  if(abierta){
    let e=eye
    if(hueco){
      if(gap>220){
        // Una cuenca pequeña en el marco de una nariz muy ancha.
        const angulos=[]
        for(let x=28;x<=108;x++){
          for(let y=Math.round(nose);y>nose-64;y--){
            if([-x,x].every(d=>m(d,y).l>94&&m(d,y-8).l<54&&m(d,y-14).l<54)){
              angulos.push({x,y});break
            }
          }
        }
        if(angulos.length>=23){
          const y=cuant(angulos.map(p=>p.y),.75)-2
          const inferiores=angulos.filter(a=>Math.abs(a.y-y)<9)
          const x=media(inferiores.map(p=>p.x)),w=limitar(inferiores.length*1.18,36,x*.96),h=w*.62
          e={x,y:y-h*.5,h,w,eyes:'preserve'}
        }
      } else e={...eye,eyes:'preserve',w:Math.max(eye.w,127),h:Math.max(eye.h,50)}
    }else{
      const cerrados=pestañas(m)
      if(cerrados)e=cerrados
      else if(eye.h/eye.w<.38)e={...eye,y:Math.max(eye.y,Math.round(nose*.81)),h:eye.w*.46}
    }
    return {...abierta,e}
  }
}
