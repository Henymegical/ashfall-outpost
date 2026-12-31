import {surfaceHeightWindow} from './surface-height-window.js';
import Phaser from 'phaser';
import {graphicsSettings} from './graphics-settings.js';
import {finishUniforms,finishFunctions,bindFinishUniforms} from './graphics-finish-shader.js';
import {projectSurface,worldWidth,worldHeight} from '../shared/simulation/terrain.js';
import {HEIGHT_LENS_OVERSCAN,HEIGHT_LENS_MIN,HEIGHT_LENS_MAX,HEIGHT_LENS_STRENGTH,RADIAL_SMOOTH_RADIUS,makeHeightField,unprojectHeightLens,projectHeightLens} from './height-perspective.js';

const NAME='AshfallHeightLens',TEX='ashfall-height-lens-v2';

const frag=[
  'precision highp float;',
  'uniform sampler2D uMainSampler;',
  'uniform sampler2D uHeight;',
  'uniform vec2 uWorldCenter;',
  'uniform vec2 uScreenSize;',
  'uniform vec2 uFieldOrigin;',
  'uniform vec2 uFieldDims;',
  'uniform float uFieldStep;',
  'uniform float uMinHeight;',
  'uniform float uHeightRange;',
  'uniform float uReference;',
  'uniform float uRawZoom;',
  'varying vec2 outTexCoord;',
  finishUniforms,finishFunctions,
  'float groundHeight(vec2 p){',
  '  vec2 tex=(clamp((p-uFieldOrigin)/uFieldStep,vec2(0.0),uFieldDims-1.0)+0.5)/uFieldDims;',
  '  return uMinHeight+texture2D(uHeight,tex).r*uHeightRange;',
  '}',
  'float lensScale(float z,float r){',
  '  return clamp(1.0+(z-uReference)*'+HEIGHT_LENS_STRENGTH.toFixed(5)+'/sqrt(1.0+(r/'+RADIAL_SMOOTH_RADIUS.toFixed(1)+')*(r/'+RADIAL_SMOOTH_RADIUS.toFixed(1)+')),'+HEIGHT_LENS_MIN.toFixed(3)+','+HEIGHT_LENS_MAX.toFixed(3)+');',
  '}',
  'void main(){',
  '  vec2 screen=vec2(outTexCoord.x,1.0-outTexCoord.y);',
  '  vec2 ray=(screen-0.5)*uScreenSize*'+HEIGHT_LENS_OVERSCAN.toFixed(3)+'/uRawZoom;',
  '  float r=length(ray);',
  '  float lo=r/'+HEIGHT_LENS_MAX.toFixed(3)+',hi=r/'+HEIGHT_LENS_MIN.toFixed(3)+';',
  '  for(int n=0;n<8;n++){',
  '    float m=(lo+hi)*0.5;',
  '    float z=groundHeight(uWorldCenter+ray*m/max(r,0.00001));',
  '    if(m*lensScale(z,m)>r)hi=m;else lo=m;',
  '  }',
  '  float za=groundHeight(uWorldCenter+ray*lo/max(r,0.00001));',
  '  float zb=groundHeight(uWorldCenter+ray*hi/max(r,0.00001));',
  '  float a=lo*lensScale(za,lo),b=hi*lensScale(zb,hi);',
  '  float m=mix(lo,hi,clamp((r-a)/max(0.00001,b-a),0.0,1.0));',
  '  vec2 source=0.5+ray*(m/max(r,0.00001))*uRawZoom/uScreenSize;',
  '  vec2 uv=vec2(source.x,1.0-source.y);',
  '  uv=clamp(uv,vec2(0.0),vec2(1.0));',
  '  vec4 base=texture2D(uMainSampler,uv);',
  '  gl_FragColor=(uBloom+uGrade+uGrain)>0.5?vec4(finishPixel(base.rgb,uv),base.a):base;',
  '}'
].join('\n');
class HeightLens extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline{
  constructor(game){super({game,renderTarget:true,fragShader:frag});this.ashfallInlineFinish=true;}
  onDraw(target){
    const lens=this.gameObject?.heightLens,c=this.gameObject;
    if(!lens?.field||!c){this.bindAndDraw(target);return;}
    const f=lens.field;
    this.bind();
    this.ashfallFinishEnabled=graphicsSettings.shaderActive;
    bindFinishUniforms(this,target,graphicsSettings.state);
    this.set2f('uWorldCenter',c.midPoint.x,c.midPoint.y);
    this.set2f('uScreenSize',c.width,c.height);
    this.set2f('uFieldOrigin',f.x,f.y);
    this.set2f('uFieldDims',f.w,f.h);
    this.set1f('uFieldStep',f.step);
    this.set1f('uMinHeight',f.minimum);this.set1f('uHeightRange',f.range);
    this.set1f('uReference',lens.reference);this.set1f('uRawZoom',c.zoom);
    this.bindTexture(lens.texture.source[0].glTexture,1);this.set1i('uHeight',1);
    this.bindAndDraw(target);
  }
}

