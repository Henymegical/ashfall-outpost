import {volumeLocalCameraApertureGLSL,volumeLocalCameraApertureUniforms,createVolumeCameraMaskTexture} from './volume-local-camera-aperture.js';
import {volumeClipDepthGLSL,volumeBackdropDepthRange} from './volume-projection-depth.js';
import {volumeLodSeamGLSL,volumePreparedMouthGLSL} from './volume-lod-seam.js';
import {WALK_MASK_START,WALK_MASK_FULL,WALK_ROOF_END} from './volume-section-view.js';
import {createSurfaceLightTexture} from './volume-surface-light-field.js';
import {createVolumeStarShadowMap,starShadowChunkIntersects} from './volume-star-shadow-map.js';
import {starTintHex} from './volume-star-visual.js';
import {createVolumeOreDepthPacket} from './volume-ore-depth.js';
import {planetScreenRay,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vdot,vsub,vscale,vnorm,vlength,vadd,sampleVolumeDensity,createVolumeLocalDensitySampler,volumeGuaranteedAirRadius,VOLUME_VOXEL} from '../shared/simulation/planet-volume.js';
// A depth-only rendering of the very triangles already presented by the
// terrain canvas. This is a migration bridge: no physics ray per sprite,
// no readPixels/canvas transfer, no depth based solely on distance to hero.
// It runs in Phaser's current target after camera post-FX setup, so its
// depth test works both with and without bloom/grade enabled.
const vertex=`
attribute vec3 aPosition;
uniform vec3 uEye,uView,uRight,uUp;
uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective,uMode;
uniform vec4 uMouthCuts[2];
varying vec3 vWorld;
${volumeClipDepthGLSL}
void main(){
 vec3 r=aPosition-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,volumeClipZ(z,w,uNear,uFar,uDistance,uPerspective,0.),w);vWorld=aPosition;
}`;
const fragment=`
precision highp float;varying vec3 vWorld;uniform vec3 uPlayer,uSectionCenter,uCutSlope,uCutRear,uView;
uniform float uMode,uMeshFade,uCut,uDepth,uCutaway,uRoof,uCavePass,uWalkSection,uSectionBase,uSectionSide,uSectionStep;
uniform vec3 uSectionRadial,uSectionRight,uSectionForward;uniform sampler2D uSectionRoof;
uniform vec4 uMouthCuts[2];
${volumeLodSeamGLSL()}
${volumePreparedMouthGLSL()}
${volumeLocalCameraApertureGLSL()}
float h(vec3 p){p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 if(uCameraMask.w>=1.&&volumeCameraConnected(vWorld)<.5)discard;
 if(uMode<1.5&&uCameraAperture.w>0.&&volumeLocalCameraAperture(vWorld)>h(floor(vWorld/3.2)))discard;
 if(uMode>.5&&uMode<1.5){if(volumePreparedMouthCoverage(vWorld)>.5)discard;}
 if(uMode>2.5){gl_FragColor=vec4(0.);return;} // true opaque ore packet
 if(uCavePass>.5){
  // Match the exact rock/cap visibility in the world color pass, including
  // the camera-only cut through the connected walk aperture. Black sealed
  // rock still writes depth, just as in the actual terrain renderer.
  if(uMode>1.5){if(uCutaway<.48||uDepth<50.)discard;if(uWalkSection>.5&&smoothstep(.48,.70,uCutaway)<h(floor(vWorld/3.2)))discard;gl_FragColor=vec4(0.);return;}
  if(uMode>.5&&uCutaway>.92)discard;
  if(uMode<.5&&uWalkSection<.5&&uCutaway>.97&&distance(vWorld,uPlayer)>345.){gl_FragColor=vec4(0.);return;}
  if(uMode<.5&&uCutaway>.06&&uWalkSection<.5&&uMeshFade<.999&&distance(vWorld,uPlayer)>190.&&h(floor(vWorld/3.2))>uMeshFade)discard;
  float height=length(vWorld)-length(uSectionCenter)-dot(vWorld-uSectionCenter,uCutSlope)-clamp(dot(vWorld-uSectionCenter,uCutRear),0.,100.)*.26,roof=uRoof,coverage=1.;
  if(uWalkSection>.5){float d=dot(vWorld,uSectionRadial);vec2 chart=vec2(dot(vWorld,uSectionRight),dot(vWorld,uSectionForward))/max(1.,d)*uSectionBase/uSectionStep;vec2 uv=chart/uSectionSide+vec2(.5);vec4 f=texture2D(uSectionRoof,uv);height=length(vWorld)-(uSectionBase+2.*(f.r*255.-127.));roof=0.;coverage=f.g*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);}
  float connectedBlend=smoothstep(${WALK_MASK_START},${WALK_MASK_FULL},uCutaway),roofEnd=mix(.88,${WALK_ROOF_END},uWalkSection),clipRoof=roof+300.*(1.-smoothstep(.10,roofEnd,uCutaway)),fade=smoothstep(clipRoof-4.,clipRoof+5.,height)*step(.06,uCutaway);
  if(uWalkSection>.5&&uMode<.5&&coverage<.025&&connectedBlend>h(floor(vWorld/3.2)))discard;
  if(uMode<1.5&&uCutaway>.06&&((uCutaway>.92&&height>roof+.5)||(uCutaway<=.92&&fade>h(floor(vWorld/3.2)))))discard;
  gl_FragColor=vec4(0.);return;
 }

 if(uMode<.5&&uCutaway>.06&&uMeshFade<.999&&distance(vWorld,uPlayer)>190.&&h(floor(vWorld/3.2))>uMeshFade)discard;
 float height=length(vWorld)-length(uSectionCenter)-dot(vWorld-uSectionCenter,uCutSlope)-clamp(dot(vWorld-uSectionCenter,uCutRear),0.,100.)*.26;
 float clipRoof=uRoof+300.*(1.-smoothstep(.10,.88,uCutaway));
 float fade=smoothstep(clipRoof-4.,clipRoof+5.,height)*step(.06,uCutaway);
 if(fade>h(floor(vWorld/3.2)))discard;
 float depth=max(0.,3072.-length(vWorld));

 gl_FragColor=vec4(0.);
}`;
// Physical full-chunk depth requires no alpha test at all. A separate
// fragment program (rather than a uniform branch containing discard) lets
// GPUs use normal early depth rejection for the dominant opaque pass.
const opaqueFragment=`precision highp float;void main(){gl_FragColor=vec4(0.);}`;
export function volumeSurfaceDepthShaderSources(){return {vertex,fragment};}
export function volumeOpaqueDepthShaderSources(){return {vertex,fragment:opaqueFragment};}
export function volumeOpaqueDepthEligible(mode,cut,walk,aperture,mask){return mode===0&&cut<.06&&!walk&&!(aperture?.center?.[3]>0)&&!mask;}

