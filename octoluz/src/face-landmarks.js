// SPDX-License-Identifier: MIT
// Detector multiescala. Todas las distancias se expresan en píxeles de la
// proyección en reposo. El tamaño de referencia es la separación de ojos.
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v))
const gauss=t=>Math.exp(-t*t)
export function maps({z,rgb,shade,cols:W,rows:H,px}){
  const n=z.length,L=new Float32Array(n),Z=new Float32Array(n),M=new Float32Array(n)
  for(let i=0;i<n;i++){
    if(!Number.isFinite(z[i]))continue
    L[i]=(.29*rgb[i*3]+.58*rgb[i*3+1]+.13*rgb[i*3+2])*(.55+.45*shade[i])
    Z[i]=z[i]*px;M[i]=1
  }
  function integral(data){
    const stride=W+1,a=new Float64Array((H+1)*stride)
    for(let i=0,r=1;r<=H;r++){
      let row=0
      for(let j=1;j<=W;j++){
        row+=data[i++]
        a[r*stride+j]=row+a[(r-1)*stride+j]
      }
    }
    return (x,y,w=1,h=w)=>{
      const x0=clamp(Math.round(x-w),0,W),x1=clamp(Math.round(x+w)+1,0,W)
      const y0=clamp(Math.round(y-h),0,H),y1=clamp(Math.round(y+h)+1,0,H)
      return (a[y1*stride+x1]-a[y1*stride+x0]-a[y0*stride+x1]+a[y0*stride+x0])/Math.max(1,(x1-x0)*(y1-y0))
    }
  }
  return {lum:integral(L),dep:integral(Z),mask:integral(M),L,Z}
}
function tips(view,maps,range){
  const {dep,lum,mask}=maps,candidates=[]
  const center=view.cols/2
  for(let d=range.min;d<range.max;d*=1.23){
    const step=Math.max(2,Math.round(d*.042))
    for(let y=Math.round(range.start);y<range.end;y+=step){
      for(let dx=0;dx<=d*.22;dx+=step)for(const x of dx?[center-dx,center+dx]:[center]){
        const middle=dep(x,y,.055*d)
        if(middle<range.floor||mask(x,y,.7*d,.38*d)<.987)continue
        const depths=[-1,1].map(s=>dep(x+s*.265*d,y,.057*d))
        const rise=(middle-Math.max(...depths))/d
        const lower=(middle-dep(x,y+.21*d,.066*d))/d,upper=(middle-dep(x,y-.23*d,.056*d))/d
        if(rise<.024||rise>.56||lower<.017||upper<-.019)continue
        const symmetry=gauss((depths[0]-depths[1])/(d*.16))
        const vertical=clamp((lower+Math.min(.11,upper))/.165)
        const bright=lum(x,y,d*.135)
        const value=(.33*clamp(rise/.16)+.37*vertical+.19*symmetry+.11*clamp(bright/160))*gauss(dx/(.31*d))
        candidates.push({x,y,d,value,rise})
      }
    }
  }
  const out=[]
  for(const a of candidates.sort((a,b)=>b.value-a.value)){
    if(out.some(b=>Math.abs(a.x-b.x)<a.d*.17&&Math.abs(a.y-b.y)<a.d*.15&&Math.abs(Math.log(a.d/b.d))<.32))continue
    out.push(a)
    if(out.length>=70)break
  }
  return out
}
function pair(nose,{lum,dep,mask}){
  const {x,y,d}=nose
  let best
  for(let gap=.72*d;gap<=1.35*d;gap+=Math.max(1,d*.047)){
    for(let dy=.29*gap;dy<=.82*gap;dy+=Math.max(1,d*.038)){
      const Y=y-dy
      if(Y<gap*.19||mask(x,Y,gap*.74,gap*.15)<.991)continue
      const axis=dep(x,Y,gap*.055),bridge=lum(x,Y,gap*.06)
      let total=0,sym=0,min=1
      for(let side of [-1,1]){
        const X=x+side*gap*.5
        const dark=lum(X,Y,gap*.093,gap*.063)
        const cheek=lum(X,Y+gap*.29,gap*.105,gap*.065)
        const inner=lum(X-side*gap*.27,Y+gap*.095,gap*.067)
        const outer=lum(X+side*gap*.25,Y+gap*.04,gap*.056)
        const c=clamp(((cheek+inner+outer+bridge)*.25-dark)/(36+cheek*.28))
        const socket=clamp((axis-dep(X,Y,gap*.08))/(.14*gap))
        const normalized=clamp((cheek-dark)/(21+cheek*.26))
        const pos=.57*c+.25*normalized+.18*socket
        total+=pos*.5;sym+=side*dark;min=Math.min(min,pos)
      }
      const score=(total*.66+min*.34)*(.69+.19*gauss((dy/gap-.52)/.24)+.12*gauss(sym/44))
      if(!best||score>best.score)best={score,x,y:Y,d:gap}
    }
  }
  return best
}
// Compara el surco con dos franjas paralelas. El ajuste incluye bocas curvas,
// y exige señal tanto en el centro como hacia las dos comisuras.
function lips(nose,eye,{lum,dep,mask}){
  const {x,y}=nose,d=eye.d
  let best
  const step=Math.max(1,d*.014)
  for(let Y=y+.158*d;Y<y+.688*d;Y+=step){
    if(Y-eye.y<.53*d||Y-eye.y>1.31*d)continue
    if(mask(x,Y,d*.54,d*.13)<.998)continue
    for(let bend=-.45;bend<=1.3;bend+=.15){
      let signals=0,left=0,right=0,center=0
      for(let i=-6;i<=6;i++){
        const X=x+i*d*.052,V=Y-bend*((X-x)**2)/d
        const lane=Math.max(.5,d*.015)
        const dark=lum(X,V,lane*1.6,lane),high=lum(X,V-d*.083,lane*1.85,lane*1.55),low=lum(X,V+d*.083,lane*1.85,lane*1.55)
        const strength=clamp((Math.min(high,low)*.48+(high+low)*.26-dark)/(19+.22*(high+low)*.5),-.36,1)
        const groove=clamp(((dep(X,V-d*.075,lane)+dep(X,V+d*.075,lane))*.5-dep(X,V,lane))/(.048*d),-.32,1)
        const score=Math.max(strength*.9+.1*groove,groove*.83+strength*.17)
        if(i<0)left+=score/6
        if(i>0)right+=score/6
        if(Math.abs(i)<3)center+=score/5
        signals+=score/13
      }
      const balanced=.4*signals+.3*center+.3*Math.min(left,right)
      const probability=.55+.23*gauss(((Y-y)/d-.366)/.218)+.22*gauss(((Y-eye.y)/d-.908)/.32)
      const slope=Math.abs(dep(x,Y-.076*d,.023*d)-dep(x,Y+.076*d,.023*d))/(.152*d)
      const score=balanced*probability*gauss(Math.max(0,slope-.46)/.6)
      if(!best||score>best.score)best={x,y:Y,bend,score,center,left,right}
    }
  }
  return best
}
export function locate(view,range){
  const m=maps(view),noses=tips(view,m,range),options=[]
  for(const nose of noses){
    const eye=pair(nose,m)
    if(!eye||eye.score<.175)continue
    const mouth=lips(nose,eye,m)
    if(!mouth)continue
    const total=.33*nose.value+.32*eye.score+.35*mouth.score
    const chin=mouth.y+eye.d*.28
    const under=m.mask(mouth.x,chin,eye.d*.22,eye.d*.04)
    const shape=gauss((eye.d/nose.d-1)/.56)
    const score=total*(.82+.09*shape+.09*under)
    options.push({score,nose,eye,mouth})
  }
  options.sort((a,b)=>b.score-a.score)
  return {options,m}
}
