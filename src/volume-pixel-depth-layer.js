import {PIXEL_SIZE} from './pixel-brush.js';
export const VOLUME_PIXEL_TARGET_LIMIT=2,VOLUME_PIXEL_TARGET_BUDGET=1500000;

// A world-space batch is rasterised once at the same close-camera pixel scale
// as the authored PixelBrush/FBO artwork. Its sampled physical depth is then
// written alongside its nearest-filtered colour in the *current* scene target.
// This preserves terrain/ore/actor depth tests instead of drawing a flat overlay.
export function volumePixelStep(camera){
 return Math.max(1,Math.min(5,Math.round(PIXEL_SIZE*camera.scale/Math.max(1,camera.distance))));
}
export function volumePixelLayerSize(camera){
 const step=volumePixelStep(camera);return {step,width:Math.max(1,Math.ceil(camera.width/step)),height:Math.max(1,Math.ceil(camera.height/step))};
}
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const error=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(error);}return s;}
function program(gl,webgl2){
 const v=webgl2?'#version 300 es\nin vec2 aPosition;out vec2 vUV;void main(){vUV=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}':
 'attribute vec2 aPosition;varying vec2 vUV;void main(){vUV=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}';
 const f=webgl2?'#version 300 es\nprecision highp float;in vec2 vUV;uniform sampler2D uColor,uDepth;out vec4 outColor;void main(){vec4 c=texture(uColor,vUV);if(c.a<.004)discard;gl_FragDepth=texture(uDepth,vUV).r;outColor=c;}':
 '#extension GL_EXT_frag_depth : require\nprecision highp float;varying vec2 vUV;uniform sampler2D uColor,uDepth;void main(){vec4 c=texture2D(uColor,vUV);if(c.a<.004)discard;gl_FragDepthEXT=texture2D(uDepth,vUV).r;gl_FragColor=c;}';
 const p=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,v),fs=compile(gl,gl.FRAGMENT_SHADER,f);gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const error=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(error);}return p;
}
export function createVolumePixelDepthLayer(renderer){
 const gl=renderer.gl,webgl2=typeof gl.texStorage2D==='function';
 if(!webgl2&&(!gl.getExtension('WEBGL_depth_texture')||!gl.getExtension('EXT_frag_depth')))return null;
 let shader,quad,position,colorLoc,depthLoc,target=null,valid=true,retainedPixels=0,allocations=0,reuses=0,evictions=0;const targets=new Map();
 const init=()=>{shader=program(gl,webgl2);position=gl.getAttribLocation(shader,'aPosition');colorLoc=gl.getUniformLocation(shader,'uColor');depthLoc=gl.getUniformLocation(shader,'uDepth');quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);};
 try{init();}catch(e){console.warn('Pixel depth fallback:',e.message);return null;}
 const release=t=>{if(t.fbo)gl.deleteFramebuffer(t.fbo);if(t.color)gl.deleteTexture(t.color);if(t.depth)gl.deleteTexture(t.depth);};
 const drop=key=>{const t=targets.get(key);if(!t)return;targets.delete(key);retainedPixels-=t.width*t.height;release(t);if(target===t)target=null;};
 const del=()=>{for(const key of targets.keys())drop(key);target=null;};
 const metrics=()=>({allocations,reuses,evictions,targets:targets.size,retainedPixels});
 const restore=context=>{gl.bindFramebuffer(gl.FRAMEBUFFER,context.previous?.webGLFramebuffer??null);gl.viewport(0,0,context.width,context.height);};
 const texture=(format,width,height,depth=false)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,webgl2?(depth?gl.DEPTH_COMPONENT24:gl.RGBA8):format,width,height,0,format,depth?gl.UNSIGNED_INT:gl.UNSIGNED_BYTE,null);return t;};
 // Free orbit and follow interpolation cross the authored pixel-size
 // threshold repeatedly. Reuse the two pressure-limited targets instead of
 // allocating/deleting two textures and a framebuffer at every crossing.
 // Exact dimensions, nearest sampling and clearing are unchanged.
 const acquire=(width,height)=>{const key=width+':'+height,old=targets.get(key);if(old){targets.delete(key);targets.set(key,old);reuses++;target=old;return;}
  // Evict before allocating so a cold resize cannot temporarily retain
  // three complete depth/color pairs on shared-memory graphics hardware.
  while(targets.size&&(targets.size>=VOLUME_PIXEL_TARGET_LIMIT||retainedPixels+width*height>VOLUME_PIXEL_TARGET_BUDGET)){drop(targets.keys().next().value);evictions++;}
  const t={width,height,fbo:null,color:null,depth:null};gl.activeTexture(gl.TEXTURE0);
  try{t.color=texture(gl.RGBA,width,height);t.depth=texture(gl.DEPTH_COMPONENT,width,height,true);t.fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t.color,0);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,t.depth,0);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Pixel depth framebuffer incomplete');}catch(e){release(t);throw e;}finally{gl.bindTexture(gl.TEXTURE_2D,null);}
  targets.set(key,t);target=t;allocations++;retainedPixels+=width*height;
 };
 return {get enabled(){return valid&&!renderer.contextLost;},get metrics(){return metrics();},
  begin(camera){if(!valid||renderer.contextLost)return null;const dims=volumePixelLayerSize(camera),previous=renderer.currentFramebuffer,context={previous,width:previous?.renderTexture?.width??renderer.width,height:previous?.renderTexture?.height??renderer.height,...{step:dims.step,pixelWidth:dims.width,pixelHeight:dims.height}};
   try{acquire(dims.width,dims.height);gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);gl.viewport(0,0,dims.width,dims.height);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.colorMask(true,true,true,true);gl.depthMask(true);gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);context.pool=metrics();return context;}catch(e){restore(context);del();valid=false;console.warn('Pixel depth framebuffer fallback:',e.message);return null;}
  },
  composite(context){if(!context||!target)return;restore(context);gl.useProgram(shader);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,target.color);gl.uniform1i(colorLoc,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,target.depth);gl.uniform1i(depthLoc,1);gl.colorMask(true,true,true,true);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disableVertexAttribArray(position);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);},
  restore,
  reset(){target=null;targets.clear();retainedPixels=0;try{init();valid=true;}catch(e){valid=false;console.warn('Pixel depth restore:',e.message);}},
  destroy(){del();if(shader)gl.deleteProgram(shader);if(quad)gl.deleteBuffer(quad);valid=false;}
 };
}
