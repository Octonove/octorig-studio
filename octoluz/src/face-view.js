// SPDX-License-Identifier: MIT
// Proyección ortográfica en reposo. Se interpola la profundidad real del triángulo,
// incluso cuando el trazo de un labio ocupa una sola cara del modelo.
import {spawnSync} from 'node:child_process'
import {deflateSync,crc32} from 'node:zlib'
import {abrirGLB,verificar} from './face-glb.js'
export function png(width,height,rgb){
  const int=x=>{const b=Buffer.alloc(4);b.writeUInt32BE(x);return b}
  const chunk=(tag,bytes)=>{
    const data=Buffer.concat([Buffer.from(tag),bytes])
    return Buffer.concat([int(bytes.length),data,int(crc32(data))])
  }
  const header=Buffer.concat([int(width),int(height),Buffer.from([8,2,0,0,0])])
  const scan=Buffer.alloc((width*3+1)*height)
  for(let i=0;i<height;i++)scan.set(rgb.subarray(i*width*3,(i+1)*width*3),i*(width*3+1)+1)
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))])
}
const codecs={'image/png':'png','image/jpeg':'mjpeg','image/webp':'webp'}
export function decodificar(datos,mimeType,filtro,salida){
  if(!codecs[mimeType])return null
  const result=spawnSync(process.env.OCTOLUZ_FFMPEG||'ffmpeg',['-v','error','-threads','2','-max_pixels','67108864','-f','image2pipe','-c:v',codecs[mimeType],'-i','pipe:0','-frames:v','1','-vf',filtro,...salida,'pipe:1'],
    {windowsHide:true,timeout:30000,input:datos,maxBuffer:202*1024*1024})
  return result.status===0?result.stdout:null
}
export function texture(b,doc,p){
  const material=doc.materials?.[p.material]
  const ref=material?.pbrMetallicRoughness?.baseColorTexture
  const image=doc.images?.[doc.textures?.[ref?.index]?.source]
  if(!image)return null
  const view=doc.bufferViews[image.bufferView],start=28+b.readUInt32LE(12)+(view.byteOffset??0)
  verificar(view.buffer===0&&view.byteLength<=80*1024*1024&&start+view.byteLength<=b.length,'Textura no admitida')
  const ppm=decodificar(b.subarray(start,start+view.byteLength),image.mimeType,'scale=4096:4096:force_original_aspect_ratio=decrease:flags=bilinear',['-pix_fmt','rgb24','-f','image2pipe','-c:v','ppm'])
  const dims=/^P6\s+(\d+) (\d+)\s+255\n/.exec(ppm?.toString('ascii',0,48)??'')
  if(!dims)return null
  const w=Number(dims[1]),h=Number(dims[2]),pixels=ppm.subarray(dims[0].length)
  if(w*h*3!==pixels.length)return null
  return {w,h,pixels}
}
export function geometry(b){
  const {doc,leer}=abrirGLB(b)
  const p=doc.meshes?.[0]?.primitives?.[0]
  verificar(doc.meshes?.length===1&&doc.meshes[0].primitives.length===1&&p.indices!==undefined&&!p.targets,'El detector requiere un cuerpo único, indexado y sin gestos anteriores')
  const pos=leer(p.attributes.POSITION,'VEC3'),uv=p.attributes.TEXCOORD_0===undefined?new Float32Array(pos.length/3*2):leer(p.attributes.TEXCOORD_0,'VEC2')
  const tri=leer(p.indices,'SCALAR',[5121,5123,5125])
  verificar(pos.length<=3000000&&tri.length<=6000000&&tri.length%3===0&&tri.every(i=>i<pos.length/3)&&pos.every(Number.isFinite)&&uv.length*3===pos.length*2,'Atributos de cara no válidos')
  const colors=p.attributes.COLOR_0
  let color,stride
  if(colors!==undefined){
    const type=doc.accessors[colors]?.type
    verificar(['VEC3','VEC4'].includes(type),'Formato de color no válido')
    color=leer(colors,type);stride=Number(type.at(-1))
    verificar(color.length===pos.length/3*stride&&color.every(Number.isFinite),'Colores de vértice no válidos')
  }
  return {pos,uv,tri,doc,p,leer,color,stride,map:texture(b,doc,p)}
}
export function project(geo,{cx=0,top,span,rows,cols}){
  const {pos,tri,uv,map,color,stride}=geo
  const px=cols/span,len=cols*rows
  const rgb=Buffer.alloc(len*3),z=new Float32Array(len).fill(-Infinity),shade=new Float32Array(len)
  let budget=120000000
  const X=i=>(pos[i*3]-cx)*px+cols/2
  const Y=i=>(top-pos[i*3+1])*px
  for(let k=0;k<tri.length;k+=3){
    const a=tri[k],b=tri[k+1],c=tri[k+2],x=X(a),y=Y(a),u=X(b),v=Y(b),s=X(c),t=Y(c)
    const x0=Math.max(0,Math.ceil(Math.min(x,u,s))),x1=Math.min(cols-1,Math.floor(Math.max(x,u,s)))
    const y0=Math.max(0,Math.ceil(Math.min(y,v,t))),y1=Math.min(rows-1,Math.floor(Math.max(y,v,t)))
    if(x1<x0||y1<y0)continue
    budget-=(x1-x0+1)*(y1-y0+1)
    verificar(budget>0,'Demasiados solapamientos en la proyección frontal')
    const det=(u-x)*(t-y)-(v-y)*(s-x)
    if(Math.abs(det)<1e-8)continue
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const m=((i-x)*(t-y)-(j-y)*(s-x))/det,n=((j-y)*(u-x)-(i-x)*(v-y))/det,l=1-m-n
      if(Math.min(m,n,l)<-1e-7)continue
      const idx=j*cols+i,d=pos[a*3+2]*l+pos[b*3+2]*m+pos[c*3+2]*n
      if(z[idx]>=d)continue
      z[idx]=d
      if(map){
        const U=uv[a*2]*l+uv[b*2]*m+uv[c*2]*n,V=uv[a*2+1]*l+uv[b*2+1]*m+uv[c*2+1]*n
        const src=(Math.floor((V-Math.floor(V))*map.h)*map.w+Math.floor((U-Math.floor(U))*map.w))*3
        for(let r=0;r<3;r++)rgb[3*idx+r]=map.pixels[src+r]
      }else rgb[3*idx]=rgb[3*idx+1]=rgb[3*idx+2]=color?255:168
      if(color)for(let r=0;r<3;r++){
        const w=color[a*stride+r]*l+color[b*stride+r]*m+color[c*stride+r]*n
        rgb[3*idx+r]=Math.round(rgb[3*idx+r]*Math.pow(Math.max(0,Math.min(w,1)),1/2.2))
      }
    }
  }
  for(let i=0;i<len;i++){
    if(!Number.isFinite(z[i]))continue
    const a=z[i+1]-z[i-1],b=z[i+cols]-z[i-cols]
    const dx=Number.isFinite(a)?a*px*.5:0,dy=Number.isFinite(b)?b*px*.5:0
    shade[i]=.33+.67*Math.max(0,Math.min(1,(.83+.24*dx+.46*dy)/Math.hypot(dx,dy,1)))
  }
  const point=(x,y)=>[(x-cols/2)/px+cx,top-y/px,z[Math.round(y)*cols+Math.round(x)]]
  return {cols,rows,px,z,rgb,shade,point,top,cx}
}
export function preview(view){
  const {rgb,shade,cols,rows}=view,data=Buffer.from(rgb)
  for(let k=0;k<cols*rows;k++)for(let j=0;j<3;j++)
    data[k*3+j]=shade[k]?Math.round(data[k*3+j]*(.38+.62*shade[k])):[16,23,33][j]
  return data
}
