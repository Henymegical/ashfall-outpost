import {volumeDepthLens} from './volume-projection-depth.js';
import Phaser from 'phaser';
const NAME='ExostratumVolumeDistanceFog';
// Phaser's ordinary batched sprite vertex already carries a float tint
// effect. Values 3..4 encode this material's per-vertex scattering amount,
// without a new uniform/flush for every plant or machine. Alpha and texture
// coverage remain untouched. This is additive in-scattering, not dark tint.
const vertex=`
precision highp float;
uniform mat4 uProjectionMatrix;uniform vec2 uDepthLens;
attribute vec2 inPosition,inTexCoord;
attribute float inTexId,inTintEffect;
attribute vec4 inTint;
varying vec2 outTexCoord;
varying float outTexId,outTintEffect;
varying vec4 outTint;
float mappedDepth(float t){return t*uDepthLens.y/max(.000001,mix(uDepthLens.x,uDepthLens.y,t));}
void main(){
 gl_Position=uProjectionMatrix*vec4(inPosition,1.,1.);
 if(inTintEffect>=320.){gl_Position.z=(mappedDepth(fract(inTintEffect))*2.-1.)*gl_Position.w;outTintEffect=2.;}
 else if(inTintEffect>=16.){gl_Position.z=(mappedDepth(fract(inTintEffect))*2.-1.)*gl_Position.w;outTintEffect=3.+(floor(inTintEffect)-16.)/255.;}
 else {gl_Position.z=-gl_Position.w;outTintEffect=inTintEffect;}
 outTexCoord=inTexCoord;outTexId=inTexId;outTint=inTint;
}`;
const fragment=`
precision mediump float;
uniform sampler2D uMainSampler[%count%];uniform vec3 uAir;
varying vec2 outTexCoord;
varying float outTexId;
varying float outTintEffect;
varying vec4 outTint;
void main(){
 vec4 texture;
 %forloop%
 // Never light or scatter through the transparent border of an atlas frame.
 if(texture.a<=0.001||outTint.a<=0.001)discard;
 texture.rgb=min(texture.rgb,vec3(texture.a));
 vec4 texel=vec4(outTint.bgr*outTint.a,outTint.a);
 vec4 color=texture*texel;
 if(outTintEffect>=3.){float haze=clamp(outTintEffect-3.,0.,1.);color.rgb=mix(color.rgb,uAir*color.a,haze);}
 else if(outTintEffect==1.)color.rgb=mix(texture.rgb,outTint.bgr*outTint.a,texture.a);
 else if(outTintEffect==2.)color=texel;
 gl_FragColor=color;
}`;
class VolumeFogPipeline extends Phaser.Renderer.WebGL.Pipelines.MultiPipeline{
 constructor(game){super({game,vertShader:vertex,fragShader:fragment});this.surfaceDepthEnabled=false;this.depthGraphicsInput=null;}
 // Phaser Graphics emits true batch quads and triangles. Inject only the
 // depth of those newly appended vertices; keep all authored colours,
 // blend, pose, shape, and alpha. No texture atlas, no per-actor flush.
 encodeGraphicsVertices(count){const input=this.depthGraphicsInput;if(!input)return;const data=this.vertexViewF32,stride=this.currentShader.vertexComponentCount;
  for(let i=this.vertexCount-count;i<this.vertexCount;i++){const j=i*stride;data[j+5]=input(data[j],data[j+1]);}}
 batchQuad(...args){const result=super.batchQuad(...args);if(this.depthGraphicsInput&&args[17]===2)this.encodeGraphicsVertices(6);return result;}
 batchTri(...args){const result=super.batchTri(...args);if(this.depthGraphicsInput&&args[14]===2)this.encodeGraphicsVertices(3);return result;}
 onBeforeFlush(){const c=this.volumeDepthCamera??this.game.scene?.getScenes(true).find(s=>s.volumePlanet)?.volumePlanet?.camera,air=c?.starAir??[.223,.271,.314];this.set3f('uAir',...air);this.set2f('uDepthLens',...(c?volumeDepthLens(c):[1,1]));if(this.surfaceDepthEnabled){const gl=this.gl;gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);}}
 onAfterFlush(){const gl=this.gl;gl.disable(gl.DEPTH_TEST);gl.depthMask(true);}
}
export function ensureVolumeFogPipeline(view){
 if(!view?.scene)return null;const manager=view.scene.game.renderer?.pipelines;if(!manager||!view.setPipeline)return null;
 if(!manager.has(NAME))manager.add(NAME,new VolumeFogPipeline(view.scene.game));
 if(view.pipeline?.name!==NAME)view.setPipeline(NAME);const pipe=manager.get(NAME);if(view.scene.volumePlanet)view.scene.volumePlanet.surfaceDepthPipeline=pipe;return pipe;
}
export function applyVolumeImageFog(view,amount){
 if(!view?.scene)return;view.volumeFog=amount;if(!ensureVolumeFogPipeline(view))return;
 // No mix when disabled; retain the pipeline and its batching identity.
 view.tintFill=3+Math.max(0,Math.min(1,amount));
}
