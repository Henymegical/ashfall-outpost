import {volumeStarGLSL} from './volume-star-visual.js';
import {volumeBodyNormals,starBodyNormalGLSL} from './volume-star-normals.js';
import {starShadowGLSL,bindStarShadowUniforms} from './volume-star-shadow-map.js';
import {localSurfaceLightGLSL,localLampFacingGLSL,bindLocalSurfaceLight} from './volume-surface-light-field.js';
import {starTintHex} from './volume-star-visual.js';
import {fillBeltSlatVertices,BELT_SLAT_VERTEX_FLOATS} from './belt-track-geometry.js';
import {sampledActorCoverage} from './surface-occlusion.js';
import {buildingMeshModel,buildingMechanismModel,buildingMeshEligible,volumeBuildingMeshEligible} from './building-mesh-models.js';
import {basis,cameraSettings} from './projection.js';
import {PIXEL_SIZE} from './pixel-brush.js';
import {CELL} from '../shared/simulation/world.js';
import {projectVolumeModelVertex,sameVolumeBuildingProjection,warpVolumeBeltPoint,unwarpVolumeBeltPoint,resolveVolumeDirectProjection} from './volume-building-projection.js';

import {projectedVolumeModelTriangles,projectedVolumeModelBounds,volumeModelBoundsMayOverlap} from './volume-model-projection-cache.js';

