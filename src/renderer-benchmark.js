import Phaser from 'phaser';
import {Orbit,BASE_YAW,cameraSettings,project,withYaw} from './projection.js';
import {createProp,beltTrack,relay,propArtAngle,updatePropHitArea} from './primitives.js';
import {createBuildingMeshView,updateBuildingMeshView} from './building-mesh-renderer.js';
import {PixelBrush,pixelImage,PIXEL_SIZE} from './pixel-brush.js';
import {summarizeFrames} from './frame-metrics.js';
import {createSharedBeltView,updateSharedBeltCargo,beltRenderMetrics} from './shared-belt-renderer.js';
const $=id=>document.getElementById(id);
const degrees=y=>((y%360)+360)%360;
const atlasYaw=y=>BASE_YAW+Math.round((y-BASE_YAW)/10)*10;
const shape=p=>p.dir+':'+p.inDir;
const variants=[[0,0],[1,1],[2,2],[3,3],[0,1],[1,2],[2,3],[3,0],[1,0],[2,1],[3,2],[0,3]];
const yawAt=(t)=>{const index=Math.min(3,Math.floor(t/600)),f=Math.min(1,Math.max(0,(t-index*600)/410));return BASE_YAW+index*90+90*f*f*(3-2*f);};
const stats=values=>({...summarizeFrames(values)??{frames:0,ms:0,fps:0,median:0,p95:0,p99:0,slow:0},max:values.length?Math.max(...values):0});
const cpuStats=values=>{const a=values.filter(v=>Number.isFinite(v)&&v>=0).sort((a,b)=>a-b),n=a.length,q=f=>a[Math.min(n-1,Math.ceil(n*f)-1)]??0;return {frames:n,median:q(.5),p95:q(.95),p99:q(.99),max:a.at(-1)??0};};
const makeProps=(kind,count,animated=false)=>{
 const side=Math.ceil(Math.sqrt(count)),size=kind==='relay'?128:32,gap=kind==='relay'?150:34;
 return Array.from({length:count},(_,i)=>{const [dir,inDir]=kind==='belt'?variants[(Math.floor(i/side)+i)%variants.length]:[0,0];return {kind,w:size,h:size,x:(i%side-(side-1)/2)*gap,y:(Math.floor(i/side)-(side-1)/2)*gap,dir,inDir,powered:animated,elapsed:0,baseElapsed:i*29%900,...(animated?{ore:1}:{}),volumeGrid:false};});
};
function createBeltAtlas(scene,p,yaw,reuse=null,textureOnly=false,bodyOnly=false){
 return withYaw(atlasYaw(yaw),()=>pixelImage(scene,'bench-belt-'+(bodyOnly?'body-':'')+shape(p)+'-'+degrees(atlasYaw(yaw)),0,0,-38,-34,38,34,g=>beltTrack(g,p,0,{bodyOnly,noCargo:bodyOnly}),reuse,false,textureOnly));
}
const proceduralPaint=(view,p)=>{const g=new PixelBrush(view);if(p.kind==='belt')beltTrack(g,p,0);else relay(g,p.w,p.h);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let current=null,runId=0,running=false,allResults=[];
function createRun(kind,count,method,animated=false){
 return new Promise((resolve,reject)=>{
  const stage=$('bench-stage'),width=Math.max(840,stage.clientWidth),height=Math.max(420,stage.clientHeight),props=makeProps(kind,count,animated);
  const started=performance.now(),metrics={idle:[],cold:[],warm:[]},updates={idle:[],cold:[],warm:[]},renders={idle:[],cold:[],warm:[]},phaseState={phase:'idle',at:0,previous:null,prewarmMs:0,phaseStart:0},initialTextureKeys=new Set(),models=new Set(),uniqueProps=new Map();
  let scene,game,finished=false,frameStart=0,renderStart=0,lastDrawCount=0;
  const fail=e=>{if(finished)return;finished=true;reject(e);};
  class Bench extends Phaser.Scene{
   constructor(){super('benchmark');}
   create(){
    try{
     scene=this;this.surfaceRelief=false;this.units=props;this.props=props;cameraSettings.yaw=BASE_YAW;
     const side=Math.ceil(Math.sqrt(count)),span=side*(kind==='relay'?150:34),zoom=Math.min(1,Math.min(width,height*1.35)/(span*1.5+150));
     const cam=this.cameras.main;cam.setZoom(zoom);cam.centerOn(0,0);
     for(const p of props){
      const xy=project(p.x,p.y);if(method==='mesh'||method==='mesh-layered'){p.view=createBuildingMeshView(this,kind,p.w,p.h,xy.x,xy.y,kind==='relay'?100:6,{dir:p.dir,inDir:p.inDir,bodyOnly:animated,animated:animated&&method==='mesh'});p.view.setDepth(xy.y);models.add(p.view.gpuMesh);}
      else if(method==='shared'&&kind==='belt')p.view=createSharedBeltView(this,p,BASE_YAW,0);
      else if(method==='procedural')p.view=this.add.graphics().setPosition(xy.x,xy.y).setDepth(xy.y);
      else if(kind==='belt')p.view=createBeltAtlas(this,p,BASE_YAW,null,false,animated);
      else p.view=createProp(this,p,true);
      if(p.view.texture?.key)initialTextureKeys.add(p.view.texture.key);
      uniqueProps.set(kind==='belt'?shape(p):kind,p);p.benchYaw=BASE_YAW;p.view.setPosition(xy.x,xy.y).setDepth(xy.y);
      if(animated&&kind==='belt'&&method!=='procedural'){if(method!=='shared'&&method!=='mesh')p.slatView=createSharedBeltView(this,p,BASE_YAW,0,null,'slats').setPosition(xy.x,xy.y).setDepth(xy.y+.1);updateSharedBeltCargo(this,p,BASE_YAW,1,p.baseElapsed);}
     }
     if(method==='procedural')for(const p of props)proceduralPaint(p.view,p);
     const gl=this.game.renderer.gl,ext=gl?.getExtension('WEBGL_debug_renderer_info'),gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable';
     this.benchInfo={gpu,width,height,zoom,count,kind,method,animated,startupMs:performance.now()-started,variants:uniqueProps.size,webgl:!!gl};
     if(!gl)throw Error('Для сравнения нужен WebGL');
     phaseState.at=performance.now();phaseState.phaseStart=phaseState.at;
     this.game.events.on('prerender',()=>{renderStart=performance.now();});
     this.game.events.on('postrender',()=>{
       if(finished||!metrics[phaseState.phase])return;
       const t=performance.now(),p=phaseState.phase;if(phaseState.previous!==null)metrics[p].push(t-phaseState.previous);phaseState.previous=t;
       if(renderStart)renders[p].push(t-renderStart);
     });
    }catch(e){fail(e);}
   }
   update(){
    if(finished||!scene)return;const now=performance.now();let elapsed=now-phaseState.phaseStart,p=phaseState.phase;
    try{
     if(p==='idle'&&elapsed>=1800){phaseState.phase=p='cold';phaseState.phaseStart=now;elapsed=0;phaseState.previous=null;}
     if(p==='cold'&&elapsed>=2400){
      const start=performance.now();
      if(method==='atlas')for(const prop of uniqueProps.values())for(let i=0;i<36;i++){const yaw=BASE_YAW+i*10;if(kind==='belt')createBeltAtlas(this,prop,yaw,null,true,animated);else withYaw(yaw,()=>createProp(this,prop,true,null,true));}
      phaseState.prewarmMs=performance.now()-start;phaseState.phase=p='warm';phaseState.phaseStart=performance.now();elapsed=0;phaseState.previous=null;
     }
     if(p==='warm'&&elapsed>=2400){
      finished=true;const gl=this.game.renderer.gl,details=[];
      for(const [key,t] of Object.entries(this.textures.list))if(key.startsWith('bench-belt-')||key.startsWith('relay-v3-')||key.startsWith('gpu-building-inked-')||key.startsWith('belt-live-')||key.startsWith('belt-cargo-')){const a=t.source?.[0];details.push({key,width:a?.width??0,height:a?.height??0});}
      const texturePixels=details.reduce((n,t)=>n+t.width*t.height,0),meshBytes=[...models].reduce((n,m)=>n+m.model.vertices.byteLength+m.model.lines.byteLength+m.model.shadow.byteLength+(m.motionData?.byteLength??0),0);
      const phases={};for(const k of Object.keys(metrics))phases[k]={frame:stats(metrics[k]),update:cpuStats(updates[k]),render:cpuStats(renders[k])};
      const result={...this.benchInfo,phases,prewarmMs:phaseState.prewarmMs,textureFrames:details.length,texturePixels,textureRgbaMiB:texturePixels*4/1048576,meshBytes,sharedBelt:beltRenderMetrics(this),meshDraws:[...models].reduce((n,m)=>n+m.draws,0),glError:gl.getError(),durationMs:performance.now()-started};
      resolve(result);return;
     }
     frameStart=performance.now();
     const yaw=p==='idle'?BASE_YAW:yawAt(elapsed);cameraSettings.yaw=yaw;
     for(const q of props){
      const xy=project(q.x,q.y);if(animated){q.animTime=now;q.elapsed=(q.baseElapsed+now-phaseState.at)%900;}
      if(method==='mesh'||method==='mesh-layered')updateBuildingMeshView(q.view,yaw,animated?now:0);
      else if(method==='shared'){createSharedBeltView(this,q,yaw,now,q.view);}
      else if(method==='procedural'){q.view.clear();proceduralPaint(q.view,q);}
      else {const target=atlasYaw(yaw);if(target!==q.benchYaw){if(kind==='belt')createBeltAtlas(this,q,target,q.view,false,animated);else withYaw(target,()=>createProp(this,q,true,q.view));q.benchYaw=target;}}
      q.view.setPosition(xy.x,xy.y).setDepth(xy.y);
      if(animated&&q.kind==='belt'&&method!=='procedural'){if(method!=='shared'&&method!=='mesh')createSharedBeltView(this,q,method==='atlas'?q.benchYaw:yaw,now,q.slatView,'slats').setPosition(xy.x,xy.y).setDepth(xy.y+.1);updateSharedBeltCargo(this,q,method==='atlas'?q.benchYaw:yaw,1,q.elapsed);}
     }
     updates[p].push(performance.now()-frameStart);
     if(this.time.now-(this.benchStatusAt??-Infinity)>180){this.benchStatusAt=this.time.now;$('status').textContent=kind+' ×'+count+' / '+method+' · '+p+' · '+Math.round(this.game.loop.actualFps)+' FPS';}
    }catch(e){fail(e);}
   }
  }
  game=new Phaser.Game({type:Phaser.WEBGL,parent:stage,width,height,backgroundColor:'#30313a',pixelArt:true,antialias:false,scene:[Bench],render:{powerPreference:'high-performance'},fps:{target:60,forceSetTimeOut:false}});
  current=game;
 });
}
function display(){
 const result=$('results');result.innerHTML='<table><thead><tr><th>Тест</th><th>Ожид. FPS</th><th>Холод FPS</th><th>Холод p99</th><th>Повтор FPS</th><th>Повтор p99</th><th>RGBA MiB</th></tr></thead><tbody>'+allResults.map(r=>'<tr><td>'+r.kind+' ×'+r.count+' / '+r.method+(r.animated?' / груз':'')+'</td><td>'+r.phases.idle.frame.fps.toFixed(1)+'</td><td>'+r.phases.cold.frame.fps.toFixed(1)+'</td><td>'+r.phases.cold.frame.p99.toFixed(1)+'</td><td>'+r.phases.warm.frame.fps.toFixed(1)+'</td><td>'+r.phases.warm.frame.p99.toFixed(1)+'</td><td>'+r.textureRgbaMiB.toFixed(2)+'</td></tr>').join('')+'</tbody></table>';
}
async function run(cases){
 if(running)return;running=true;allResults=[];window.__ashBenchResult=null;window.__ashBenchError=null;for(const id of ['single','suite','animated-suite','object','count','method','animated'])$(id).disabled=true;
 try{
  for(const [kind,count,method,animated=false] of cases){
   if(kind!=='belt'&&(animated||method==='shared'))throw Error('Анимационный тест и общий кэш предназначены для конвейеров');
   if(current){current.destroy(true);current=null;await wait(250);}
   const result=await createRun(kind,count,method,animated);allResults.push(result);display();console.log('BUILDING_BENCH',JSON.stringify(result));
  }
  window.__ashBenchResult=allResults;$('status').textContent='Готово: '+allResults.length+' измерений. p99 в миллисекундах; ниже лучше.';$('download').disabled=false;
 }catch(e){window.__ashBenchError=String(e.stack??e);$('status').textContent='Ошибка: '+e.message;console.error(e);}
 finally{running=false;for(const id of ['single','suite','animated-suite','object','count','method','animated'])$(id).disabled=false;}
}
const suites={
 animated:[['belt',1024,'atlas',true],['belt',1024,'mesh',true],['belt',1024,'mesh-layered',true],['belt',1024,'shared',true],['belt',1024,'procedural',true]],
 quick:[['belt',256,'atlas'],['belt',256,'mesh'],['belt',1024,'atlas'],['belt',1024,'mesh'],['belt',1024,'procedural'],['relay',64,'atlas'],['relay',64,'mesh'],['relay',64,'procedural'],['relay',256,'atlas'],['relay',256,'mesh'],['relay',256,'procedural']],
 full:[['belt',256,'mesh'],['belt',256,'atlas'],['belt',1024,'atlas'],['belt',1024,'mesh'],['belt',1024,'procedural'],['belt',4096,'mesh'],['belt',4096,'atlas'],['relay',64,'atlas'],['relay',64,'mesh'],['relay',64,'procedural'],['relay',256,'mesh'],['relay',256,'atlas'],['relay',256,'procedural']]
};
$('single').onclick=()=>run([[$('object').value,Number($('count').value),$('method').value,$('animated').checked]]);
$('suite').onclick=()=>run(suites.quick);$('animated-suite').onclick=()=>run(suites.animated);
$('download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(allResults,null,2)],{type:'application/json'}));a.download='ashfall-render-benchmark.json';a.click();URL.revokeObjectURL(a.href);};
window.runAshfallBenchmark=run;
const params=new URLSearchParams(location.search);if(params.get('auto')==='1')run(suites[params.get('suite')]??suites.quick);
