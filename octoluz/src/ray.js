// SPDX-License-Identifier: MIT
import * as T from 'three'
import {pack} from './ray-geometry.js'
import {vertex,transport,finish} from './ray-shaders.js'

export function createRay(stage,device,project,options){
  const renderer=device.renderer,gl=renderer.getContext()
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('OctoLuz Ray necesita WebGL 2 y EXT_color_buffer_float')
  let failure
  renderer.debug.onShaderError=(gl,p,vs,fs)=>{
    failure=[gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs),gl.getProgramInfoLog(p)].filter(Boolean).join(' ').slice(0,1200)
  }
  const {scene,camera}=stage
  let packed
  const estudio=options.estudio===true
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const sum=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false,magFilter:T.NearestFilter,minFilter:T.NearestFilter})
  const size=new T.Vector2(w,h)
  const geometry=new T.PlaneGeometry(2,2),view=new T.Camera()
  function shader(fragmentShader,values,add=false){
    const uniforms=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]))
    const material=new T.RawShaderMaterial({vertexShader:vertex,fragmentShader,uniforms,glslVersion:T.GLSL3,
      depthTest:false,depthWrite:false,transparent:add,blending:add?T.CustomBlending:T.NoBlending,
      blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.AddEquation})
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false
    const quad=new T.Scene();quad.add(mesh)
    return {uniforms,material,draw:()=>{renderer.render(quad,view);if(failure)throw Error(failure)}}
  }
  const lamps=new Float32Array(64),tints=new Float32Array(64),aims=new Float32Array(64)
  const cameraBasis=new T.Matrix3(),origin=new T.Vector3(),sky=new T.Color(project.world.color)
  const post=shader(finish,{image:sum.texture,size,gain:1,samples:options.samples,bloom:project.world.bloom,filterStrength:options.denoise?(estudio?.62:1):0})
  let tracer
  function prepareLights(){
    const a=new T.Vector3(),t=new T.Vector3()
    let count=0
    scene.traverseVisible(o=>{
      if(!o.isLight||!o.intensity||count>=16)return
      const k=4*count++
      o.getWorldPosition(a)
      if(o.target)o.target.getWorldPosition(t)
      const kind=o.isSpotLight?2:o.isPointLight?1:0
      if(!kind)a.sub(t).normalize()
      lamps.set([a.x,a.y,a.z,kind],k)
      const power=o.intensity
      tints.set([o.color.r*power,o.color.g*power,o.color.b*power,options.softness*(kind?.11:.083)],k)
      if(kind===2){t.sub(a).normalize();aims.set([t.x,t.y,t.z,Math.cos(o.angle)],k)}
    })
    return count
  }
  function draw(target){
    if(!packed){
      packed=pack(scene,estudio?Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),8192):4096)
      tracer=shader(transport,{...packed.maps,basis:cameraBasis,origin,sky,size,nodes:packed.stats.nodes,
        estudio:estudio?1:0,pass:0,bounces:options.bounces,lightCount:0,seed:options.seed,lamps,tints,aims,
        haze:project.world.fog,environment:project.world.env*1.35,angle:0,lens:0,focus:1},true)
    }else packed.update()
    camera.updateMatrixWorld(true)
    cameraBasis.setFromMatrix4(camera.matrixWorld)
    camera.getWorldPosition(origin)
    const u=tracer.uniforms
    u.lightCount.value=prepareLights()
    const focus=Math.max(.035,origin.distanceTo(new T.Vector3(...target))+options.focusOffset)
    u.angle.value=Math.tan(camera.fov*Math.PI/360)
    u.focus.value=focus
    u.lens.value=options.aperture>0?.006/(u.angle.value*options.aperture):0
    post.uniforms.gain.value=renderer.toneMappingExposure*Math.pow(2,options.exposure)
    const old=renderer.autoClear
    try{
      renderer.autoClear=false
      renderer.setRenderTarget(sum)
      renderer.setClearColor(0,0);renderer.clear()
      for(let i=0;i<options.samples;i++){
        u.pass.value=i
        tracer.draw()
        if((i&7)===7)gl.flush()
      }
      renderer.setRenderTarget(null)
      post.draw()
      const error=gl.getError()
      if(gl.isContextLost()||error)throw Error('Error WebGL al trazar ('+error+')')
    }finally{renderer.setRenderTarget(null);renderer.autoClear=old}
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {...packed.stats,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'WebGL 2',lights:u.lightCount.value,focus,aperture:options.aperture,
      algorithm:'OctoLuz Ray · BVH / GGX / Monte Carlo',samples:options.samples,bounces:options.bounces}
  }
  return {draw,dispose(){packed?.dispose();sum.dispose();geometry.dispose();tracer?.material.dispose();post.material.dispose()}}
}