// Experimental hybrid: render the rigid mesh directly on the game's GPU into
// a single small texture per type. Phaser composites that texture at the normal
// scene depth; no raster atlas, readback, additional canvas or per-prop rebuild.
const cache=new WeakMap();
export function meshEnabled(scene,kind,w,h){
  return scene.surfaceRelief&&(scene.volumeMode?volumeBuildingMeshEligible(kind,w,h):buildingMeshEligible(kind,w,h,CELL))&&!!scene.game.renderer?.gl&&
    new URLSearchParams(location.search).get('render')!=='2d';
}
const V=`precision highp float;
attribute vec3 aPosition,aNormal;attribute vec4 aColor;
uniform float uPhysical;uniform vec3 uPhysicalX;uniform vec3 uPhysicalY;uniform vec3 uPhysicalDepth;uniform vec3 uPhysicalW;
uniform vec2 uAxis;uniform float uTilt;uniform float uVertical;uniform vec2 uDepthAxis;uniform vec2 uExtent;uniform vec2 uOrigin;uniform float uDepthBias;
uniform float uLightingActive,uFallbackExposure,uShadowActive;uniform vec3 uLightOrigin,uLightX,uLightY,uLightZ,uStar;
varying vec4 vColor;varying vec3 vWorld,vNormal,vMaterialColor;varying float vDay,vLampFacing;
${volumeStarGLSL()}
${starBodyNormalGLSL}
${localLampFacingGLSL()}
void main(){
 float d=aPosition.x*uAxis.y+aPosition.y*uAxis.x;
 vec2 p=vec2(aPosition.x*uAxis.x-aPosition.y*uAxis.y,d*uTilt-aPosition.z*uVertical);
 // WebGL texture UV v=0 corresponds to the bottom row; store the image
 // top there so Phaser can sample it using the ordinary sprite orientation.
 if(uPhysical>.5){
  float w=1.0+dot(aPosition,uPhysicalW);
  vec2 offset=vec2(dot(aPosition,uPhysicalX),dot(aPosition,uPhysicalY));
  // The numerator and clip W come from the *same* planet camera as the
  // ground projection. Interpolation respects the physical depth axis.
  gl_Position=vec4((offset+uOrigin*w)/uExtent*2.0-w,dot(aPosition,uPhysicalDepth)/212.132034-uDepthBias*w,w);
 }else gl_Position=vec4((p+uOrigin)/uExtent*2.0-1.0,-dot(vec2(d,aPosition.z),uDepthAxis)/212.132034-uDepthBias,1.0);
 vColor=aColor;vWorld=vec3(0.,0.,1.);vNormal=vec3(0.,0.,1.);vMaterialColor=aColor.rgb;vDay=0.;vLampFacing=0.;
 if(uLightingActive>.5){vec3 p=uLightOrigin+uLightX*aPosition.x+uLightY*aPosition.y+uLightZ*aPosition.z;vWorld=p;vNormal=length(aNormal)>.5?worldBodyNormal(aNormal,uLightX,uLightY,uLightZ):normalize(uLightOrigin);vDay=starDay(normalize(uLightOrigin),uStar);vLampFacing=localLampFacing(p,vNormal);float shade=length(aNormal)>.5?starBodyShade(uLightOrigin,vNormal,uStar):1.;vColor.rgb=aColor.rgb*starObjectTint(normalize(uLightOrigin),uStar,0.)*shade*mix(1.,.77+.23*uFallbackExposure,vDay*(1.-uShadowActive));}
}`;
const F=`precision highp float;uniform float uLightingActive;varying vec4 vColor;varying vec3 vWorld,vNormal,vMaterialColor;varying float vDay,vLampFacing;
${starShadowGLSL()}
${localSurfaceLightGLSL()}
void main(){vec3 reflected=vColor.rgb;if(uLightingActive>.5){float visibility=starShadowVisibility(vWorld,normalize(vNormal));reflected*=mix(1.,.73+.27*visibility,vDay);reflected+=localSurfaceLight(vWorld)*(.20+.65*vMaterialColor)*vLampFacing;}gl_FragColor=vec4(clamp(reflected,0.,1.)*vColor.a,vColor.a);}`;
function program(gl){
 const p=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,V],[gl.FRAGMENT_SHADER,F]]){
   const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
   gl.attachShader(p,shader);gl.deleteShader(shader);
 }
 gl.bindAttribLocation(p,0,'aPosition');gl.bindAttribLocation(p,1,'aColor');gl.bindAttribLocation(p,2,'aNormal');gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 return {p,...Object.fromEntries(['LightingActive','FallbackExposure','LightOrigin','LightX','LightY','LightZ','Star','StarShadow','ShadowCenter','ShadowRight','ShadowUp','ShadowStar','ShadowActive','ShadowObserver','LocalField','LocalActive','LocalRadius','LocalSpan','LocalRadial','LocalRight','LocalForward','LampSources','LampCount'].map(k=>[k,gl.getUniformLocation(p,k==='LampSources'?'uLampSources[0]':'u'+k)])),physical:gl.getUniformLocation(p,'uPhysical'),physicalX:gl.getUniformLocation(p,'uPhysicalX'),physicalY:gl.getUniformLocation(p,'uPhysicalY'),physicalDepth:gl.getUniformLocation(p,'uPhysicalDepth'),physicalW:gl.getUniformLocation(p,'uPhysicalW'),axis:gl.getUniformLocation(p,'uAxis'),tilt:gl.getUniformLocation(p,'uTilt'),vertical:gl.getUniformLocation(p,'uVertical'),depthAxis:gl.getUniformLocation(p,'uDepthAxis'),extent:gl.getUniformLocation(p,'uExtent'),origin:gl.getUniformLocation(p,'uOrigin'),bias:gl.getUniformLocation(p,'uDepthBias')};
}
function context(scene){
 const renderer=scene.game.renderer,gl=renderer.gl;let c=cache.get(renderer);
 if(!c){
   c={renderer,gl,models:new Map(),shader:program(gl),neutral:null,draws:0};cache.set(renderer,c);
   // Phaser tells us when the context is restored. Polling isProgram /
   // isFramebuffer every camera step forces a GPU synchronization on ANGLE.
   const restore=()=>{
     c.shader=null;c.neutral=null;for(const m of c.models.values()){const yaw=m.yaw,phase=m.phase??0;m.fbo=null;m.yaw=NaN;m.phase=-1;draw(c,m,Number.isFinite(yaw)?yaw:cameraSettings.yaw,phase);}
   };
   renderer.on('restorewebgl',restore);
   scene.game.events.once('destroy',()=>{
     renderer.off('restorewebgl',restore);
     for(const m of c.models.values()){gl.deleteBuffer(m.buffer);if(m.normalBuffer)gl.deleteBuffer(m.normalBuffer);gl.deleteBuffer(m.shadowBuffer);gl.deleteBuffer(m.lineBuffer);if(m.motionBuffer)gl.deleteBuffer(m.motionBuffer);if(m.mechanismBuffer)gl.deleteBuffer(m.mechanismBuffer);if(m.mechanismNormalBuffer)gl.deleteBuffer(m.mechanismNormalBuffer);if(m.mechanismLineBuffer)gl.deleteBuffer(m.mechanismLineBuffer);gl.deleteFramebuffer(m.fbo);gl.deleteRenderbuffer(m.depth);}
     if(c.shader)gl.deleteProgram(c.shader.p);if(c.neutral)gl.deleteTexture(c.neutral);
   });
 }
 return c;
}
function upload(gl,data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;}
function allocate(c,m){
 const {gl}=c;m.buffer=upload(gl,m.model.vertices);m.normalBuffer=null;m.mechanismNormalBuffer=null;m.shadowBuffer=upload(gl,m.model.shadow);m.lineBuffer=upload(gl,m.model.lines);
 if(m.animated){m.motionBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,m.motionBuffer);m.motionData=new Float32Array(BELT_SLAT_VERTEX_FLOATS);gl.bufferData(gl.ARRAY_BUFFER,m.motionData.byteLength,gl.DYNAMIC_DRAW);m.phase=-1;}
 if(m.mechanism){m.mechanismBuffer=gl.createBuffer();m.mechanismLineBuffer=gl.createBuffer();m.mechanismKey=null;}
 m.fbo=gl.createFramebuffer();m.depth=gl.createRenderbuffer();
 gl.bindFramebuffer(gl.FRAMEBUFFER,m.fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,m.tex.webGLTexture,0);
 gl.bindRenderbuffer(gl.RENDERBUFFER,m.depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,m.width,m.height);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,m.depth);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Building mesh framebuffer incomplete');
}
function draw(c,m,yaw,phase=0,pitchValue=m.pitch??cameraSettings.pitch,mechanismState=m.mechanismState,physical=m.physical??null,lighting=null){
 const mechanismKey=m.mechanism?JSON.stringify(mechanismState??{}):null;
 const epsilon=m.dynamicPitch?.015:0,lit=Boolean(lighting?.axes&&lighting?.point&&lighting?.star),lightKey=lit?[...lighting.star.map(v=>Math.round(v*256)),lighting.shadow?.metrics?.updates??0,lighting.shadow?.frame?Math.round((lighting.shadow.strength??1)*20):0,lighting.localField?.field?.revision??0,Math.round((lighting.exposure??1)*20)].join(':'):'';
 if(m.fbo&&Math.abs(m.yaw-yaw)<=epsilon&&Math.abs((m.pitch??45)-pitchValue)<=epsilon&&(!m.animated||m.phase===phase)&&mechanismKey===m.mechanismKey&&lightKey===m.lightKey&&sameVolumeBuildingProjection(m.physical??null,physical))return;
 const {gl,renderer}=c;if(renderer.contextLost)return;
 // Called exclusively from scene create/update, never from an active draw.
 // Flush Phaser first, restore its state and never touch its camera target.
 renderer.pipelines.clear();
 // Scene updates happen outside camera rendering; use Phaser's tracked
 // target and viewport rather than synchronously querying the GPU.
 const previous=renderer.currentFramebuffer,vw=previous?.renderTexture?.width??renderer.width,vh=previous?.renderTexture?.height??renderer.height;
 try{
  if(!c.shader)c.shader=program(gl);
  if(!m.fbo)allocate(c,m);
  const a=basis(yaw),pitch=pitchValue*Math.PI/180,shader=c.shader;
  gl.bindFramebuffer(gl.FRAMEBUFFER,m.fbo);gl.viewport(0,0,m.width,m.height);
  gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.disable(gl.CULL_FACE);gl.colorMask(true,true,true,true);
  gl.depthMask(true);gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(shader.p);gl.uniform2f(shader.axis,a.c,a.s);gl.uniform1f(shader.tilt,Math.sin(pitch));gl.uniform1f(shader.vertical,Math.cos(pitch)/Math.SQRT1_2);gl.uniform2f(shader.depthAxis,Math.cos(pitch),Math.sin(pitch));gl.uniform2f(shader.extent,m.width*PIXEL_SIZE,m.height*PIXEL_SIZE);gl.uniform2f(shader.origin,m.ox*PIXEL_SIZE,m.oy*PIXEL_SIZE);
  gl.uniform1f(shader.physical,physical?1:0);if(physical){gl.uniform3fv(shader.physicalX,physical.x);gl.uniform3fv(shader.physicalY,physical.y);gl.uniform3fv(shader.physicalDepth,physical.depth);gl.uniform3fv(shader.physicalW,physical.w);}
  // Both samplers must have harmless complete textures even when lighting
  // is inactive: don't leave the FBO's own color texture bound for sampling.
  if(!c.neutral){c.neutral=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,c.neutral);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,c.neutral);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,c.neutral);gl.activeTexture(gl.TEXTURE0);
  gl.uniform1f(shader.bias,0);gl.uniform1f(shader.LightingActive,lit?1:0);gl.uniform1f(shader.FallbackExposure,lighting?.exposure??1);bindStarShadowUniforms(gl,shader,lit?lighting.shadow:null,0);bindLocalSurfaceLight(gl,shader,lit?lighting.localField:null,1,lit?lighting.lamps??[]:[]);
  if(lit){const a=lighting.axes;gl.uniform3fv(shader.LightOrigin,lighting.point);gl.uniform3fv(shader.LightX,a.chartX);gl.uniform3fv(shader.LightY,a.chartY);gl.uniform3fv(shader.LightZ,a.up.map(v=>v*Math.SQRT2));gl.uniform3fv(shader.Star,lighting.star);}
  const pass=(b,count,mode=gl.TRIANGLES,normals=null)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);if(lit&&normals){gl.bindBuffer(gl.ARRAY_BUFFER,normals);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,3,gl.FLOAT,false,0,0);}else{gl.disableVertexAttribArray(2);gl.vertexAttrib3f(2,0,0,0);}gl.drawArrays(mode,0,count/7);};
  if(!lit){gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);pass(m.shadowBuffer,m.model.shadow.length);}
  if(lit&&!m.normalBuffer)m.normalBuffer=upload(gl,volumeBodyNormals(m.model.vertices));gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.BLEND);pass(m.buffer,m.model.vertices.length,gl.TRIANGLES,m.normalBuffer);
  if(m.mechanism){
   if(m.mechanismKey!==mechanismKey){
    const detail=buildingMechanismModel(m.kind,m.w,m.h,m.bodyDir,mechanismState??{});
    m.mechanismVertices=detail?.vertices??new Float32Array(0);m.mechanismCount=m.mechanismVertices.length;m.mechanismLineCount=detail?.lines.length??0;
    gl.bindBuffer(gl.ARRAY_BUFFER,m.mechanismBuffer);gl.bufferData(gl.ARRAY_BUFFER,detail?.vertices??new Float32Array(0),gl.DYNAMIC_DRAW);
    if(lit||m.mechanismNormalBuffer){m.mechanismNormalBuffer??=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,m.mechanismNormalBuffer);gl.bufferData(gl.ARRAY_BUFFER,volumeBodyNormals(m.mechanismVertices),gl.DYNAMIC_DRAW);}
    gl.bindBuffer(gl.ARRAY_BUFFER,m.mechanismLineBuffer);gl.bufferData(gl.ARRAY_BUFFER,detail?.lines??new Float32Array(0),gl.DYNAMIC_DRAW);
    m.mechanismKey=mechanismKey;m.mechanismState=mechanismState;
   }
   if(m.mechanismCount){if(lit&&!m.mechanismNormalBuffer)m.mechanismNormalBuffer=upload(gl,volumeBodyNormals(m.mechanismVertices));pass(m.mechanismBuffer,m.mechanismCount,gl.TRIANGLES,m.mechanismNormalBuffer);}
  }
  // Depth-tested ink and bevel lines, offset only enough to avoid z-fighting.
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.uniform1f(shader.bias,.0015);gl.lineWidth(1);pass(m.lineBuffer,m.model.lines.length,gl.LINES);if(m.mechanismLineCount)pass(m.mechanismLineBuffer,m.mechanismLineCount,gl.LINES);
  if(m.animated){if(m.phase!==phase){fillBeltSlatVertices(m.dir,m.inDir,phase,m.motionData);gl.bindBuffer(gl.ARRAY_BUFFER,m.motionBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,m.motionData);m.phase=phase;}pass(m.motionBuffer,m.motionData.length,gl.LINES);}
  gl.disableVertexAttribArray(0);gl.disableVertexAttribArray(1);gl.disableVertexAttribArray(2);
  m.lit=lit;m.lightKey=lightKey;m.yaw=yaw;m.pitch=pitchValue;m.physical=physical;m.projected=null;m.draws++;c.draws++;
 }finally{
  gl.bindFramebuffer(gl.FRAMEBUFFER,previous?.webGLFramebuffer??null);gl.depthMask(true);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
  renderer.pipelines.rebind();gl.viewport(0,0,vw,vh);renderer.resetScissor();
 }
}
export function createBuildingMeshView(scene,kind,w,h,x,y,artHeight,options={},reuse=null){
 const c=context(scene),{gl,renderer}=c,key='gpu-building-inked-'+kind+'-'+w+'-'+h+(kind==='belt'?'-'+(options.dir??0)+'-'+(options.inDir??options.dir??0)+(options.bodyOnly?'-body':'')+(options.animated?'-animated':''):'-bodydir-'+(options.bodyDir??2))+(options.variant?'-'+options.variant:'')+(options.mechanism?'-mechanism':'');
 let m=c.models.get(key);
 if(!m){
   const radius=(Math.hypot(w,h)/2+18)*(options.physical?1.32:1),pitch=(options.pitch??cameraSettings.pitch)*Math.PI/180,dy=radius*(options.dynamicPitch?1:Math.max(Math.SQRT1_2,Math.sin(pitch)))+9,vertical=options.dynamicPitch?Math.SQRT2:Math.max(1,Math.cos(pitch)/Math.SQRT1_2);
   const ox=Math.ceil(radius/PIXEL_SIZE),oy=Math.ceil((dy+artHeight*vertical+18)/PIXEL_SIZE),width=2*ox,height=oy+Math.ceil((dy+18)/PIXEL_SIZE);
   const tex=renderer.createTexture2D(0,gl.NEAREST,gl.NEAREST,gl.CLAMP_TO_EDGE,gl.CLAMP_TO_EDGE,gl.RGBA,null,width,height,true,true,false);
   scene.textures.addGLTexture(key,tex);
   m={kind,w,h,users:new Set(),lastUsed:performance.now(),mechanism:Boolean(options.mechanism),mechanismKey:null,mechanismState:null,model:buildingMeshModel(kind,w,h,{...options,bodyOnly:options.bodyOnly||options.animated}),tex,width,height,ox,oy,yaw:NaN,draws:0,animated:kind==='belt'&&Boolean(options.animated),dir:options.dir??0,inDir:options.inDir??options.dir??0,phase:-1,bodyDir:options.bodyDir??2,variant:options.variant??null,pitch:options.pitch??cameraSettings.pitch,dynamicPitch:Boolean(options.dynamicPitch)};c.models.set(key,m);
 }
 draw(c,m,cameraSettings.yaw,0,options.pitch??m.pitch,m.mechanismState,options.physical??null);
 const view=reuse??scene.add.image(x,y,key);if(view.texture?.key!==key)view.setTexture(key);if(!reuse)view.setScale(PIXEL_SIZE);view.setOrigin(m.ox/m.width,m.oy/m.height);
 if(view.gpuMesh!==m){view.gpuMesh?.users?.delete(view);m.users.add(view);view.gpuMesh=m;}
 m.lastUsed=performance.now();
 if(!view.meshReleaseBound){view.meshReleaseBound=true;view.once('destroy',()=>{view.gpuMesh?.users?.delete(view);});}
 // The per-instance animated textures are stable while a structure exists.
 // Retire only old, truly unused textures; shared belts remain reusable.
 if(c.models.size>512){for(const [id,old] of c.models){if(c.models.size<=480)break;if(old.users?.size||performance.now()-old.lastUsed<30000)continue;
  for(const buffer of [old.buffer,old.normalBuffer,old.shadowBuffer,old.lineBuffer,old.motionBuffer,old.mechanismBuffer,old.mechanismNormalBuffer,old.mechanismLineBuffer])if(buffer)gl.deleteBuffer(buffer);
  if(old.fbo)gl.deleteFramebuffer(old.fbo);if(old.depth)gl.deleteRenderbuffer(old.depth);scene.textures.remove(id);c.models.delete(id);
 }}
 return view;
}
export function updateBuildingMeshView(view,yaw,time=0,pitch=null,mechanismState=null,physical=null,lighting=null){const m=view.gpuMesh;m.lastUsed=performance.now();draw(context(view.scene),m,yaw,m.animated?(Math.floor(Math.max(0,time)/33)*33/900)%1:0,pitch??m.pitch,mechanismState??m.mechanismState,physical,lighting);}
function projected(m){
 if(m.projected)return m.projected;
 const {c,s}=basis(m.yaw),pitch=(m.pitch??cameraSettings.pitch)*Math.PI/180,tilt=Math.sin(pitch),height=Math.cos(pitch)/Math.SQRT1_2,out=[];
 for(const v of [m.model.vertices,m.mechanismVertices??[]])for(let i=0;i<v.length;i+=21){
   const p=[];for(let j=i;j<i+21;j+=7)p.push(m.physical?projectVolumeModelVertex(m.physical,[v[j],v[j+1],v[j+2]]):[v[j]*c-v[j+1]*s,(v[j]*s+v[j+1]*c)*tilt-v[j+2]*height]);
   const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);out.push({p,l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys)});
 }return m.projected=out;
}
// The same local physical projection used by the direct mesh pass.
function projectedDirect(direct){
 if(direct.projected)return direct.projected;
 const physical=resolveVolumeDirectProjection(direct);if(!direct.model?.vertices||!physical)return [];
 return direct.projected=[...projectedVolumeModelTriangles(direct.model.vertices,physical,direct.zOffset??.30,true),...projectedVolumeModelTriangles(direct.mechanismVertices,physical,direct.zOffset??.30,false)];
}
export function meshActorCoverage(view,actor){
 const m=view.gpuMesh;if(!m)return 0;
 const ox=actor.x-view.x,oy=actor.y-view.y,spans=actor.occlusionSpans??[[-8,-31,8,0]];
 const left=ox+Math.min(...spans.map(s=>s[0])),right=ox+Math.max(...spans.map(s=>s[2])),top=oy+Math.min(...spans.map(s=>s[1])),bottom=oy+Math.max(...spans.map(s=>s[3]));
 const direct=view.volumeRigidPose;
 if(direct&&!direct.projected){const bounds=projectedVolumeModelBounds(direct.model?.vertices,direct.mechanismVertices,resolveVolumeDirectProjection(direct),direct.zOffset??.30);if(!volumeModelBoundsMayOverlap(bounds,left,right,top,bottom))return 0;}
 const triangles=(direct?projectedDirect(direct):projected(m)).filter(t=>t.r>=left&&t.l<=right&&t.b>=top&&t.t<=bottom);
 if(!triangles.length)return 0;
 const cross=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
 return sampledActorCoverage(spans,(dx,dy)=>{
  const x=ox+dx,y=oy+dy;
  for(const {p,l,r,t,b} of triangles){
   if(x<l||x>r||y<t||y>b)continue;
   const a=cross(p[0],p[1],x,y),d=cross(p[1],p[2],x,y),c=cross(p[2],p[0],x,y);
   if((a>=0&&d>=0&&c>=0)||(a<=0&&d<=0&&c<=0))return true;
  }return false;
 });
}
export const meshCoversActor=(view,actor)=>meshActorCoverage(view,actor)>.10;
// Hit the actual projected solid, excluding transparent texture margins and shadow.
// A shallow belt uses a shared texture but its precise local ground-plane
// matrix. The custom quad is still batched through Phaser's ordinary image
// pipeline, preserving alpha, depth order, pixel sampling and draw counts.
export function setVolumeBeltWarp(view,warp){
 view.volumeBeltWarp=warp;
 if(view.volumeBeltRenderBound)return;
 view.volumeBeltRenderBound=true;const original=view.renderWebGL;
 view.renderWebGL=(renderer,src,camera,parentMatrix)=>{
  if((src.volumeDirectBelt||src.volumeDirectRigid)&&src.scene.volumePlanet?.surfaceDepthReady){camera.addToRenderList?.(src);return;}
  const m=src.gpuMesh,matrix=src.volumeBeltWarp;if(!m||!matrix||parentMatrix){original.call(src,renderer,src,camera,parentMatrix);return;}
  const f=src.scaleX/PIXEL_SIZE,frame=src.frame,cm=camera.matrix,x=src.x-camera.scrollX,y=src.y-camera.scrollY;
  const corners=[[-m.ox,-m.oy,frame.u0,frame.v0],[-m.ox,m.height-m.oy,frame.u0,frame.v1],[m.width-m.ox,m.height-m.oy,frame.u1,frame.v1],[m.width-m.ox,-m.oy,frame.u1,frame.v0]].map(([u,v,tx,ty])=>{const [a,b]=warpVolumeBeltPoint(matrix,u*PIXEL_SIZE*f,v*PIXEL_SIZE*f);return [cm.getX(x+a,y+b),cm.getY(x+a,y+b),tx,ty];});
  const pipe=renderer.pipelines.set(src.pipeline,src);let unit=pipe.setGameObject(src);if(pipe.shouldFlush(6)){pipe.flush();unit=pipe.setGameObject(src);}
  const tint=(((Math.min(1,src.alpha*(camera.alpha??1))*255|0)<<24)|(src.volumeStarTint?starTintHex(src.volumeStarTint):0xffffff))>>>0;
  for(const i of [0,1,2,0,2,3]){const [a,b,u,v]=corners[i];pipe.batchVert(a,b,u,v,unit,src.volumeFog!==undefined?3+src.volumeFog:0,tint);}camera.addToRenderList?.(src);
 };
}
export function meshContainsScreenPoint(view,x,y){
 if(!view?.gpuMesh||!view.visible)return false;
 const scale=view.scaleX/PIXEL_SIZE;if(!(scale>0))return false;
 const dx=(x-view.x)/scale,dy=(y-view.y)/scale,c=Math.cos(view.rotation??0),s=Math.sin(view.rotation??0);x=dx*c+dy*s;y=-dx*s+dy*c;
 [x,y]=unwarpVolumeBeltPoint(view.volumeBeltWarp,x,y);
 const direct=view.volumeDirectBelt??view.volumeRigidPose,m=view.gpuMesh;
 // Conservative screen bound before expanding the actual triangles. The
 // dynamic-pitch texture extent includes the model's full radius/height;
 // a generous margin also covers slope, high zoom and the shallow belt warp.
 if(direct){const r=Math.max(m.width,m.height)*PIXEL_SIZE*1.6+12;if(Math.abs(x)>r||Math.abs(y)>r)return false;}
 else if(x< -m.ox*PIXEL_SIZE||x>(m.width-m.ox)*PIXEL_SIZE||y< -m.oy*PIXEL_SIZE||y>(m.height-m.oy)*PIXEL_SIZE)return false;
 const cross=(a,b)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
 for(const {p,l,r,t,b} of direct?projectedDirect(direct):projected(view.gpuMesh)){
  if(x<l||x>r||y<t||y>b)continue;const a=cross(p[0],p[1]),d=cross(p[1],p[2]),c=cross(p[2],p[0]);
  if((a>=0&&d>=0&&c>=0)||(a<=0&&d<=0&&c<=0))return true;
 }
 return false;
}
