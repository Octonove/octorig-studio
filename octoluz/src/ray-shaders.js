// SPDX-License-Identifier: MIT
export const vertex=`precision highp float;
in vec3 position;
void main(){gl_Position=vec4(position.xy,0.,1.);}`
export const transport=`precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 fragColor;
uniform sampler2D vertexMap,normalMap,triangleMap,boxMap,dataMap,vertexColor;
uniform sampler2D albedoMap,pbrMap,bumpMap;
uniform vec3 origin,sky;
uniform vec2 size;
uniform mat3 basis;
uniform float angle,lens,focus,environment,haze;
uniform int nodes,pass,bounces,lightCount,seed,estudio;
vec2 centroMuestra;
vec2 discoR2(float desfase){
  vec2 uv=fract(centroMuestra+vec2(.754877666,.569840296)*float(pass)+desfase*vec2(.13478,.34567));
  float a=6.283185*uv.x;
  return vec2(cos(a),sin(a))*sqrt(uv.y);
}
uniform vec4 lamps[16],tints[16],aims[16];
const float PI=3.14159265;
const float INF=1e7;
vec4 lookup(sampler2D t,int i){return texelFetch(t,ivec2(i&2047,i>>11),0);}
vec3 atlas(sampler2D t,float code,vec2 uv){
  int row=int(code)/1024,i=int(code)-row*1024;
  vec2 p=vec2(i%row,i/row);
  vec2 delta=.5*float(row)/vec2(textureSize(t,0));
  return textureLod(t,(p+clamp(fract(uv),delta,1.-delta))/float(row),0.).rgb;
}
uint state;
float rnd(){
  state=state*747796405u+2891336453u;
  uint word=((state>>((state>>28u)+4u))^state)*277803737u;
  return float((word>>22u)^word)*2.3283064e-10;
}
vec2 disk(){
  float a=6.283185*rnd();
  return vec2(cos(a),sin(a))*sqrt(rnd());
}
mat3 frame(vec3 n){
  vec3 t=normalize(cross(abs(n.y)>.96?vec3(1,0,0):vec3(0,1,0),n));
  return mat3(t,cross(n,t),n);
}
vec3 hemi(vec3 n){
  vec2 q=disk();
  return frame(n)*vec3(q,sqrt(max(0.,1.-dot(q,q))));
}
struct Hit{float dist;int index;vec2 uv;};
Hit trace(vec3 ro,vec3 rd,float cap,bool anyHit){
  vec3 inv=1./mix(rd,vec3(1e-12),lessThan(abs(rd),vec3(1e-12)));
  Hit h=Hit(cap,-1,vec2(0));
  int node=0;
  while(node<nodes){
    vec4 lo=lookup(boxMap,node*2),hi=lookup(boxMap,node*2+1);
    vec3 ca=(lo.xyz-ro)*inv,cb=(hi.xyz-ro)*inv,a=min(ca,cb),b=max(ca,cb);
    bool nearBox=max(max(a.x,a.y),max(a.z,0.))<=min(min(b.x,b.y),min(b.z,h.dist));
    if(lo.w<0.){
      node=nearBox?node+1:int(hi.w);
      continue;
    }
    node++;
    if(!nearBox)continue;
    int start=int(lo.w)-1;
    for(int k=start;k<int(hi.w);k++){
      ivec3 idx=ivec3(lookup(triangleMap,k).xyz);
      vec3 v=lookup(vertexMap,idx.x).xyz;
      vec3 e=lookup(vertexMap,idx.y).xyz-v,f=lookup(vertexMap,idx.z).xyz-v;
      vec3 q=cross(rd,f);
      float det=dot(e,q);
      if(abs(det)<1e-11)continue;
      vec3 s=ro-v;
      float u=dot(s,q)/det;
      if(u<0.||u>1.)continue;
      vec3 r=cross(s,e);
      float w=dot(rd,r)/det;
      if(w<0.||u+w>1.)continue;
      float t=dot(f,r)/det;
      if(t<.00006||t>=h.dist)continue;
      h=Hit(t,k,vec2(u,w));
      if(anyHit)return h;
    }
  }
  return h;
}
struct Surface{vec3 n;vec3 ng;vec3 albedo;float metal;float rough;vec3 emission;float tejido;};
Surface materialAt(Hit h,vec3 rd){
  ivec4 tri=ivec4(lookup(triangleMap,h.index));
  vec4 a=lookup(vertexMap,tri.x),b=lookup(vertexMap,tri.y),c=lookup(vertexMap,tri.z);
  vec4 u=lookup(normalMap,tri.x),v=lookup(normalMap,tri.y),w=lookup(normalMap,tri.z);
  vec3 bary=vec3(1.-h.uv.x-h.uv.y,h.uv);
  vec2 uv=vec2(dot(vec3(a.w,b.w,c.w),bary),dot(vec3(u.w,v.w,w.w),bary));
  vec3 e=b.xyz-a.xyz,f=c.xyz-a.xyz;
  vec3 ng=normalize(cross(e,f)),n=u.xyz*bary.x+v.xyz*bary.y+w.xyz*bary.z;
  n=dot(n,n)<.00001?ng:normalize(n);
  if(dot(n,ng)<0.)n=-n;
  if(dot(rd,ng)>0.){n=-n;ng=-ng;}
  int k=tri.w*4;
  vec4 col=lookup(dataMap,k),em=lookup(dataMap,k+1),codes=lookup(dataMap,k+2);
  col.rgb*=lookup(vertexColor,tri.x).rgb*bary.x+lookup(vertexColor,tri.y).rgb*bary.y+lookup(vertexColor,tri.z).rgb*bary.z;
  if(codes.x>0.)col.rgb*=pow(atlas(albedoMap,codes.x,uv),vec3(2.2));
  if(codes.y>0.){
    vec3 m=atlas(pbrMap,codes.y,uv);
    col.w*=m.g;em.w*=m.b;
  }
  if(codes.z>0.){
    vec2 p=vec2(b.w-a.w,v.w-u.w),q=vec2(c.w-a.w,w.w-u.w);
    float det=p.x*q.y-q.x*p.y;
    if(abs(det)>1e-12){
      vec3 t=(e*q.y-f*p.y)/det;
      t=normalize(t-n*dot(n,t));
      vec3 z=atlas(bumpMap,codes.z,uv)*2.-1.;
      z.xy*=lookup(dataMap,k+3).xy*.72;
      n=normalize(mat3(t,cross(n,t)*sign(det),n)*z);
    }
  }
  if(dot(n,-rd)<.025)n=ng;
  float tipo=dot(vec3(lookup(vertexColor,tri.x).a,lookup(vertexColor,tri.y).a,lookup(vertexColor,tri.z).a),bary);
  float brillo=mix(col.w,.23,smoothstep(1.65,2.65,tipo));
  return Surface(n,ng,col.xyz,clamp(em.w,0.,1.),clamp(brillo,.16,1.),em.rgb+col.xyz*codes.w,tipo);
}
vec3 brdf(Surface m,vec3 view,vec3 L){
  vec3 H=normalize(view+L);
  float V=max(dot(m.n,view),.001),T=max(dot(m.n,L),0.);
  float N=max(dot(m.n,H),0.),VH=clamp(dot(view,H),0.,1.);
  float a=m.rough*m.rough,a2=a*a;
  float d=N*N*(a2-1.)+1.;
  float D=a2/(PI*d*d);
  float Vis=.5/max(.00001,T*sqrt(V*V*(1.-a2)+a2)+V*sqrt(T*T*(1.-a2)+a2));
  vec3 F0=mix(vec3(.04),m.albedo,m.metal);
  vec3 F=F0+(1.-F0)*pow(1.-VH,5.);
  // Difusión envolvente rojiza en piel y brillo rasante en fibras. La capa de ojo conserva GGX.
  float skin=smoothstep(.35,.91,m.tejido)*(1.-smoothstep(1.18,1.79,m.tejido));
  float fur=smoothstep(.42,.93,-m.tejido);
  vec3 dif=vec3(T)+skin*vec3(.17,.064,.043)*(1.-T);
  vec3 sheen=fur*.085*sqrt(max(m.albedo,vec3(.008)))*pow(1.-V,2.)*sqrt(T);
  return (1.-F)*(1.-m.metal)*m.albedo*dif/PI+(F*D*Vis)*T+sheen;
}
vec3 illuminate(vec3 o,Surface m,vec3 view){
  vec3 result=vec3(0.);
  for(int l=0;l<lightCount;l++){
    vec4 src=lamps[l],tint=tints[l],target=aims[l];
    vec3 delta=src.w==0.?src.xyz:src.xyz-o;
    float len=length(delta);
    vec3 L=delta/max(.0001,len);
    float reach=src.w==0.?1000.:len;
    vec3 energy=tint.rgb;
    if(src.w!=0.)energy/=max(.02,len*len);
    if(src.w==2.)energy*=smoothstep(target.w,mix(target.w,1.,.47),dot(-L,target.xyz));
    L=normalize(L+frame(L)*vec3((estudio>0?discoR2(float(l)):disk())*tint.w/(src.w==0.?1.:max(.05,len)),0.));
    if(dot(L,m.n)<=0.||dot(L,m.ng)<-.02)continue;
    if(trace(o,L,reach,true).index>=0)continue;
    result+=brdf(m,view,L)*energy;
  }
  return result;
}
vec3 path(vec3 o,vec3 dir,out float depth){
  vec3 energy=vec3(1.),result=vec3(0.);
  depth=0.;
  float fog=0.;
  for(int i=0;i<12;i++){
    Hit hit=trace(o,dir,800.,false);
    if(hit.index<0){
      vec3 ambient=environment*mix(vec3(.17,.13,.12),vec3(.69,.85,1.1),clamp(.5+.5*dir.y,0.,1.));
      vec3 cielo=mix(sky*vec3(.59,.62,.9),sky*vec3(2.4,1.04,.78)+vec3(.084,.014,.006),
        exp(-abs(dir.y+.035)*11.));
      result+=energy*(i==0?cielo:ambient);
      break;
    }
    if(i==0){depth=hit.dist;fog=1.-exp(-haze*haze*depth*depth);}
    Surface m=materialAt(hit,dir);
    o+=dir*hit.dist+m.ng*.00028;
    if(i==0)result+=m.emission;
    else result+=energy*min(m.emission,vec3(2.));
    if(i==0 && dot(m.emission,m.emission)>(estudio>0?.24:6.))break;
    result+=energy*min(illuminate(o,m,-dir),i==0?vec3(24.):vec3(2.8));
    // Iluminación de estudio. Rebote difuso integrado en hemisferio y reflexión de suelo separada.
    if(estudio>0){
      float cenit=clamp(.5+.5*m.n.y,0.,1.);
      vec3 indirecta=m.albedo*(1.-m.metal)*environment*mix(vec3(.12,.068,.046),vec3(.245,.342,.47),cenit);
      result+=energy*indirecta;
      if(i!=0||bounces==1||m.metal<.22||m.n.y<.97||o.y>.06||m.rough>.4)break;
      float reflejo=.072+.22*pow(1.-clamp(-dot(dir,m.n),0.,1.),4.);
      vec3 espejo=reflect(dir,m.n);
      dir=normalize(espejo+frame(espejo)*vec3(.043*discoR2(11.),0.));
      if(dir.y<.0001)break;
      energy*=reflejo*vec3(.8,.92,1.);
      continue;
    }
    if(i+1>=bounces){
      // Cierre difuso aproximado del último rebote con irradiancia hemisférica.
      if(i>0)result+=energy*(1.-m.metal)*m.albedo*environment*mix(vec3(.047,.031,.023),vec3(.10,.133,.17),m.n.y*.5+.5);
      break;
    }
    vec3 f0=mix(vec3(.04),m.albedo,m.metal);
    float nv=clamp(-dot(dir,m.n),0.,1.);
    vec3 fresnel=f0+(1.-f0)*pow(1.-nv,5.);
    float pSpec=clamp((fresnel.r+fresnel.g+fresnel.b)/3.+m.metal*.27,.12,.87);
    if(rnd()<pSpec){
      float a=m.rough*m.rough,r=rnd(),phi=6.283185*rnd();
      float cosH=sqrt((1.-r)/(1.+(a*a-1.)*r));
      vec3 halfV=frame(m.n)*vec3(vec2(cos(phi),sin(phi))*sqrt(1.-cosH*cosH),cosH);
      dir=reflect(dir,halfV);
      energy*=fresnel/pSpec;
    }else{
      dir=hemi(m.n);
      energy*=m.albedo*(1.-m.metal)*(1.-fresnel)/(1.-pSpec);
    }
    if(dot(m.ng,dir)<.001)break;
    if(i>=1){
      float survival=clamp(max(energy.x,max(energy.y,energy.z)),.08,.88);
      if(rnd()>survival)break;
      energy/=survival;
    }
  }
  return mix(result,sky,fog);
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);
  state=uint(px.x*7151+px.y*153427+seed)^uint(pass+1)*1597334677u;
  float offset=fract(rnd()*.29+float(pass)*.618033989+float((px.x*97+px.y*19)%89)/89.);
  vec2 p=(gl_FragCoord.xy+vec2(offset,rnd())-.5-size*.5)*2./size.y;
  vec3 target=vec3(p*angle,-1.)*focus;
  centroMuestra=fract(fract(vec2(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)),dot(floor(gl_FragCoord.yx),vec2(.03445,.02377))))*vec2(52.982,43.452));
  vec3 shift=vec3((estudio>0?discoR2(19.):disk())*lens,0.);
  float depth;
  vec3 c=path(origin+basis*shift,normalize(basis*(target-shift)),depth);
  if(any(isnan(c))||any(isinf(c)))c=vec3(0.);
  fragColor=vec4(clamp(c,0.,12.),depth);
}`
export const finish=`precision highp float;
precision highp sampler2D;
out vec4 fragColor;
uniform sampler2D image;
uniform vec2 size;
uniform float gain,bloom,samples,filterStrength;
vec4 tap(vec2 p){return texture(image,p/size)/samples;}
vec3 tonemap(vec3 c){
  c=max(c,vec3(.0));
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  return pow(clamp(c,.0,1.),vec3(.454545));
}
void main(){
  vec2 p=gl_FragCoord.xy;
  vec4 c=tap(p);
  vec3 acc=vec3(0.),halo=vec3(0.);
  float sum=0.;
  float strength=filterStrength*min(1.,sqrt(26./samples));
  // Estimador robusto del centro. Reduce la influencia de una muestra aislada antes del bilateral.
  vec3 vecinos=vec3(0.);
  float cuenta=0.;
  for(int j=0;j<4;j++){
    vec4 k=tap(p+vec2(j==0?1:j==1?-1:0,j==2?1:j==3?-1:0));
    float w=exp(-abs(k.w-c.w)*65.);
    vecinos+=k.rgb*w;cuenta+=w;
  }
  vec3 patron=mix(c.rgb,vecinos/max(.01,cuenta),.58*strength*smoothstep(.4,2.6,cuenta));
  for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
    vec2 d=vec2(x,y);
    vec4 k=tap(p+d);
    float spatial=dot(d,d)*.31;
    vec3 delta=(patron-k.rgb)/(patron+k.rgb+.115);
    float sim=dot(delta,delta);
    float weight=exp(-spatial-sim*(1.15+.05*samples)-abs(c.w-k.w)*37.);
    acc+=weight*k.rgb;sum+=weight;
    vec3 b=tap(p+d*4.).rgb;
    halo+=max(vec3(0.),b-.87)*.04;
  }
  vec3 col=mix(c.rgb,acc/sum,clamp(strength,0.,1.))+bloom*halo;
  vec2 uv=p/size-.5;
  col*=1.-.52*dot(uv,uv);
  fragColor=vec4(tonemap(col*gain),1.);
}`