function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function makeDepthProgram(gl,fragmentSource){const p=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragmentSource);gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
const lensNames=['Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective'];
function bindDepthLens(gl,u,c){gl.uniform3fv(u.Eye,c.eye);gl.uniform3fv(u.View,c.view);gl.uniform3fv(u.Right,c.right);gl.uniform3fv(u.Up,c.up);gl.uniform2f(u.Size,c.width,c.height);gl.uniform1f(u.Scale,c.scale);gl.uniform1f(u.Near,c.near);gl.uniform1f(u.Far,c.far);gl.uniform1f(u.Distance,c.distance);gl.uniform1f(u.Perspective,c.perspective??1);}
export function createVolumeSurfaceDepthPass(scene,state){
 const renderer=scene.game.renderer,gl=renderer.gl;if(!gl)return null;
 const program=makeDepthProgram(gl,fragment);let opaqueProgram=null,opaqueAttr=-1,opaqueLens=null;try{opaqueProgram=makeDepthProgram(gl,opaqueFragment);opaqueAttr=gl.getAttribLocation(opaqueProgram,'aPosition');opaqueLens=Object.fromEntries(lensNames.map(k=>[k,gl.getUniformLocation(opaqueProgram,'u'+k)]));}catch(e){if(opaqueProgram)gl.deleteProgram(opaqueProgram);opaqueProgram=null;console.warn('Opaque depth optimization fallback',e.message);}
 const attr=gl.getAttribLocation(program,'aPosition'),u=Object.fromEntries(['Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Mode','MouthCuts','CameraAperture','CameraApertureAxis','CameraMask','CameraMaskTexture','EditedChunks','Player','MeshFade','ChunkMin','ChunkEdgeLow','ChunkEdgeHigh','Cut','Depth','Cutaway','Roof','SectionCenter','CutSlope','CutRear','CavePass','WalkSection','SectionRoof','SectionBase','SectionSide','SectionStep','SectionRadial','SectionRight','SectionForward'].map(k=>[k,gl.getUniformLocation(program,k==='MouthCuts'?'uMouthCuts[0]':k==='EditedChunks'?'uEditedChunks[0]':'u'+k)]));
 let starShadow=null;try{starShadow=createVolumeStarShadowMap(gl,{preserveTarget:true});}catch(e){console.warn('Star shadow receiver fallback',e.message);}state.phaserStarShadow=starShadow;const localField=createSurfaceLightTexture(gl);state.phaserSurfaceLight=localField;
 const cache=new Map(),orePacket=createVolumeOreDepthPacket();let frame=0,oreBuffer=gl.createBuffer(),oreRevision=-1,roofSource=null;const roofTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,roofTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([127,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);
 const cameraMaskTexture=createVolumeCameraMaskTexture(gl);
 const pre=scene.add.graphics().setDepth(-20000).setName('volume-terrain-depth-prepass');
 pre.renderWebGL=(r)=>{
  state.surfaceDepthReady=false;if(state.surfaceDepthPipeline)state.surfaceDepthPipeline.surfaceDepthEnabled=false;const c=state.camera,g=state.renderer.surfaceDepthGeometry;if(!g||!c||r.contextLost){state.surfaceDepthMetrics={active:false,triangles:0,uploads:0};return;}
  frame++;const start=performance.now();let uploads=0,triangles=0,drawCalls=0,oreTriangles=0,opaqueDrawCalls=0;let boundAttr=attr,opaqueBound=false;
  // Called as the first object of the scene, not during the terrain pass
  // or before Phaser binds the camera's post-processing framebuffer.
  r.pipelines.clear();
  try{
   gl.depthRange(0,1);localField.update(state.surfaceLightField);const shadow=state.renderer.shadowGeometry;if(starShadow&&shadow){
    const candidates=function*(){for(const m of shadow.meshes){if(!m.positions?.length||!starShadowChunkIntersects(shadow.frame,m.center))continue;let b=cache.get(m.positions);if(!b){b={buffer:gl.createBuffer(),frame};gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferData(gl.ARRAY_BUFFER,m.positions,gl.STATIC_DRAW);cache.set(m.positions,b);uploads++;}b.frame=frame;yield {center:m.center,count:m.positions.length/3,buffers:[b.buffer]};}};
    const target=r.currentFramebuffer;
    // Phaser knows its current render target. Avoid reading GPU state back
    // just to restore it; reset its own scissor for narrow/mobile viewports.
    const targetState={framebuffer:target?.webGLFramebuffer??null,viewport:[0,0,target?.renderTexture?.width??r.width,target?.renderTexture?.height??r.height],restoreState(){r.resetScissor?.();if(r.hasActiveStencilMask?.())gl.enable(gl.STENCIL_TEST);else gl.disable(gl.STENCIL_TEST);}};
    starShadow.update(state.actor.position,c.starDirection,candidates(),shadow.revision,c.starShadows!==false&&shadow.active?(shadow.strength??1):0,shadow.casters,shadow.frame,targetState);
   }
   gl.colorMask(false,false,false,false);gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);
   gl.useProgram(program);bindDepthLens(gl,u,c);
   gl.uniform3fv(u.Player,state.actor.position);gl.uniform1f(u.Depth,g.depth);gl.uniform1f(u.Cut,g.cut);gl.uniform1f(u.Cutaway,g.renderCutaway??c.cutaway??0);gl.uniform1f(u.Roof,g.roof);gl.uniform3fv(u.SectionCenter,g.center);gl.uniform3fv(u.CutSlope,g.slope);gl.uniform3fv(u.CutRear,g.rear);gl.uniform4fv(u.MouthCuts,g.mouthCuts);gl.uniform4fv(u.EditedChunks,g.editedChunks??new Float32Array(64));const cameraAperture=g.cameraAperture??volumeLocalCameraApertureUniforms(c);gl.uniform4fv(u.CameraAperture,cameraAperture.center);gl.uniform4fv(u.CameraApertureAxis,cameraAperture.axis);cameraMaskTexture.bind(g.cameraMask,u.CameraMask,u.CameraMaskTexture);gl.uniform1f(u.CavePass,g.cave?1:0);gl.uniform1f(u.WalkSection,g.walk?1:0);gl.uniform1i(u.SectionRoof,2);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,roofTexture);
   if(g.walk){const {aperture:a,pixels}=g.walk;if(roofSource!==a&&pixels){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,a.side,a.side,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);roofSource=a;uploads++;}gl.uniform1f(u.SectionBase,a.base);gl.uniform1f(u.SectionSide,a.side);gl.uniform1f(u.SectionStep,a.step);gl.uniform3fv(u.SectionRadial,a.radial);gl.uniform3fv(u.SectionRight,a.right);gl.uniform3fv(u.SectionForward,a.forward);}gl.activeTexture(gl.TEXTURE0);
   const cut=g.renderCutaway??c.cutaway??0,selectDepthProgram=opaque=>{if(opaque===opaqueBound)return;gl.disableVertexAttribArray(boundAttr);opaqueBound=opaque;boundAttr=opaque?opaqueAttr:attr;gl.useProgram(opaque?opaqueProgram:program);if(opaque)bindDepthLens(gl,opaqueLens,c);};
   for(const m of g.meshes){
    if(!m.positions?.length)continue;let b=cache.get(m.positions);if(!b){b={buffer:gl.createBuffer(),frame};gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferData(gl.ARRAY_BUFFER,m.positions,gl.STATIC_DRAW);cache.set(m.positions,b);uploads++;}b.frame=frame;
    const opaque=Boolean(opaqueProgram)&&volumeOpaqueDepthEligible(m.mode,cut,g.walk,cameraAperture,g.cameraMask);selectDepthProgram(opaque);
    gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.enableVertexAttribArray(boundAttr);gl.vertexAttribPointer(boundAttr,3,gl.FLOAT,false,0,0);if(opaque)opaqueDrawCalls++;else{gl.uniform1f(u.Mode,m.mode);gl.uniform1f(u.MeshFade,m.fade);if(m.seam){gl.uniform3fv(u.ChunkMin,m.seam.min);gl.uniform3fv(u.ChunkEdgeLow,m.seam.low);gl.uniform3fv(u.ChunkEdgeHigh,m.seam.high);}}
    if(m.mode>.5&&m.mode<1.5){gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.depthRange(...volumeBackdropDepthRange(c));try{gl.drawArrays(gl.TRIANGLES,0,m.positions.length/3);}finally{gl.depthRange(0,1);}}else{gl.disable(gl.CULL_FACE);gl.drawArrays(gl.TRIANGLES,0,m.positions.length/3);}triangles+=m.positions.length/9;drawCalls++;
   }
   const ore=orePacket(g.ores);oreTriangles=ore.positions.length/9;
   if(oreTriangles){
    selectDepthProgram(false);gl.bindBuffer(gl.ARRAY_BUFFER,oreBuffer);if(oreRevision!==ore.revision){gl.bufferData(gl.ARRAY_BUFFER,ore.positions,gl.DYNAMIC_DRAW);oreRevision=ore.revision;uploads++;}
    gl.vertexAttribPointer(attr,3,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(attr);gl.uniform1f(u.Mode,3);gl.disable(gl.CULL_FACE);gl.drawArrays(gl.TRIANGLES,0,ore.positions.length/3);triangles+=oreTriangles;drawCalls++;
   }
   for(const [data,b] of cache)if(frame-b.frame>180){gl.deleteBuffer(b.buffer);cache.delete(data);}
   state.surfaceDepthReady=drawCalls>0;if(state.surfaceDepthPipeline){state.surfaceDepthPipeline.surfaceDepthEnabled=state.surfaceDepthReady;state.surfaceDepthPipeline.volumeDepthCamera=c;}
  }finally{gl.depthRange(0,1);gl.disableVertexAttribArray(boundAttr);gl.disable(gl.CULL_FACE);gl.colorMask(true,true,true,true);gl.depthMask(false);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);r.pipelines.rebind();gl.depthMask(true);}
  state.surfaceDepthMetrics={active:state.surfaceDepthReady,cave:Boolean(g.cave),triangles,uploads,drawCalls,opaqueDrawCalls,oreTriangles,buffers:cache.size,starShadow:starShadow?.metrics??null,localField:localField.metrics,ms:performance.now()-start};
 };
 scene.events.once('shutdown',()=>{starShadow?.destroy();localField.destroy();cameraMaskTexture.destroy();state.phaserStarShadow=null;state.phaserSurfaceLight=null;pre.destroy();for(const b of cache.values())gl.deleteBuffer(b.buffer);cache.clear();gl.deleteBuffer(oreBuffer);gl.deleteTexture(roofTexture);gl.deleteProgram(program);if(opaqueProgram)gl.deleteProgram(opaqueProgram);});
 return pre;
}
// Measured support normal once per actual ground revision, not every frame.
export function volumeSurfaceSupportNormal(world,point){
 const e=3.2,n=vnorm([0,1,2].map(i=>{const a=[...point],b=[...point];a[i]-=e;b[i]+=e;return sampleVolumeDensity(world,a)-sampleVolumeDensity(world,b);}));
 return vlength(n)>.5&&vdot(n,vnorm(point))>.1?n:vnorm(point);
}
// Same screen plane as the authored billboard. Only camera-space depth is
// pushed to the visible side of its local support, bounded to its contact
// footprint. A separate ridge still defeats each pixel in the depth test.
// Precalculate the local camera/support relationship once per rendered actor
// or sprite, not per pixel rectangle. The depth formula is identical.
export function createVolumeSurfaceDepthProjector(camera,point,normal){
 const relative=vsub(point,camera.eye),z=vdot(relative,camera.view),w=camera.distance*(1-(camera.perspective??1))+z*(camera.perspective??1),radial=vnorm(point);
 const n=normal??radial,rn=vdot(camera.right,n),un=vdot(camera.up,n),vn=vdot(camera.view,n),x0=vdot(relative,camera.right),y0=vdot(relative,camera.up),blend=(camera.perspective??1)/Math.max(1,w);
 const need0=1.8-1.5*vdot(radial,n),den0=vn+blend*(x0*rn+y0*un),base=z-1.6,min=camera.near+.01;
 return (x,y)=>{const signed=x*rn-y*un,den=den0+blend*signed,need=need0-signed,bias=den<-.15&&need>0?Math.min(14,need/-den):0;return Math.max(min,base-bias);};
}
// The authoritative capsule's feet may be slightly embedded, and linear
// interpolation on a curved uneven surface can cut through a shallow hill.
// Find the nearby air/rock boundary just for the cosmetic actor anchor. Never
// move the server actor or tunnel a visual through a remote foreground ridge.
export function volumeFaunaVisualSupport(world,point,maxLift=18,density=sampleVolumeDensity){const up=vnorm(point),target=-2.2,at=h=>density(world,vadd(point,vscale(up,h)));if(at(0)<=target)return point;let hi=4;while(hi<maxLift&&at(hi)>target)hi=Math.min(maxLift,hi*2);if(at(hi)>target)return point;let lo=0;for(let i=0;i<7;i++){const m=(lo+hi)/2;if(at(m)>target)lo=m;else hi=m;}return vadd(point,vscale(up,hi));}
// An animal is a body of nonzero radius, not an infinitely thin tree card.
// A small physical thickness in camera depth keeps its own support surface
// from shearing the low torso into scanlines. The separate hillside depth
// still wins beyond its bounded contact footprint.
export function createVolumeFaunaDepthProjector(camera,point,normal,radius){const base=createVolumeSurfaceDepthProjector(camera,point,normal),padding=Math.max(2,Math.min(7,(radius??8)*.55));return (x,y)=>Math.max(camera.near+.01,base(x,y)-padding);}
// A screen-facing explorer keeps the full original art even overhead, but
// its depth follows the physical upright capsule. Treating every row as
// the feet-plane buries the helmet/torso in the player's own hillside.
// This is depth only: collision, art position, size and pixels stay fixed.
export function createVolumeHumanDepthProjector(camera,point,normal,radius=9,height=30){
 const base=createVolumeFaunaDepthProjector(camera,point,normal,radius),radial=vnorm(point),z=vdot(vsub(point,camera.eye),camera.view),vertical=vdot(camera.view,radial);
 return (x,y)=>{const h=Math.max(0,Math.min(height,-y)),physical=z+h*vertical-Math.min(4.5,radius*.5);return Math.max(camera.near+.01,Math.min(base(x,y),physical));};
}
// A rooted plant or stone's upright art has actual height. Keep the
// original screen-facing drawing; only assign physical depth per row.
export function createVolumeRootedDepthProjector(camera,point,normal,height){
 const base=createVolumeSurfaceDepthProjector(camera,point,normal),z=vdot(vsub(point,camera.eye),camera.view),vertical=vdot(camera.view,vnorm(point));
 return (x,y)=>Math.max(camera.near+.01,Math.min(base(x,y),z+Math.max(0,Math.min(height,-y))*vertical-1.6));
}
export function volumeSurfaceSpriteDepth(camera,point,normal,x,y){return createVolumeSurfaceDepthProjector(camera,point,normal)(x,y);}
export function encodeVolumeSpriteDepth(camera,z,fog){
 // 8 bits of haze and a normalized depth fraction, independently decoded
 // in the vertex shader. 32-bit vertex precision preserves <0.1 world unit.
 return 16+Math.round(Math.max(0,Math.min(1,fog))*255)+Math.max(.00002,Math.min(.99998,(z-camera.near)/(camera.far-camera.near)));
}

