// SPDX-License-Identifier: MIT
// Modelo reducido de tejido. Cada inserción puede deslizarse a lo largo de
// su fibra. El acoplamiento elástico usa las distancias 3D entre inserciones.
import {suave} from './face-voice.js'
const limite=x=>Math.min(1,Math.max(0,x))
const distancia=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
const producto=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0)
const mover=(p,d,t)=>p.map((x,k)=>x+t*d[k])

// Una unidad de longitud equivale a 1/48 del ancho de boca. Las constantes
// son parámetros de animación, no mediciones clínicas.
export function fibras(p){
  const u=p.mouthWidth/48,h=(p.eye[1]-p.mouth[1])/u,lista=[]
  function agregar(nombre,base,viaje,radio,masa,activar,zona){
    const l=Math.hypot(...viaje)
    lista.push({nombre,base,viaje,radio,masa,l,eje:viaje.map(x=>x/l),
      origen:mover(base,viaje,4),activar,zona})
  }
  for(const s of [-1,1]){
    const lado=s<0?'I':'D'
    const o=p.regions.eyes.find(o=>o.side===s)
    const [x,y,z]=o.center.map((v,k)=>(v-p.mouth[k])/u)
    const w=o.width/u,a=o.height/u
    agregar('Cigomatico'+lado,[19*s,4,-3],[s*1.35,2.1,.55],[16,18,18],1.08,
      w=>.78*w[3]+.36*w[0]+(s<0?.12:.29)*w[10],'boca')
    agregar('Buccinador'+lado,[28*s,h*.22,-6],[-s*1.4,.15,-1.7],[15,17,17],1.36,
      w=>.54*w[2]+.45*w[4]+.45*w[3]+.08*w[0],'mejilla')
    agregar('Frontal'+lado,[x,y+a*.93,z],[s*.14,Math.min(a*.19,3.8),.6],[w*.76,a*.76,w*.52],.93,
      w=>o.covered?0:.72*w[7]+(s<0?.32:.08)*w[10],'frente')
    agregar('OrbicularOjo'+lado,[x,y-a*.62,z],[0,Math.min(1.7,.105*a),.48],[w*.71,a*.61,w*.5],.72,
      w=>o.covered?0:.85*w[6]+.2*w[3],'ocular')
  }
  agregar('OrbicularLabios',[0,0,0],[0,.32,1.9],[25,10,14],.72,
    w=>.8*w[2]+.62*w[1]+.28*w[4],'labio')
  agregar('Mentoniano',[0,-14,-4],[0,1.8,1.46],[19,12,16],1.35,
    w=>.57*w[1]+.48*w[4]+.36*w[2],'menton')
  return lista
}

export function simularTejido(m,tiempos,claves){
  const n=m.length,estados=[],enlaces=[]
  const x=new Float64Array(n),vel=new Float64Array(n),activacion=new Float64Array(n)
  const datos={subpasos:0,enlaces:0,recorridoMax:0,velocidadMax:0}
  for(let i=0;i<n;i++)for(let j=0;j<i;j++){
    const longitud=distancia(m[i].base,m[j].base)
    if(longitud>1e-5&&longitud<36)enlaces.push({i,j,longitud})
  }
  datos.enlaces=enlaces.length
  const posiciones=()=>m.map((f,i)=>mover(f.base,f.eje,x[i]))
  for(let k=0;k<tiempos.length;k++){
    const dt=k?tiempos[k]-tiempos[k-1]:0
    const pasos=Math.ceil(dt*300)
    const w0=claves.subarray(11*Math.max(0,k-1),11*Math.max(0,k-1)+11)
    const w1=claves.subarray(11*k,11*k+11)
    const entrada=m.map(f=>[limite(f.activar(w0)),limite(f.activar(w1))])
    for(let paso=1;paso<=pasos;paso++){
      const delta=dt/pasos,t=paso/pasos,pos=posiciones()
      const fuerza=m.map((f,i)=>{
        const objetivo=entrada[i][0]*(1-t)+entrada[i][1]*t
        const tau=objetivo>activacion[i]?.016:.044
        activacion[i]+=(objetivo-activacion[i])*(-Math.expm1(-delta/tau))
        const estirada=distancia(pos[i],f.origen)
        const reposo=f.l*(4-activacion[i])
        // Músculo unilateral, matriz pasiva y amortiguación viscosa.
        return 3200*Math.max(0,estirada-reposo)-930*x[i]-85*vel[i]
      })
      for(const {i,j,longitud} of enlaces){
        const d=pos[i].map((v,k)=>pos[j][k]-v),actual=Math.hypot(...d)
        if(actual<1e-8)continue
        const tension=265*(actual-longitud)/actual
        fuerza[i]+=tension*producto(d,m[i].eje)
        fuerza[j]-=tension*producto(d,m[j].eje)
      }
      for(let i=0;i<n;i++){
        vel[i]+=delta*fuerza[i]/m[i].masa
        x[i]+=delta*vel[i]
        if(x[i]<0||x[i]>m[i].l){x[i]=limite(x[i]/m[i].l)*m[i].l;vel[i]=0}
        datos.recorridoMax=Math.max(datos.recorridoMax,x[i])
        datos.velocidadMax=Math.max(datos.velocidadMax,Math.abs(vel[i]))
      }
      datos.subpasos++
    }
    estados.push(Float32Array.from(x,(v,i)=>v/m[i].l))
  }
  return {estados,datos}
}

// Interpolación sobre la superficie de reposo y las paredes unidas al
// corte. El borde superior e inferior reciben el mismo campo de traslación.
export function campo(f,q,id,unidad,interior,libertadOcular){
  if(id===15||id===10||id===14||id===13||id===7&&interior)return null
  if(Math.abs(q[1]-f.base[1])>=1.8*f.radio[1]||Math.abs(q[0]-f.base[0])>=1.8*f.radio[0])return null
  const ojo=f.zona==='frente'||f.zona==='ocular'
  if((id===2||id===3||id===5)&&ojo&&libertadOcular===undefined)return null
  if(interior&&ojo)return null
  const d=q.map((x,k)=>(x-f.base[k])/f.radio[k])
  const r2=producto(d,d)
  if(r2>=3.24)return null
  let a=(1-r2/3.24)**3
  if(id===9&&q[1]>2)a*=.22
  if(ojo)a*=suave(.86,.34,Math.abs(d[1]))*(libertadOcular??1)
  const v=f.viaje.map(t=>t*unidad*a)
  if(f.zona==='labio'){
    v[0]-=q[0]*.115*unidad*a
    if(id===6||id===11)v[1]+=(id===6?-1:1)*.39*unidad*a
  }
  // Una pequeña expansión transversal compensa parte del acortamiento.
  if(f.zona==='boca'||f.zona==='menton')v[2]+=.46*unidad*a
  return v
}
