// Coreografía en segundos. Posiciones del cuerpo en metros para una estatura
// de 2,1 m. Objetivos de muñeca como fracción del alcance de cada brazo.
export const durations={idle:4,wave:3,run:.8,jump:1.8,punch:1.6,approach:4}
const tau=2*Math.PI
const {sin,cos,PI}=Math
function ramp(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
const beat=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d))
const mix=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u)
const pair=(a,b)=>[a,b]
function hand(sign){
  return {target:[.42*sign,-.855,.17],pole:[.61*sign,-.23,-1],lift:0,forward:0,curl:.25,open:0,tilt:0,reach:0}
}
function foot(){return {p:[0,0,0],pitch:0}}
function arm(h,v,weight){
  for(const [key,value] of Object.entries(v))h[key]=Array.isArray(value)?mix(h[key],value,weight):h[key]+(value-h[key])*weight
}
export function choreography(name,t){
  const phase=t/durations[name],cycle=tau*phase
  const root=[0,-.013,0],hips=[0,0,0],torso=[0,0,0],look=[0,0,0]
  const hands=pair(hand(1),hand(-1)),feet=pair(foot(),foot())
  const [left,right]=hands
  if(name==='idle'){
    root[0]=.007*sin(cycle)
    torso[0]=-.9*sin(cycle)
    torso[1]=.9*sin(cycle)
    look[0]=.75*sin(cycle)
    look[1]=1.25*sin(2*cycle)
    look[2]=-.55*sin(cycle)
    for(const [i,h] of hands.entries()){
      h.lift=1.1*(1-cos(cycle))
      h.target[2]+=.018*sin(cycle+i)
      h.curl+=.055*sin(2*cycle+i)
    }
  }else if(name==='wave'){
    const greeting=beat(t,.15,.86,2.1,2.88)
    const prepare=beat(t,.02,.23,.23,.53)
    const bend=beat(t,.19,.52,.52,.87)+beat(t,2.11,2.48,2.48,2.88)
    const shake=beat(t,.76,.98,1.9,2.2)*sin((t-.8)*tau*1.6)
    const nod=beat(t,.93,1.2,1.24,1.59)
    root[0]=-.036*greeting
    hips[1]=3*greeting
    torso[2]=4*greeting
    torso[1]=-9*greeting
    look[0]=6*nod-2*greeting
    look[1]=4*greeting
    look[2]=-3*greeting
    arm(left,{target:[.35,-.84,-.04],curl:.42},prepare)
    arm(left,{target:[.54+.104*shake,.293,.485],pole:[1,-1.05,-.35],lift:11,forward:5,curl:.035,open:1,tilt:13*shake-4},greeting)
    left.target[2]+=.25*bend
    left.target[0]+=.09*bend
    left.curl+=.12*bend
    arm(right,{target:[-.43,-.86,.05],curl:.42},greeting)
  }else if(name==='run'){
    const sway=cos(cycle-.45)
    root[0]=.024*cos(cycle-1)
    root[1]=-.069+.046*cos(2*cycle+.94)
    root[2]=-.045
    hips[1]=-8*sway
    torso[0]=14+2.6*sin(2*cycle)
    torso[1]=21*sway
    torso[2]=-4*sin(cycle)
    look[0]=5;look[1]=1.8*sway
    for(const [i,h] of hands.entries()){
      const sign=i?-1:1,step=(phase+i*.5)%1,forward=.5-.5*cos(tau*step-.58)
      arm(h,{target:mix([sign*.31,-.745,-.18],[sign*.12,-.008,.774],forward),
        pole:[sign*.53,-.94,-1],curl:.73,lift:3*forward,forward:7*forward},1)
      const lift=step<.34?0:sin(PI*(step-.34)/.66)**2
      feet[i].p=[-.053*sign,.38*lift, .286*cos(tau*step+.55)-.073*lift]
      feet[i].pitch=lift*(34+21*cos(tau*step+2))
    }
  }else if(name==='jump'){
    const squat=beat(t,.04,.32,.32,.51)
    const land=beat(t,1.04,1.26,1.26,1.75)
    const up=beat(t,.31,.59,.79,1.27)
    const flight=Math.max(0,4*(t-.51)*(1.07-t)/.56**2)
    root[1]+=.384*flight-.202*squat-.176*land
    root[2]=-.116*(squat+land)
    torso[0]=25*squat+21*land-4*up
    look[0]=9*squat-10*up+12*land
    for(const [i,h] of hands.entries()){
      const sign=i?-1:1
      arm(h,{target:[.38*sign,-.65,-.366],curl:.41},squat)
      arm(h,{target:[.646*sign,.4,.52],lift:14,curl:.1,pole:[sign*.7,-.9,-1]},up)
      arm(h,{target:[.54*sign,-.38,.54],curl:.25},land)
      feet[i].p=[0,(.487+i*.024)*flight,-(.135+i*.07)*flight]
      feet[i].pitch=(17+8*i)*flight
    }
  }else if(name==='punch'){
    const guard=beat(t,.01,.32,1.1,1.59)
    const wind=beat(t,.18,.51,.51,.675)
    const hit=beat(t,.5,.68,.695,.985)
    const recover=beat(t,.7,.975,.98,1.39)
    root[1]-=.083*guard+.045*wind
    root[0]=-.058*wind+.048*hit
    root[2]=-.076*wind+.138*hit
    hips[1]=-9*wind+11*hit
    torso[1]=-18*wind+21*hit-5*recover
    torso[0]=8*guard+9*hit
    look[0]=4*guard
    arm(left,{target:[-.126,.003,.558],pole:[.6,-1,-.8],curl:.91,lift:4},guard)
    arm(right,{target:[-.04,-.029,.587],pole:[-.8,-1,-.7],curl:1,lift:4},guard)
    arm(right,{target:[-.303,-.36,.267],pole:[-1,-.81,-.65]},wind)
    arm(right,{target:[-.112,.245,.948],pole:[-1,-.56,-.52],forward:15,lift:6,reach:1},hit)
  }else if(name==='approach'){
    const lead=ramp(t,.17,.81),follow=ramp(t,.78,1.37)
    const settle=beat(t,.14,.83,.85,1.21)
    const boast=beat(t,1.12,1.62,2.33,2.9)
    const strike=beat(t,1.58,1.79,1.8,2.14)
    const challenge=beat(t,2.14,2.63,3.37,3.94)
    const beckon=beat(t,2.58,2.82,3.22,3.49)*(.5-.5*cos((t-2.6)*tau*2.35))
    const stance=ramp(t,0,1.39)
    root[0]=-.065*beat(t,.01,.24,.31,.71)+.076*beat(t,.48,.8,.93,1.38)
    root[1]-=.064*stance+.043*settle+.027*strike
    root[2]=.34*ramp(t,.18,1.38)+.042*challenge
    feet[0].p=[.038*lead,.122*sin(lead*PI),.436*lead]
    feet[1].p=[-.062*follow,.105*sin(follow*PI),.245*follow]
    hips[1]=-9*stance
    torso[1]=-7*settle+23*boast-15*challenge
    torso[0]=9*settle-8*boast+6*strike+12*challenge
    look[0]=-6*boast+5*challenge+7*strike
    look[1]=-4*challenge
    arm(right,{target:[-.18,-.43,.57],curl:.6},settle)
    arm(right,{target:[.218,-.044,.532],pole:[-1,-.85,-.7],curl:1,lift:4,forward:9},boast)
    arm(right,{target:[.334,-.103,.402],curl:1},strike)
    arm(left,{target:[.57,-.76,.14],curl:.76},boast)
    arm(left,{target:[.012,-.056,.839],pole:[.68,-1,-.6],forward:14,curl:.09+.79*beckon,reach:.85},challenge)
    right.curl+=.3*challenge
  }
  return {root,hips,torso,look,hands,feet}
}
