import Phaser from 'phaser';
import {VOLUME_FOG_GLSL_COLOR} from './volume-distance-fog.js';
const NAME='AshfallVolumeDistanceFog';
// Phaser's ordinary batched sprite vertex already carries a float tint
// effect. Values 3..4 encode this material's per-vertex scattering amount,
// without a new uniform/flush for every plant or machine. Alpha and texture
// coverage remain untouched. This is additive in-scattering, not dark tint.
const fragment=`
precision mediump float;
uniform sampler2D uMainSampler[%count%];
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
 if(outTintEffect>=3.){float haze=clamp(outTintEffect-3.,0.,1.);color.rgb=mix(color.rgb,${VOLUME_FOG_GLSL_COLOR}*color.a,haze);}
 else if(outTintEffect==1.)color.rgb=mix(texture.rgb,outTint.bgr*outTint.a,texture.a);
 else if(outTintEffect==2.)color=texel;
 gl_FragColor=color;
}`;
export function applyVolumeImageFog(view,amount){
 if(!view?.scene)return;view.volumeFog=amount;const manager=view.scene.game.renderer?.pipelines;if(!manager||!view.setPipeline)return;
 if(!manager.has(NAME))manager.add(NAME,new Phaser.Renderer.WebGL.Pipelines.MultiPipeline({game:view.scene.game,fragShader:fragment}));
 if(view.pipeline?.name!==NAME)view.setPipeline(NAME);
 // No mix when disabled; retain the pipeline and its batching identity.
 view.tintFill=3+Math.max(0,Math.min(1,amount));
}
