import Phaser from 'phaser';
import {finishUniforms,finishFunctions,bindFinishUniforms} from './graphics-finish-shader.js';
import {graphicsSettings,SHADER_OPTIONS} from './graphics-settings.js';
const NAME='ExostratumVolumeFinish',registered=new WeakSet();
const fragment=`
precision mediump float;
uniform sampler2D uMainSampler;
${finishUniforms}
varying vec2 outTexCoord;
${finishFunctions}
void main(){
 vec4 base=texture2D(uMainSampler,outTexCoord);vec3 c=finishPixel(base.rgb,outTexCoord);
 // The sprite canvas is transparent; retain that transparency while
 // letting a small amount of genuine bloom extend a bright model edge.
 float halo=uBloom>.5?max(0.,max(c.r,max(c.g,c.b))-max(base.r,max(base.g,base.b))):0.;
 float alpha=clamp(base.a+halo*.7,0.,1.);gl_FragColor=vec4(min(c,vec3(alpha)),alpha);
}`;
class VolumeFinishPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline{
 constructor(game){super({game,renderTarget:true,fragShader:fragment});this.ashfallVolumeFinish=true;}
 onDraw(target){bindFinishUniforms(this,target,graphicsSettings.state);this.bindAndDraw(target);}
}
export function attachVolumeFinish(scene,grid){
 const manager=scene.game.renderer?.pipelines,camera=scene.cameras.main;
 if(manager&&!registered.has(manager)){manager.addPostPipeline(NAME,VolumeFinishPipeline);registered.add(manager);}
 const labels={lights:'Локальный свет',starShadows:'Звёздные тени',caveShadows:'Тени в пещерах',particles:'Частицы',bloom:'Bloom',grade:'Цветокор',grain:'Зерно',vignette:'Виньетка'},buttons=new Map();
 for(const [key,label] of Object.entries(labels)){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.effect=key;
  b.title=({lights:'Свет ламп, кристаллов и грибов привязан к миру',starShadows:'Физические тени рельефа и построек от звезды. Отключение сохраняет день и ночь.',caveShadows:'Тени реальной породы от светильника костюма в пещерах; рассеянный свет сохраняется.',particles:'Пыль, споры, газ, искры, добыча и работа механизмов',bloom:'Мягкое свечение ярких объектов',grade:'Единый цветокор рельефа и спрайтов',grain:'Тонкая пиксельная фактура всего кадра',vignette:'Мягкое затемнение по краям'})[key];
  if(SHADER_OPTIONS.includes(key)&&!manager)b.disabled=true;
  b.onclick=()=>{graphicsSettings.set(key,!graphicsSettings.enabled(key));b.blur();};grid.append(b);buttons.set(key,b);
 }
 const unsubscribe=graphicsSettings.subscribe(s=>{
  for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(s[key]));b.classList.toggle('effect-on',s[key]);}
  document.body.classList.toggle('no-vignette',!s.vignette);
  if(!manager)return;const current=camera.postPipelines?.find(p=>p.ashfallVolumeFinish);
  if(current&&!graphicsSettings.shaderActive)camera.removePostPipeline(current);
  else if(!current&&graphicsSettings.shaderActive)camera.setPostPipeline(NAME);
 });
 scene.events.once('shutdown',unsubscribe);
}