// Preserve original screen-facing pixel art and its real texture alpha;
// assign a depth to each vertex only while the matching terrain pass exists.
export function bindVolumeSurfaceDepthSprite(view,state,point,normal,projection,bodyRadius=0,rootedHeight=0){
 if(!view?.scene||!projection)return;view.volumeSurfaceDepthInput={point,normal,projection,bodyRadius,rootedHeight};
 if(view.volumeSurfaceDepthBound)return;view.volumeSurfaceDepthBound=true;
 const original=view.renderWebGL;
 view.renderWebGL=(renderer,src,camera,parentMatrix)=>{
  const input=src.volumeSurfaceDepthInput,c=state.camera;
  if(!state.surfaceDepthReady||!input||!c||src.alpha<=0||src.pipeline?.name!=='ExostratumVolumeDistanceFog')return original.call(src,renderer,src,camera,parentMatrix);
  const texture=src.frame,originX=src.displayOriginX,originY=src.displayOriginY,width=texture.cutWidth,height=texture.cutHeight,alpha=Math.max(0,Math.min(1,src.alpha*(camera.alpha??1)));
  const tint=(((alpha*255|0)<<24)|(src.volumeStarTint?starTintHex(src.volumeStarTint):0xffffff))>>>0,m=camera.matrix,r=src.rotation??0,cos=Math.cos(r),sin=Math.sin(r),scale=Math.max(.001,input.projection.scale),ox=src.x-camera.scrollX*(src.scrollFactorX??1),oy=src.y-camera.scrollY*(src.scrollFactorY??1);
  const depth=src.volumeHumanPose?createVolumeHumanDepthProjector(c,input.point,input.normal,input.bodyRadius):input.bodyRadius>0?createVolumeFaunaDepthProjector(c,input.point,input.normal,input.bodyRadius):input.rootedHeight>0?createVolumeRootedDepthProjector(c,input.point,input.normal,input.rootedHeight):createVolumeSurfaceDepthProjector(c,input.point,input.normal);
  const at=(u,v)=>{const dx=(u*width-originX)*src.scaleX,dy=(v*height-originY)*src.scaleY,x=dx*cos-dy*sin,y=dx*sin+dy*cos,z=depth(x/scale,y/scale);return {x:m.getX(ox+x,oy+y),y:m.getY(ox+x,oy+y),u:texture.u0+(texture.u1-texture.u0)*u,v:texture.v0+(texture.v1-texture.v0)*v,flag:encodeVolumeSpriteDepth(c,z,src.volumeFog??0)};};
  // Live animal poses have a small irregular opaque extent and a nonlinear
  // support depth. Tessellate that extent (not the transparent canvas) in
  // six-pixel cells; each cell is one coherent alpha texture, no primitive
  // order/sub-batch state can remove interior scanlines independently.
  const b=input.bodyRadius>0?src.volumeFaunaPaintBounds:null;
  if(input.bodyRadius>0&&!b)return;
  const x0=b?b.x0:0,y0=b?b.y0:0,x1=b?b.x1:width,y1=b?b.y1:height,step=b?6:Math.max(width,height),pipe=renderer.pipelines.set(src.pipeline,src);let unit=pipe.setGameObject(src);
  for(let y=y0;y<y1;y+=step)for(let x=x0;x<x1;x+=step){const pts=[at(x/width,y/height),at(Math.min(x+step,x1)/width,y/height),at(x/width,Math.min(y+step,y1)/height),at(Math.min(x+step,x1)/width,Math.min(y+step,y1)/height)];if(pipe.shouldFlush(6)){pipe.flush();unit=pipe.setGameObject(src);}for(const i of [0,2,1,1,2,3]){const p=pts[i];pipe.batchVert(p.x,p.y,p.u,p.v,unit,p.flag,tint);}}
  camera.addToRenderList?.(src);
 };
}

