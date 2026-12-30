import {surfaceOreKey} from '../shared/simulation/surface-geology.js';
import {materialColors,smeltingJob} from '../shared/simulation/materials.js';
import {totalCargo} from '../shared/simulation/inventory.js';
import {nearbyWallTargets} from '../shared/simulation/cave-excavation.js';
import {graphicsSettings} from './graphics-settings.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import {project} from './projection.js';
import {PIXEL_SIZE} from './pixel-brush.js';

export const MAX_WORLD_PARTICLES=128;
const KEY='ashfall-world-vfx-v1',TAU=Math.PI*2;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function particleProgress(age,life,type){
 const t=clamp(age/life,0,1);
 const alpha=type==='steam'||type==='dust'?Math.min(1,t*8+.10)*(1-t)**1.5:Math.min(1,(1-t)*2.8);
 return {alpha,scale:type==='steam'?1+t*.9:type==='dust'?.65+t*.65:1-t*.26};
}
export function stepDistance(previous,x,y,moving){
 if(!previous||!moving)return {distance:0,emit:0};
 const delta=Math.hypot(x-previous.x,y-previous.y);
 if(delta>65)return {distance:0,emit:0}; // teleports and network resets never spray dust
 const sum=previous.distance+delta,emit=Math.min(2,Math.floor(sum/19));
 return {distance:sum-emit*19,emit};
}
function atlas(scene){
 if(scene.textures.exists(KEY))return;
 const tex=scene.textures.createCanvas(KEY,40,10),g=tex.context;
 const box=(x,y,w,h,a)=>{g.fillStyle='rgba(255,255,255,'+a+')';g.fillRect(x,y,w,h);};
 // Tiny hand-pixelled neutral masks; tint and opacity supply the material.
 box(2,4,6,3,.44);box(3,3,4,5,.65);box(4,4,3,2,.80);box(1,5,2,2,.22);box(7,3,2,2,.25);
 box(13,2,4,6,.22);box(12,4,6,3,.31);box(13,3,4,4,.45);box(14,4,4,2,.63);box(16,2,2,3,.31);
 box(24,2,2,5,.95);box(23,3,4,2,.78);box(24,1,1,1,.4);
 box(33,3,3,2,.9);box(34,5,2,2,.75);box(33,3,1,1,1);
 for(const [i,name] of ['dust','steam','spark','chip'].entries())tex.add(name,0,i*10,0,10,10);
 tex.refresh();tex.setFilter(1);
}
function getScene(scene){
 if(!scene.worldVfx){
   atlas(scene);let seed=((scene.seed??392)^0x533cc9)|0;
   scene.worldVfx={slots:[],free:[],active:[],actors:new Map(),next:new Map(),time:0,last:0,spawned:0,peak:0,random:()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296};
   if(!scene.worldVfxCleanup){scene.worldVfxCleanup=true;scene.events.once('shutdown',()=>{scene.worldVfx=null;scene.worldVfxCleanup=false;});}
 }
 return scene.worldVfx;
}
export function resetWorldVfx(scene){scene.worldVfx=null;}
function emit(scene,fx,type,x,y,z,color,amount=1,heading=null,strength=1){
 const projectGround=scene.surfaceRelief?projectSurface:scene.layout?.relief?.project??project;
 const p=projectGround(x,y),cam=scene.cameras.main;
 if(Math.abs(p.x-cam.midPoint.x)>cam.width/(2*cam.zoom)+90||Math.abs(p.y-cam.midPoint.y)>cam.height/(2*cam.zoom)+100)return;
 for(let count=0;count<amount;count++){
   let slot=fx.free.pop();
   if(!slot){
     if(fx.slots.length>=MAX_WORLD_PARTICLES)return;
     const view=scene.add.image(0,0,KEY,type).setName('world-vfx').setVisible(false);
     slot={view};fx.slots.push(slot);
   }
   const r=fx.random,angle=heading===null?r()*TAU:heading+(r()-.5)*1.5;
   const speed=type==='steam'?5+r()*9:type==='dust'?9+r()*12:24+r()*45;
   const life=type==='steam'?700+r()*420:type==='dust'?250+r()*200:type==='spark'?170+r()*170:240+r()*200;
   Object.assign(slot,{type,x:x+(r()-.5)*3,y:y+(r()-.5)*3,z,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,
     vz:type==='steam'?23+r()*17:type==='dust'?7+r()*8:18+r()*30,
     gravity:type==='steam'?-3:type==='dust'?16:120,age:0,life,opacity:(type==='steam'?.40:type==='dust'?.42:type==='spark'?.88:.78)*strength,
     size:type==='steam'?1.25+r()*.65:type==='dust'?.85+r()*.45:.73+r()*.35,depth:NaN});
   slot.view.setFrame(type).setTint(color).setVisible(true);
   fx.active.push(slot);fx.spawned++;fx.peak=Math.max(fx.peak,fx.active.length);
 }
}
function cooldown(fx,id,time,period){
 if((fx.next.get(id)??-Infinity)>time)return false;
 fx.next.set(id,time+period);return true;
}
export function actorVfx(scene,id,x,y,moving,time,mining=null){
 if(!graphicsSettings.enabled('particles')||(!scene.surfaceRelief&&!scene.layout?.relief))return;
 const fx=getScene(scene),previous=fx.actors.get(id),step=stepDistance(previous,x,y,moving);
 fx.actors.set(id,{x,y,distance:step.distance,last:time});
 if(step.emit){
   const direction=previous?Math.atan2(y-previous.y,x-previous.x)+Math.PI:null;
   for(let i=0;i<step.emit;i++)emit(scene,fx,'dust',x,y,1,scene.surfaceRelief?0x9b8490:0x89949c,1,direction);
 }
 if(mining&&cooldown(fx,'mine:'+id,time,120)){
   if(typeof mining==='string')mining=closestMiningVisual(scene,x,y,mining);else if(!Number.isFinite(mining.x))mining=closestMiningVisual(scene,x,y,mining.kind,mining.material);
   if(!mining||!Number.isFinite(mining.x)||!Number.isFinite(mining.y))return;
   const color=materialColors[mining.material]??(mining.kind==='crystal'?0xb0f2df:mining.kind==='tree'?0xc7a28d:0xc9a296);
   const angle=Math.atan2(y-mining.y,x-mining.x),dx=Math.cos(angle),dy=Math.sin(angle);
   const radius=mining.wall?33/Math.max(Math.abs(dx),Math.abs(dy),.01):5;
   const cx=mining.x+dx*radius,cy=mining.y+dy*radius;
   emit(scene,fx,mining.kind==='tree'?'chip':'spark',cx,cy,9,color,2,angle);
   emit(scene,fx,'chip',cx,cy,4,color,1,angle);
 }
}
export function closestMiningVisual(scene,x,y,kind,material=null){
 const cave=!scene.surfaceRelief&&scene.layout?.relief;
 if(cave&&kind==='excavation'){const t=nearbyWallTargets(scene.layout,{x,y}).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];return t?{x:t.x,y:t.y,kind:'stone',wall:true}:null;}
 const props=cave?(scene.snapshot?.cave?.veins??scene.veins??[]):scene.props??[];
 let best=null,dist=72*72;
 for(const p of props){
   if(!cave&&p.kind!==kind)continue;if(!cave&&p.kind==='deposit'&&(p.reserve<=0||material&&surfaceOreKey(p)!==material))continue;
   const cx=p.center?.x??(p.x+(p.w??0)/2),cy=p.center?.y??(p.y+(p.h??0)/2),d=(cx-x)**2+(cy-y)**2;
   if(d<dist){best={x:cx,y:cy,kind:cave?(p.excavation||p.sealed?'stone':'crystal'):kind,material:!cave&&p.kind==='deposit'?surfaceOreKey(p):undefined};dist=d;}
 }return best;
}
function machines(scene,fx,time){
 for(const p of scene.units??[]){
   if(!p.powered||p.enabled===false||!p.view?.visible)continue;
   const x=p.x+p.w/2,y=p.y+p.h/2,key=p.kind+':'+p.x+':'+p.y;
   if(p.kind==='furnace'&&smeltingJob(p)&&cooldown(fx,key,time,220)){
     emit(scene,fx,'steam',x+10,y-10,59,0xc0a59e,1);
     if(cooldown(fx,key+':spark',time,560))emit(scene,fx,'spark',x,y+p.h*.41,17,0xffcb83,1);
   }else if(p.kind==='drill'&&p.drillVisual?.contact&&p.deposit?.reserve>0&&totalCargo(p)<8&&cooldown(fx,key,time,230)){
     emit(scene,fx,'dust',x,y,1,materialColors[surfaceOreKey(p.deposit)]??0x829e9d,1);
   }else if(p.kind==='repairbay'&&p.ore>0&&p.elapsed>0&&cooldown(fx,key,time,470)){
     emit(scene,fx,'spark',x+4,y-8,34,0xffd69f,1);
   }else if(p.kind==='machine'&&cooldown(fx,key,time,460)){
     emit(scene,fx,'steam',x+18,y-12,44,0xa99ca6,1);
   }
 }
}
export function updateWorldVfx(scene,time,delta){
 if(scene.zone==='facility')return;
 if(!graphicsSettings.enabled('particles')){
   const fx=scene.worldVfx;if(fx){for(const slot of fx.active){slot.view.setVisible(false);fx.free.push(slot);}fx.active.length=0;fx.actors.clear();fx.next.clear();}return;
 }
 if(!scene.surfaceRelief&&!scene.layout?.relief)return;
 const fx=getScene(scene),dt=clamp(delta,0,70)/1000,ground=scene.surfaceRelief?projectSurface:scene.layout.relief.project;
 if(scene.surfaceRelief)machines(scene,fx,time);
 if(time-fx.last>2000){
   fx.last=time;for(const [id,p] of fx.actors)if(time-p.last>3000)fx.actors.delete(id);
   for(const [id,next] of fx.next)if(time-next>5000)fx.next.delete(id);
 }
 const cam=scene.cameras.main;
 for(let i=fx.active.length-1;i>=0;i--){
   const p=fx.active[i];p.age+=dt*1000;
   p.x+=p.vx*dt;p.y+=p.vy*dt;p.z=Math.max(0,p.z+p.vz*dt);p.vz-=p.gravity*dt;
   if(p.age>=p.life||(!scene.surfaceRelief&&!scene.layout.open(p.x,p.y,1))){
     p.view.setVisible(false);fx.free.push(p);fx.active[i]=fx.active.at(-1);fx.active.pop();continue;
   }
   const pos=ground(p.x,p.y),visible=Math.abs(pos.x-cam.midPoint.x)<cam.width/(2*cam.zoom)+70&&Math.abs(pos.y-p.z-cam.midPoint.y)<cam.height/(2*cam.zoom)+70;
   p.view.setVisible(visible);if(!visible)continue;
   const {alpha,scale}=particleProgress(p.age,p.life,p.type),depth=10000+Math.floor(pos.y/2)*2+(p.type==='dust'?-.15:.12);
   p.view.setPosition(pos.x,pos.y-p.z).setAlpha(alpha*p.opacity).setScale(PIXEL_SIZE*p.size*scale);
   if(p.depth!==depth){p.depth=depth;p.view.setDepth(depth);}
 }
}
