// SPDX-License-Identifier: MIT
// Restricciones precalculadas para un único morph lineal de glTF. Todas
// las distancias Z se expresan como fracción del ancho de este ojo.
const pasos=16
const margen=.014

export function resolverContacto(pares,eje,superficie,side){
  const [inferior,superior]=pares.map(p=>p.tiras)
  const columnas=eje.length-1,filas=inferior[0].datos.length-1
  const informe={side,steps:pasos,seamPairs:0,samples:0,occluded:0,
    penetrationsBefore:0,penetrationsAfter:0,minClearance:null}
  const muestras=[]
  for(let i=0;i<=columnas;i++){
    const piezas=[inferior[i],superior[i]]
    const [a,b]=piezas.map(t=>t.datos[0])
    // Proyección del solape en Y y Z sobre una costura única. Durante
    // todo el viaje la abertura es (1-peso) por la abertura original.
    const union=(a.v+b.v)*.5
    for(const pieza of piezas){
      const {borde,datos,u}=pieza
      for(let j=0;j<=filas;j++)datos[j].v=union+(borde-union)*j/filas
      // Las últimas filas y columnas se entierran en la piel. No elevar
      // ese remate ni contabilizarlo como contacto con la córnea.
      if(Math.abs(2*i/columnas-1)>.89)continue
      const inicio=pieza.origen,desde=muestras.length
      for(let j=0;j<=.92*filas;j++){
        const punto=datos[j]
        for(let k=1;k<=pasos;k++){
          const t=k/pasos,v=borde+(punto.v-borde)*t
          // Mantener viseras y cejas prominentes delante de la piel.
          const d=superficie(u,v,eje[i]+.078+.16*Math.abs(v))
          if(d===Infinity)informe.occluded++
          if(!Number.isFinite(d))continue
          if((1-t)*inicio+t*punto.d<d)informe.penetrationsBefore++
          muestras.push({t,d,pieza,punto,tope:punto.d+.095})
          // Limitar cuánto puede separarse el extremo cerrado. Si la
          // cuerda atraviesa el globo, desplazar primero el origen común.
          if(k<pasos){
            const minimo=(d+margen-t*(punto.d+.035))/(1-t)
            pieza.origen=Math.max(pieza.origen,Math.min(inicio+.14,minimo))
          }
        }
      }
      // Recalcular el extremo cerrado solo cuando todas las filas hayan
      // votado el origen. Acotar la respuesta ante saltos de superficie.
      for(let k=desde;k<muestras.length;k++){
        const {t,d,punto,tope}=muestras[k]
        const minimo=(d+margen-(1-t)*pieza.origen)/t
        punto.d=Math.max(punto.d,Math.min(tope,minimo))
      }
    }
    a.d=b.d=Math.max(a.d,b.d)
  }
  // Regularización unilateral. No rebajar una cota que ya impide el
  // cruce ni romper la costura, que tiene los mismos vecinos en X.
  for(const {tiras} of pares){
    const copia=tiras.map(p=>[p.origen,...p.datos.map(q=>q.d)])
    for(let i=1;i<columnas;i++){
      const pieza=tiras[i]
      for(let k=0;k<copia[i].length;k++){
        const d=copia[i][k]
        const vertical=k>1&&k<=filas?copia[i][k-1]+copia[i][k+1]:2*d
        const media=(copia[i-1][k]+2*d+copia[i+1][k]+vertical)/6
        if(k===0)pieza.origen=Math.max(d,media)
        else pieza.datos[k-1].d=Math.max(d,media)
      }
    }
  }
  for(let i=0;i<=columnas;i++){
    const a=inferior[i].datos[0],b=superior[i].datos[0]
    if(a.v===b.v&&a.d===b.d)informe.seamPairs++
  }
  for(const {t,d,pieza,punto} of muestras){
    const distancia=(1-t)*pieza.origen+t*punto.d-d
    if(distancia<0)informe.penetrationsAfter++
    informe.minClearance=Math.min(informe.minClearance??Infinity,distancia)
  }
  informe.samples=muestras.length
  return informe
}