export function enableHeightLens(scene,camera,position,relief=null){
  const manager=scene.game.renderer?.pipelines;
  if(!manager||!camera.setPostPipeline)return null;
  if(camera.heightLens)return camera.heightLens;
  const workspace={},localSurface=!relief&&(worldWidth>5120||worldHeight>4480);
  const key=relief?TEX+'-cave':localSurface?TEX+'-local-surface':`${TEX}-${worldWidth}x${worldHeight}`;
  const ground=relief?.project??projectSurface;
  let window=localSurface?surfaceHeightWindow(position,worldWidth,worldHeight,camera.width,camera.height,Math.min(camera.zoom,.75)):null;
  const make=()=>makeHeightField(window?.width??relief?.width??worldWidth,window?.height??relief?.heightUnits??worldHeight,!relief&&worldWidth>2240?16:12,true,workspace,relief,window??{x:0,y:0});
  let f=make();
  const texture=scene.textures.exists(key)?scene.textures.get(key):scene.textures.createCanvas(key,f.w,f.h);
  let img,rgba;
  function upload(){
    if(texture.width!==f.w||texture.height!==f.h)texture.setSize(f.w,f.h);
    const ctx=texture.context;
    if(!img||img.width!==f.w||img.height!==f.h){img=ctx.createImageData(f.w,f.h);rgba=new Uint32Array(img.data.buffer);}
    for(let i=0;i<f.data.length;i++)rgba[i]=0xff000000|f.data[i];
    ctx.putImageData(img,0,0);texture.refresh();texture.setFilter(0);
  }
  upload();
  manager.addPostPipeline(NAME,HeightLens);
  const original=camera.getWorldPoint;
  const origin=ground(position.x,position.y);
  const lens={field:f,texture,reference:f.heightAt(origin.x,origin.y),last:{x:position.x,y:position.y},original,
    rotate(){this.field=f=make();upload();},
    setPosition(p,delta=16,reset=false){
      if(localSurface){
        const next=surfaceHeightWindow(p,worldWidth,worldHeight,camera.width,camera.height,Math.min(camera.zoom,.75),window);
        if(next!==window){window=next;this.field=f=make();upload();}
      }
      const point=ground(p.x,p.y),target=f.heightAt(point.x,point.y);
      const jump=Math.hypot(p.x-this.last.x,p.y-this.last.y)>120;
      this.reference=reset||jump?target:this.reference+(target-this.reference)*(-Math.expm1(-Math.min(delta,100)/100));
      if(Math.abs(this.reference-target)<.08)this.reference=target;
      this.last={x:p.x,y:p.y};
    },
    projectScreen(p){
      const focus=camera.midPoint,q=projectHeightLens(p,focus,this.reference,f.heightAt);
      return {x:camera.x+camera.width/2+(q.x-focus.x)*camera.zoom/HEIGHT_LENS_OVERSCAN,
        y:camera.y+camera.height/2+(q.y-focus.y)*camera.zoom/HEIGHT_LENS_OVERSCAN};
    }};
  camera.heightLens=lens;
  camera.setPostPipeline(NAME);
  camera.getWorldPoint=function(x,y,out){
    const raw=original.call(this,x,y,out),focus=this.midPoint;
    const q={x:focus.x+(raw.x-focus.x)*HEIGHT_LENS_OVERSCAN,y:focus.y+(raw.y-focus.y)*HEIGHT_LENS_OVERSCAN};
    const p=unprojectHeightLens(q,focus,lens.reference,f.heightAt);
    raw.x=p.x;raw.y=p.y;return raw;
  };
  lens.dispose=()=>disableHeightLens(camera);
  lens.events=scene.events;scene.events.once('shutdown',lens.dispose);
  return lens;
}
export function disableHeightLens(camera){
  const lens=camera.heightLens;if(!lens)return;
  lens.events?.off('shutdown',lens.dispose);
  camera.getWorldPoint=lens.original;
  camera.removePostPipeline(NAME);camera.heightLens=null;
}
export function cameraRenderZoom(camera,base){
  return base*(camera.heightLens?HEIGHT_LENS_OVERSCAN:1);
}