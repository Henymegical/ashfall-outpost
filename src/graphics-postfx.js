import {summarizeFrames} from './frame-metrics.js';
import Phaser from 'phaser';
import {finishUniforms,finishFunctions,bindFinishUniforms} from './graphics-finish-shader.js';
import {graphicsSettings,SHADER_OPTIONS} from './graphics-settings.js';
import {fogPreference} from './fog-settings.js';
const NAME='AshfallFinish';
const fragment=`
precision mediump float;
uniform sampler2D uMainSampler;
${finishUniforms}
varying vec2 outTexCoord;
${finishFunctions}
void main(){vec4 base=texture2D(uMainSampler,outTexCoord);gl_FragColor=vec4(finishPixel(base.rgb,outTexCoord),base.a);}
`;
class FinishPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline{
 constructor(game){super({game,renderTarget:true,fragShader:fragment});this.ashfallFinish=true;}
 onDraw(target){
   const state=graphicsSettings.state;
   bindFinishUniforms(this,target,state);
   this.bindAndDraw(target);
 }
}
const labels={
 particles:['Частицы','Пыль, искры и пар'],
 lights:['\u041b\u043e\u043a\u0430\u043b\u044c\u043d\u044b\u0439 \u0441\u0432\u0435\u0442','\u0422\u043e\u0447\u0435\u0447\u043d\u044b\u0435 \u0438\u0441\u0442\u043e\u0447\u043d\u0438\u043a\u0438 \u0438 \u0441\u0432\u0435\u0447\u0435\u043d\u0438\u0435'],
 bloom:['Bloom','\u041c\u044f\u0433\u043a\u043e\u0435 \u0441\u0432\u0435\u0447\u0435\u043d\u0438\u0435 \u044f\u0440\u043a\u0438\u0445 \u0434\u0435\u0442\u0430\u043b\u0435\u0439'],
 grade:['\u0426\u0432\u0435\u0442\u043e\u043a\u043e\u0440','\u0425\u043e\u043b\u043e\u0434\u043d\u044b\u0435 \u0442\u0435\u043d\u0438 \u0438 \u0442\u0451\u043f\u043b\u044b\u0435 \u0431\u043b\u0438\u043a\u0438'],
 grain:['\u0417\u0435\u0440\u043d\u043e','\u0422\u043e\u043d\u043a\u0430\u044f \u043f\u043b\u0451\u043d\u043e\u0447\u043d\u0430\u044f \u0444\u0430\u043a\u0442\u0443\u0440\u0430'],
 vignette:['\u0412\u0438\u043d\u044c\u0435\u0442\u043a\u0430','\u041c\u044f\u0433\u043a\u043e\u0435 \u0437\u0430\u0442\u0435\u043c\u043d\u0435\u043d\u0438\u0435 \u043a\u0440\u0430\u0451\u0432'],
};
export function setupGraphicsFinish(game){
 const details=document.createElement('details');details.id='graphics-controls';details.className='panel';
 const summary=document.createElement('summary');summary.textContent='\u0413\u0440\u0430\u0444\u0438\u043a\u0430';details.append(summary);
 const grid=document.createElement('div');grid.className='graphics-grid';details.append(grid);
 const fogButton=document.querySelector('#fog-toggle');if(fogButton)grid.append(fogButton);
 const buttons=new Map();
 const dock=document.createElement('div');dock.id='render-controls';
 const cameraLock=document.createElement('button');cameraLock.type='button';cameraLock.id='camera-lock-toggle';cameraLock.className='panel';cameraLock.dataset.effect='cameraLock';
 cameraLock.textContent='Фиксация камеры';cameraLock.title='Персонаж строго в центре экрана, без инерции и упреждения';
 cameraLock.addEventListener('click',()=>{graphicsSettings.set('cameraLock',!graphicsSettings.enabled('cameraLock'));cameraLock.blur();});
 const powerOverride=document.createElement('button');powerOverride.type='button';powerOverride.id='power-override-toggle';powerOverride.className='panel';powerOverride.hidden=true;
 powerOverride.textContent='Принуд. питание';powerOverride.title='Тест: питание всех включённых построек без генератора и ядра';powerOverride.setAttribute('aria-pressed','false');
 const activeScene=()=>game.scene.getScenes(true).at(-1);
 powerOverride.addEventListener('click',()=>{const scene=activeScene();if(scene?.surfaceRelief)scene.setPowerOverride?.(!scene.powerOverride);powerOverride.blur();});
 buttons.set('cameraLock',cameraLock);dock.append(powerOverride,cameraLock,details);
 for(const [key,[label,title]] of Object.entries(labels)){
   const button=document.createElement('button');button.type='button';button.dataset.effect=key;button.title=title;
   button.textContent=label;button.addEventListener('click',()=>{graphicsSettings.set(key,!graphicsSettings.enabled(key));button.blur();});buttons.set(key,button);grid.append(button);
 }
 const reset=document.createElement('button');reset.type='button';reset.className='graphics-reset';reset.textContent='\u0421\u0431\u0440\u043e\u0441\u0438\u0442\u044c';reset.addEventListener('click',()=>{graphicsSettings.reset({preserveCamera:true});fogPreference.set(true);reset.blur();});grid.append(reset);
 const measure=document.createElement('button');measure.type='button';measure.className='graphics-reset';measure.id='graphics-measure';measure.textContent='Замер 3 с';grid.append(measure);
 const meter=document.createElement('output');meter.className='graphics-measure-output';meter.hidden=true;grid.append(meter);
 let measuring=false,previousMeasurement=null,measureTick=null;
 measure.addEventListener('click',()=>{
   if(measuring)return;measuring=true;measure.disabled=true;meter.hidden=false;meter.textContent='Замеряю...';
   const frames=[];let start=performance.now(),previous=null;
   measureTick=()=>{
     const now=performance.now();if(document.hidden){start=now;previous=null;frames.length=0;return;}
     if(previous!==null)frames.push(now-previous);previous=now;
     if(now-start<3000)return;
     game.events.off('postrender',measureTick);measureTick=null;measuring=false;measure.disabled=false;
     const f=summarizeFrames(frames);if(!f)return;
     const delta=previousMeasurement?f.p95-previousMeasurement.p95:null;previousMeasurement=f;
     meter.textContent=Math.round(f.fps)+' FPS · p95 '+f.p95.toFixed(1)+' ms · p99 '+f.p99.toFixed(1)+' ms'+(delta===null?'':' · Δ p95 '+(delta>0?'+':'')+delta.toFixed(1)+' ms');
   };game.events.on('postrender',measureTick);measure.blur();
 });
 document.body.append(dock);
 let manager=null,lastCamera=null,lastRevision=-1,lastCount=-1,ready=false;
 const updateUi=state=>{
   for(const [k,btn] of buttons){btn.setAttribute('aria-pressed',String(state[k]));btn.classList.toggle('effect-on',state[k]);}
   document.body.classList.toggle('no-vignette',!state.vignette);
   const count=SHADER_OPTIONS.filter(k=>state[k]).length;summary.textContent='\u0413\u0440\u0430\u0444\u0438\u043a\u0430'+(count?' · '+count:'');
 };
 const unsubscribe=graphicsSettings.subscribe(updateUi);
 const sync=()=>{
   const scene=activeScene(),show=Boolean(scene?.surfaceRelief&&scene.setPowerOverride);
   if(powerOverride.hidden===show)powerOverride.hidden=!show;
   if(show){const pressed=String(Boolean(scene.powerOverride));if(powerOverride.getAttribute('aria-pressed')!==pressed)powerOverride.setAttribute('aria-pressed',pressed);
     powerOverride.disabled=Boolean(scene.canPlay&&!scene.canPlay()||scene.pending&&[...scene.pending.values()].some(p=>p.type==='power-override'));}
   if(!game.renderer)return;
   if(!ready){ready=true;manager=game.renderer.pipelines;for(const k of SHADER_OPTIONS)buttons.get(k).disabled=!manager;if(manager)manager.addPostPipeline(NAME,FinishPipeline);}
   if(!manager)return;
   const camera=scene?.cameras.main;
   if(!camera)return;
   const revision=graphicsSettings.revision,count=camera.postPipelines?.length??0;
   if(camera===lastCamera&&revision===lastRevision&&count===lastCount)return;
   // The terrain lens composites the finish inline. A separate framebuffer
   // pass is only needed in scenes without that lens (e.g. the facility).
   // Neither variant changes the coordinate transform or the picking path.
   let current=camera.postPipelines?.find(p=>p.ashfallFinish);
   const inline=camera.postPipelines?.some(p=>p.ashfallInlineFinish);
   if(current&&(inline||!graphicsSettings.shaderActive||camera.postPipelines.at(-1)!==current)){camera.removePostPipeline(current);current=null;}
   if(graphicsSettings.shaderActive&&!inline&&!current)camera.setPostPipeline(NAME);
   lastCamera=camera;lastRevision=revision;lastCount=camera.postPipelines?.length??0;
 };
 game.events.on('poststep',sync);
 game.events.once('destroy',()=>{game.events.off('poststep',sync);if(measureTick)game.events.off('postrender',measureTick);unsubscribe();dock.remove();});
}
