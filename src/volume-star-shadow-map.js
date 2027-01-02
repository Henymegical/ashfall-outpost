import {VOLUME_CHUNK,vnorm,vscale,vsub,vlength,vdot} from '../shared/simulation/planet-volume.js';
const SIZE=512,SPAN=820,DEPTH=1100;
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function starShadowFrame(position,star){
 const right=vnorm(cross(Math.abs(star[1])>.9?[1,0,0]:[0,1,0],star)),up=vnorm(cross(star,right));
 // Stabilize projection on texels in world space, not in camera space.
 const size=SPAN*2/SIZE,snap=x=>Math.round(x/size)*size;
 const center=position.map((_,i)=>right[i]*snap(vdot(position,right))+up[i]*snap(vdot(position,up))+star[i]*snap(vdot(position,star)));
 return {center,right,up,star:[...star]};
}
// Fade casters before the streaming radius removes them. Distances are
// measured to the blocker in world space, not its receiver or camera zoom.
export const STAR_OBJECT_SHADOW_FADE=[480,650],STAR_TERRAIN_SHADOW_FADE=[650,850];
export function volumeShadowDistanceWeight(distance,object=true){const [start,end]=object?STAR_OBJECT_SHADOW_FADE:STAR_TERRAIN_SHADOW_FADE,t=Math.max(0,Math.min(1,(distance*distance-start*start)/(end*end-start*start)));return 1-t*t*(3-2*t);}
// A full lattice chunk is contained in its world-axis-aligned cell.
// The projection is linear, so its support extent on each star-frame axis
// proves a chunk outside a clip plane without touching individual triangles.
// This does not depend on camera visibility: behind-view shadow casters remain.
export function starShadowChunkIntersects(frame,center,extent=VOLUME_CHUNK*.5+2){
 if(!frame||!center)return true;
 const r=vsub(center,frame.center),support=axis=>extent*(Math.abs(axis[0])+Math.abs(axis[1])+Math.abs(axis[2]));
 for(const [axis,limit] of [[frame.right,SPAN],[frame.up,SPAN],[frame.star,DEPTH]])if(Math.abs(vdot(r,axis))>limit+support(axis))return false;
 return true;
}
export function starShadowProject(frame,point){const r=vsub(point,frame.center);return [vdot(r,frame.right)/SPAN*.5+.5,vdot(r,frame.up)/SPAN*.5+.5,.5-vdot(r,frame.star)/(DEPTH*2)];}
const vert=`attribute vec3 aPosition;uniform vec3 uCenter,uRight,uUp,uStar;void main(){vec3 p=aPosition-uCenter;gl_Position=vec4(dot(p,uRight)/${SPAN}.,dot(p,uUp)/${SPAN}.,-dot(p,uStar)/${DEPTH}.,1.);}`;
const frag=`precision highp float;uniform float uCaster;void main(){float z=min(.99999,gl_FragCoord.z);vec2 p=fract(z*vec2(1.,255.));p.x-=p.y/255.;gl_FragColor=vec4(p,uCaster,1.);}`;
export function volumeStarShadowShaderSources(){return {vertex:vert,fragment:frag};}
export const starShadowGLSL=()=>`
uniform sampler2D uStarShadow;uniform vec3 uShadowCenter,uShadowRight,uShadowUp,uShadowStar;uniform float uShadowActive;uniform vec3 uShadowObserver;
float starShadowVisibilityFiltered(vec3 point,vec3 normal,float terrainWeight){
 if(uShadowActive<.001)return 1.;vec3 r=point-uShadowCenter;
 vec2 uv=vec2(dot(r,uShadowRight),dot(r,uShadowUp))/${SPAN*2}.+.5;
 float edge=max(abs(uv.x-.5),abs(uv.y-.5));if(edge>.498)return 1.;
 float z=.5-dot(r,uShadowStar)/${DEPTH*2}.;
 // Terrain's coarse triangles still require their old conservative normal
 // offset. Actual casing/trunk occluders use a short independent bias; the
 // previous shared offset moved their shadow away from the contact point.
 float facing=max(.20,dot(normal,uShadowStar)),terrainBias=(5.0+5.0*(1.-facing)+2.5/facing)/${DEPTH*2}.,casterBias=(.65+.65*(1.-facing))/${DEPTH*2}.;
 vec2 slope=vec2(dot(normal,uShadowRight),dot(normal,uShadowUp))/facing;
 float lit=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
  vec2 sampleUV=(floor(uv*${SIZE}.)+vec2(float(i),float(j))+.5)/${SIZE}.;
  vec3 p=texture2D(uStarShadow,sampleUV).rgb;
  float plane=dot(slope,(sampleUV-uv)*${SPAN*2}.)/${DEPTH*2}.;
  float objectCaster=step(.5,p.b),bias=mix(terrainBias,casterBias,objectCaster);
  float visible=step(z+plane-bias,p.r+p.g/255.);
  if(visible>.5){lit+=1.;continue;}
  // A coarse ocean/planet proxy can lie below the true rock skin. Its
  // artificial triangles must not receive self-shadows from the closer
  // terrain lattice. Explicit object casters still project onto it.
  vec3 blocker=vec3((sampleUV-.5)*${SPAN*2}.,(.5-p.r-p.g/255.)*${DEPTH*2}.);
  vec3 delta=blocker-uShadowObserver;float d2=dot(delta,delta);
  float nearRange=mix(${STAR_TERRAIN_SHADOW_FADE[0]**2}.,${STAR_OBJECT_SHADOW_FADE[0]**2}.,objectCaster);
  float farRange=mix(${STAR_TERRAIN_SHADOW_FADE[1]**2}.,${STAR_OBJECT_SHADOW_FADE[1]**2}.,objectCaster);
  float distanceFade=1.-smoothstep(nearRange,farRange,d2);
  lit+=mix(1.,visible,max(objectCaster,terrainWeight)*distanceFade);
 }
 return mix(1.,mix(lit/9.,1.,smoothstep(.42,.495,edge)),clamp(uShadowActive,0.,1.));
}
float starShadowVisibility(vec3 point,vec3 normal){return starShadowVisibilityFiltered(point,normal,1.);}
`;
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
export function bindStarShadowUniforms(gl,u,shadow,unit=4){
 gl.uniform1i(u.StarShadow,unit);gl.uniform1f(u.ShadowActive,shadow?.frame?(shadow.strength??1):0);if(!shadow?.frame)return;const f=shadow.frame;gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,shadow.texture);gl.activeTexture(gl.TEXTURE0);gl.uniform3fv(u.ShadowCenter,f.center);gl.uniform3fv(u.ShadowRight,f.right);gl.uniform3fv(u.ShadowUp,f.up);gl.uniform3fv(u.ShadowStar,f.star);const rel=vsub(shadow.observer??f.center,f.center);gl.uniform3fv(u.ShadowObserver,[vdot(rel,f.right),vdot(rel,f.up),vdot(rel,f.star)]);
}
export function createVolumeStarShadowMap(gl,{preserveTarget=false,clock=()=>performance.now()}={}){
 const program=gl.createProgram(),v=compile(gl,gl.VERTEX_SHADER,vert),f=compile(gl,gl.FRAGMENT_SHADER,frag);gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const a=gl.getAttribLocation(program,'aPosition'),u=Object.fromEntries(['Center','Right','Up','Star','Caster'].map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const texture=gl.createTexture(),fbo=gl.createFramebuffer(),depth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,SIZE,SIZE);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);const supported=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
 const casterBuffer=gl.createBuffer();let casterRevision=-1,casterCount=0;
 let frame=null,observer=null,key='',last=-Infinity,active=false,strength=0,metrics={supported,size:SIZE,updates:0,drawCalls:0,triangles:0,submissionMs:0};
 return {texture,get observer(){return observer;},get frame(){return active?frame:null;},get strength(){return active?strength:0;},get metrics(){return {...metrics,active,strength:active?strength:0};},update(position,star,meshes,revision,enabled=true,casters=null,forcedFrame=null,targetState=null){
  const wasActive=active;observer=[...position];strength=typeof enabled==='number'?Math.max(0,Math.min(1,enabled||0)):enabled?1:0;active=supported&&strength>0;if(!active)return;
  revision=revision+':'+(casters?.revision??0);const now=clock(),forcedChanged=Boolean(forcedFrame&&frame!==forcedFrame),needs=!frame||revision!==key||(forcedFrame?forcedChanged:vlength(vsub(frame.center,position))>65||vdot(frame.star,star)<.99996);if(!needs||now-last<500&&frame&&wasActive&&!forcedChanged)return;
  const started=now,savedTarget=preserveTarget?(targetState?targetState.framebuffer:gl.getParameter(gl.FRAMEBUFFER_BINDING)):null,savedViewport=preserveTarget?(targetState?targetState.viewport:gl.getParameter(gl.VIEWPORT)):null,savedScissor=preserveTarget&&!targetState?gl.isEnabled(gl.SCISSOR_TEST):false,savedStencil=preserveTarget&&!targetState?gl.isEnabled(gl.STENCIL_TEST):false;frame=forcedFrame??starShadowFrame(position,star);key=revision;last=now;gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,SIZE,SIZE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.clearColor(1,1,0,1);gl.clearDepth(1);gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.colorMask(true,true,true,true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
  for(const k of ['Center','Right','Up','Star'])gl.uniform3fv(u[k],frame[k.toLowerCase()]);let draws=0,triangles=0,culledChunks=0;gl.uniform1f(u.Caster,0);
  for(const m of meshes){if(!m.count||vlength(vsub(m.center??position,position))>1800)continue;if(!starShadowChunkIntersects(frame,m.center)){culledChunks++;continue;}gl.bindBuffer(gl.ARRAY_BUFFER,m.buffers[0]);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,m.count);draws++;triangles+=m.count/3;}
  if(casters?.positions){gl.uniform1f(u.Caster,1);if(casterRevision!==casters.revision){casterRevision=casters.revision;casterCount=casters.positions.length/3;gl.bindBuffer(gl.ARRAY_BUFFER,casterBuffer);gl.bufferData(gl.ARRAY_BUFFER,casters.positions,gl.STATIC_DRAW);}if(casterCount){gl.bindBuffer(gl.ARRAY_BUFFER,casterBuffer);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,casterCount);draws++;triangles+=casterCount/3;}}
  gl.disableVertexAttribArray(a);gl.bindFramebuffer(gl.FRAMEBUFFER,savedTarget);if(savedViewport)gl.viewport(...savedViewport);if(targetState?.restoreState)targetState.restoreState();else if(preserveTarget){if(savedScissor)gl.enable(gl.SCISSOR_TEST);if(savedStencil)gl.enable(gl.STENCIL_TEST);}metrics={...metrics,updates:metrics.updates+1,drawCalls:draws,triangles,culledChunks,submissionMs:clock()-started};
 },destroy(){gl.deleteBuffer(casterBuffer);gl.deleteFramebuffer(fbo);gl.deleteRenderbuffer(depth);gl.deleteTexture(texture);gl.deleteProgram(program);}};
}
