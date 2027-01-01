import {VOLUME_CHUNK,vsub,vlength,vdot} from '../shared/simulation/planet-volume.js';

// A helmet light is a bounded visual point emitter, not a screen-centred
// gradient. Six small depth faces share the existing physical rock meshes.
const SIZE=128,FAR=300,NEAR=.75,HALF=VOLUME_CHUNK/2;
export const CAVE_POINT_SHADOW_FACES=Object.freeze([
 {dir:[1,0,0],right:[0,0,-1],up:[0,-1,0]},
 {dir:[-1,0,0],right:[0,0,1],up:[0,-1,0]},
 {dir:[0,1,0],right:[1,0,0],up:[0,0,1]},
 {dir:[0,-1,0],right:[1,0,0],up:[0,0,-1]},
 {dir:[0,0,1],right:[1,0,0],up:[0,-1,0]},
 {dir:[0,0,-1],right:[-1,0,0],up:[0,-1,0]},
]);
// CPU counterpart of textureCube orientation, useful for regression tests.
export function cavePointShadowUV(direction){const a=direction.map(Math.abs),axis=a[0]>=a[1]&&a[0]>=a[2]?0:a[1]>=a[2]?1:2,face=axis*2+(direction[axis]<0?1:0),f=CAVE_POINT_SHADOW_FACES[face],z=vdot(direction,f.dir);return {face,u:vdot(direction,f.right)/z*.5+.5,v:vdot(direction,f.up)/z*.5+.5};}
// Chunks are axis-aligned cubes, as are all six face bases. Test their
// real AABB against the light sphere and the face's four diagonal planes.
export function caveShadowChunkInRange(center,source){const r=vsub(center,source);return r.reduce((sum,n)=>sum+Math.max(0,Math.abs(n)-HALF)**2,0)<FAR**2;}
export function caveShadowChunkInFace(center,source,face){const r=vsub(center,source),z=vdot(r,face.dir);return z+HALF>=NEAR&&z-HALF<=FAR&&Math.abs(vdot(r,face.right))<=z+2*HALF&&Math.abs(vdot(r,face.up))<=z+2*HALF;}
const vert=`attribute vec3 aPosition;uniform vec3 uSource,uFace,uRight,uUp;varying vec3 vRay;void main(){vRay=aPosition-uSource;float z=dot(vRay,uFace);gl_Position=vec4(dot(vRay,uRight),dot(vRay,uUp),(${(FAR+NEAR).toFixed(2)}/${(FAR-NEAR).toFixed(2)})*z-(${(2*FAR*NEAR).toFixed(2)}/${(FAR-NEAR).toFixed(2)}),z);}`;
const frag=`precision highp float;varying vec3 vRay;void main(){float z=min(.99999,length(vRay)/${FAR}.);vec2 p=fract(z*vec2(1.,255.));p.x-=p.y/255.;gl_FragColor=vec4(p,0.,1.);}`;
export const caveHeadShadowGLSL=()=>`
uniform samplerCube uCaveHeadShadow;uniform vec3 uCaveShadowSource,uHeadSource,uHeadForward;uniform float uCaveShadowActive,uHeadActive;
float caveDepthSample(vec3 ray){vec2 p=textureCube(uCaveHeadShadow,ray).rg;return p.r+p.g/255.;}
float caveHeadVisibility(vec3 point,vec3 normal){
 if(uCaveShadowActive<.5)return 1.;vec3 r=point-uCaveShadowSource;float d=length(r);if(d<5.||d>${FAR}.)return 1.;vec3 dir=r/d;
 vec3 tangent=normalize(cross(dir,abs(dir.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))),bitangent=cross(dir,tangent);
 float bias=(3.0+4.0*(1.-max(0.,dot(normal,-dir))))/${FAR}.;float z=d/${FAR}.;float lit=step(z-bias,caveDepthSample(dir));
 float s=1.2/${SIZE}.;lit+=step(z-bias,caveDepthSample(normalize(dir+tangent*s)));lit+=step(z-bias,caveDepthSample(normalize(dir-tangent*s)));lit+=step(z-bias,caveDepthSample(normalize(dir+bitangent*s)));lit+=step(z-bias,caveDepthSample(normalize(dir-bitangent*s)));
 // The moving helmet never snaps to a cached light position. Only its
 // visibility fades when it moved farther than the current shadow cache.
 float reliable=(1.-smoothstep(13.,31.,distance(uHeadSource,uCaveShadowSource)))*(1.-smoothstep(${(FAR*.83).toFixed(1)},${FAR}.,d));return mix(1.,lit*.2,reliable);
}
// Common direct-light response, used by terrain, minerals, water, decor and
// particles. Direction inclines slightly towards the floor, independently
// from the camera. The soft side fill preserves the readable expedition view.
vec2 caveHeadIrradiance(vec3 point,vec3 normal,float incidenceWeight){
 if(uHeadActive<.5)return vec2(0.);vec3 delta=point-uHeadSource;float d=length(delta);if(d>=260.)return vec2(0.);
 vec3 ray=delta/max(.001,d),radial=normalize(uHeadSource),heading=normalize(uHeadForward-radial*.24);
 float incidence=max(0.,dot(normal,-ray)),beam=.42+.58*smoothstep(-.18,.82,dot(ray,heading));
 float fall=exp(-d/145.)*(1.-smoothstep(185.,260.,d));
 return vec2(fall*beam*mix(1.,.35+.65*incidence,incidenceWeight)*caveHeadVisibility(point,normal),incidence);
}
`;
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
export function createVolumeCaveHeadShadow(gl){
 const program=gl.createProgram(),v=compile(gl,gl.VERTEX_SHADER,vert),f=compile(gl,gl.FRAGMENT_SHADER,frag);gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const a=gl.getAttribLocation(program,'aPosition'),u=Object.fromEntries(['Source','Face','Right','Up'].map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const texture=gl.createTexture(),fbo=gl.createFramebuffer(),depth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_CUBE_MAP,texture);for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_CUBE_MAP,p,gl.NEAREST);for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_CUBE_MAP,p,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,SIZE,SIZE);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X,texture,0);const supported=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);gl.bindTexture(gl.TEXTURE_CUBE_MAP,null);
 let cachedSource=null,cachedMeshes=[],key=-1,last=-Infinity,active=false,metrics={supported,size:SIZE,updates:0,drawCalls:0,triangles:0,submissionMs:0};
 return {texture,get source(){return active?cachedSource:null;},get metrics(){return {...metrics,active};},update(source,meshes,revision,enabled){
  active=supported&&enabled;if(!active)return;const now=performance.now(),moved=!cachedSource||vlength(vsub(cachedSource,source))>12;if(!moved&&revision===key||now-last<650&&cachedSource)return;
  // Far chunk streaming must not invalidate an unchanged local light map.
  const near=[...meshes].filter(m=>m.count&&caveShadowChunkInRange(m.center??source,source));
  if(!moved&&cachedMeshes.length===near.length&&near.every((m,i)=>m===cachedMeshes[i])){key=revision;return;}
  const started=now;last=now;cachedSource=[...source];cachedMeshes=near;key=revision;
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,SIZE,SIZE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.colorMask(true,true,true,true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.clearColor(1,1,0,1);gl.clearDepth(1);gl.useProgram(program);gl.uniform3fv(u.Source,source);let drawCalls=0,triangles=0;
  // Take all solid near chunks, never the player-facing visual cross-section.
  for(let i=0;i<6;i++){const face=CAVE_POINT_SHADOW_FACES[i];gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,texture,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform3fv(u.Face,face.dir);gl.uniform3fv(u.Right,face.right);gl.uniform3fv(u.Up,face.up);
   for(const m of near){if(!caveShadowChunkInFace(m.center??source,source,face))continue;gl.bindBuffer(gl.ARRAY_BUFFER,m.buffers[0]);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,m.count);drawCalls++;triangles+=m.count/3;}
  }gl.disableVertexAttribArray(a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);metrics={...metrics,updates:metrics.updates+1,drawCalls,triangles,submissionMs:performance.now()-started};
 },destroy(){gl.deleteFramebuffer(fbo);gl.deleteRenderbuffer(depth);gl.deleteTexture(texture);gl.deleteProgram(program);}};
}
export function bindCaveHeadShadow(gl,u,shadow,source,unit=5){gl.uniform1i(u.CaveHeadShadow,unit);gl.uniform3fv(u.HeadSource,source);gl.uniform1f(u.CaveShadowActive,shadow?.source?1:0);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_CUBE_MAP,shadow?.texture??null);gl.activeTexture(gl.TEXTURE0);gl.uniform3fv(u.CaveShadowSource,shadow?.source??source);}

// A complete white cubemap keeps the sampler valid even when a device cannot
// create the real shadow program. The local light still works without it.
export function createCaveHeadShadowFallback(gl){
 const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_CUBE_MAP,texture);
 for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,0,255]));
 gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.bindTexture(gl.TEXTURE_CUBE_MAP,null);
 return {texture,source:null,metrics:{supported:false,active:false,updates:0},update(){},destroy(){gl.deleteTexture(texture);}};
}

export const CAVE_HEAD_LIGHT_UNIFORMS=['HeadActive','HeadForward','HeadSource','CaveHeadShadow','CaveShadowSource','CaveShadowActive'];
export function bindCaveHeadLighting(gl,u,shadow,source,heading){gl.uniform1f(u.HeadActive,source?1:0);gl.uniform3fv(u.HeadForward,heading??[1,0,0]);bindCaveHeadShadow(gl,u,shadow,source??[0,0,1]);}