export function encodeVolumeGraphicsDepth(camera,z){return 320+Math.max(.00004,Math.min(.99996,(z-camera.near)/(camera.far-camera.near)));}

// A physical camera ray for UI/interaction only. Unlike actor-to-target LOS,
// this follows the exact hybrid projection, including the free-camera near
// plane. It does not replace the per-fragment occlusion of the actual art.
// Visibility only needs the same first solid crossing as raycastVolume;
// avoid constructing contact normals, material samples and hit objects for
// every hidden fungus. Preserve the 4m sampling lattice and final tolerance.
export function volumeCameraRayBlocked(world,origin,direction,distance,densityQuery=sampleVolumeDensity){
 const d=vnorm(direction),step=VOLUME_VOXEL/4,end=Math.max(3,distance-2.5),limit=distance-4,bound=volumeGuaranteedAirRadius(world),sample=densityQuery===sampleVolumeDensity?createVolumeLocalDensitySampler(world):p=>densityQuery(world,p);let previous,first=step;
 if(vlength(origin)>bound){const b=vdot(origin,d),c=vdot(origin,origin)-bound*bound,disc=b*b-c;if(disc<0||b>=0)return false;const entry=-b-Math.sqrt(disc);if(entry>end)return false;first=Math.max(step,Math.floor(entry/step)*step);previous=-64;}
 else {previous=sample(origin);if(previous>0)return false;}
 for(let t=first;t<=end;t+=step){const p=vadd(origin,vscale(d,t)),density=sample(p);if(density>=0&&previous<0){if(t<=limit)return true;if(t-step>=limit)return false;let a=t-step,b=t;for(let i=0;i<14;i++){const m=(a+b)*.5;if(sample(vadd(origin,vscale(d,m)))>=0)b=m;else a=m;}return (a+b)*.5<limit;}previous=density;}
 return false;
}
export function volumeCameraPointVisible(world,camera,point){
 const q=projectPlanetPoint(camera,point);if(!q)return false;
 const ray=planetScreenRay(camera,q.x,q.y),distance=vlength(vsub(point,ray.origin));
 return distance<5||!volumeCameraRayBlocked(world,ray.origin,ray.direction,distance);
}
export function volumeCameraActorVisible(world,camera,point){
 const up=vnorm(point);
 return [10,23].some(height=>volumeCameraPointVisible(world,camera,vadd(point,vscale(up,height))));
}
