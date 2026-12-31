import {createVolumeParticlePool,createParticleEmissionBudget,particleRandom,PARTICLE_KIND} from './volume-particle-pool.js';
import {surfaceBiomeAt,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vnorm,vscale,vlength,planetSurfaceRadius,volumeDepth,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {smeltingJob,MATERIALS} from '../shared/simulation/materials.js';
import {totalCargo} from '../shared/simulation/inventory.js';
import {volumeModelPoint} from './volume-building-projection.js';
import {bodyQuarterTurn} from './volume-chart-art.js';
import {graphicsSettings} from './graphics-settings.js';
const K=PARTICLE_KIND;
const rgb=c=>[c>>16&255,c>>8&255,c&255].map(n=>n/255);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const VOLUME_AMBIENT_PARTICLES=Object.freeze({
 garden:{kind:K.spore,color:[.48,.77,.56],size:[2.0,4.4],speed:8,life:[4,8],opacity:.58},
 crystal:{kind:K.ion,color:[.57,.79,.96],size:[1.5,3.8],speed:7,life:[4,8],opacity:.59},
 basalt:{kind:K.dust,color:[.67,.43,.34],size:[2.1,5.1],speed:16,life:[3,8],opacity:.42},
 salts:{kind:K.dust,color:[.72,.70,.54],size:[1.8,4.6],speed:14,life:[3,7],opacity:.38},
 root:{kind:K.spore,color:[.69,.39,.61],size:[1.7,4.1],speed:4,life:[4,9],opacity:.43},
 vein:{kind:K.spore,color:[.40,.73,.68],size:[1.5,3.4],speed:5,life:[4,8],opacity:.47},
 sulfur:{kind:K.dust,color:[.76,.58,.29],size:[1.6,4.5],speed:6,life:[4,8],opacity:.38},
 deep:{kind:K.ion,color:[.67,.50,.96],size:[1.3,3.5],speed:4,life:[4,8],opacity:.47},
});
export function volumeParticleEmitterActive(p){
 if(!p||p.hp===0||!p.powered||p.enabled===false)return false;
 if(p.kind==='drill')return Boolean(p.process)&&totalCargo(p)===0;
 if(p.kind==='furnace')return Boolean(smeltingJob(p));
 if(p.kind==='belt')return totalCargo(p)>0;
 return p.kind==='machine'||p.kind==='lamp'||p.kind==='relay';
}
export function attachVolumeParticles(scene,state){
 const pool=createVolumeParticlePool(),world=state.world,r=particleRandom(world.seed^0x5bc268df),ambient=createParticleEmissionBudget(27,12),machines=createParticleEmissionBudget(52,12),actions=createParticleEmissionBudget(28,10);
 const totalKinds={},sourceCounts={};
 const note=(kind,source)=>{counts[kind]=(counts[kind]??0)+1;totalKinds[kind]=(totalKinds[kind]??0)+1;sourceCounts[source]=(sourceCounts[source]??0)+1;};
 let ambientClock=0,machineClock=0,miningClock=0,floraClock=0,faunaClock=0,unitCursor=0,floraCursor=0,caveCursor=0,faunaCursor=0,candidates=[],flora=[],caveFlora=[],fauna=[],footTravel=0,lastFoot=[...state.actor.position],listAt=-Infinity,wasEnabled=false,counts={};
 const between=(a,b)=>a+(b-a)*r(),randomOffset=(frame,x,y,z)=>vadd(vadd(vscale(frame.right,x),vscale(frame.forward,y)),vscale(frame.up,z));
 const spawn=(position,frame,{kind,color,size,life,opacity,speed,up,gravity=0,priority=0,spread=1,source='machine',gravityAxis=frame.up,cave=false})=>{
  const direction=randomOffset(frame,between(-speed,speed)*spread,between(-speed,speed)*spread,up??between(-speed*.16,speed*.3));
  if(pool.spawn({position,velocity:direction,acceleration:vscale(gravityAxis,gravity),kind,color,size,life,opacity,priority,cave}))note(kind,source);
 };
 function ambientMote(){
  const pos=state.actor.position,depth=volumeDepth(world,pos),cave=depth>35,frame=state.actor.frame,angle=r()*Math.PI*2,dist=cave?between(25,160):between(45,590),delta=randomOffset(frame,Math.cos(angle)*dist,Math.sin(angle)*dist,0);
  let point=vadd(pos,delta),biome;
  if(cave){point=vadd(point,vscale(frame.up,between(8,52)));if(sampleVolumeDensity(world,point)>-6||volumeDepth(world,point)<25)return;biome=caveBiomeAt(world,point);}
  else{const n=vnorm(point);point=vscale(n,planetSurfaceRadius(world,n)+between(13,96));biome=surfaceBiomeAt(world,n);}
  const profile=VOLUME_AMBIENT_PARTICLES[biome],basis=planetTangentBasis(point),vel=vadd(vscale(basis.forward,profile.speed*.62),vscale(basis.right,profile.speed*.23)),lift=between(-.55,1.3);
  if(pool.spawn({position:point,velocity:vadd(vel,vscale(basis.up,lift)),acceleration:vscale(basis.up,between(-.12,.1)),kind:profile.kind,color:profile.color,size:between(...profile.size),life:between(...profile.life),opacity:profile.opacity,priority:0,cave}))note(profile.kind,'air');
 }
 function pointAt(p,x,y,z){
  const origin=p.volumeLastPoint??p.volumeApprox??volumeUnitCenter(world,p,{accurate:true});if(!origin)return null;
  if(p.volumeArtAxes){const a=bodyQuarterTurn(p.dir)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return volumeModelPoint(origin,p.volumeArtAxes,[x*c-y*s,x*s+y*c,z],p.kind==='belt'?1:Math.SQRT2);}
  return vadd(origin,vscale(vnorm(origin),z));
 }
 function emitUnit(p){
  let point,frame;
  const at=(x,y,z)=>{point=pointAt(p,x,y,z);if(point)frame=planetTangentBasis(point);return point;};
  if(p.kind==='drill'&&at(0,0,3)){
   const color=rgb(MATERIALS[p.process]?.color??0x9d8b7a);
   spawn(point,frame,{kind:K.chip,color,size:between(2.2,4.1),life:between(.36,.65),opacity:.92,speed:14,up:between(16,25),gravity:-48,priority:2});
   if(r()<.20&&machines.take())spawn(point,frame,{kind:K.spark,color:[1.2,.72,.28],size:between(1.4,2.4),life:between(.24,.42),opacity:.88,speed:14,up:between(9,19),gravity:-28,priority:2});
   if(r()<.4&&machines.take())spawn(point,frame,{kind:K.dust,color,size:between(3,6),life:between(.55,1.05),opacity:.38,speed:5,up:between(3,9),gravity:1,priority:1});
  }else if(p.kind==='furnace'&&at(10,-10,59)){
   spawn(point,frame,{kind:K.smoke,color:[.52,.40,.45],size:between(7,12),life:between(1.5,2.8),opacity:.43,speed:3.3,up:between(12,21),gravity:2.4,priority:1});
   if(r()<.45&&machines.take())spawn(point,frame,{kind:K.ember,color:[1.2,.53,.17],size:between(1.1,2.8),life:between(.45,.85),opacity:.88,speed:5,up:between(13,23),gravity:-8,priority:2});
  }else if(p.kind==='machine'&&at(r()<.5?13:21,-12,47)){
   spawn(point,frame,{kind:K.smoke,color:[.49,.55,.57],size:between(5,8),life:between(.9,1.85),opacity:.31,speed:2.5,up:between(10,18),gravity:1.6,priority:1});
  }else if(p.kind==='belt'&&at(0,0,4)){
   spawn(point,frame,{kind:K.dust,color:[.55,.47,.42],size:between(1,2.3),life:between(.25,.55),opacity:.21,speed:4,up:between(2,7),gravity:-7,priority:1});
  }else if((p.kind==='lamp'||p.kind==='relay')&&at(0,0,p.kind==='lamp'?28:64)){
   spawn(point,frame,{kind:K.ion,color:[.95,.79,.45],size:between(1,2),life:between(.75,1.4),opacity:.28,speed:3,up:between(1,5),gravity:0,priority:0});
  }
 }
 state.updateVolumeParticles=(time,delta)=>{
  const started=performance.now(),dt=clamp(delta/1000,0,.1),enabled=graphicsSettings.enabled('particles');counts={};
  if(!enabled){if(wasEnabled)pool.clear();wasEnabled=false;state.particleMetrics={...pool.metrics,drawn:0,enabled:false,updateMs:performance.now()-started};return null;}
  if(!wasEnabled){ambientClock=.18;machineClock=.16;floraClock=.7;miningClock=0;faunaClock=0;footTravel=0;lastFoot=[...state.actor.position];wasEnabled=true;}
  pool.advance(dt);ambient.advance(dt);machines.advance(dt);actions.advance(dt);ambientClock+=dt;machineClock+=dt;floraClock+=dt;miningClock+=dt;faunaClock+=dt;
  if(ambientClock>.10){ambientClock%=.10;const n=ambient.take(3);for(let i=0;i<n;i++)ambientMote();}
  if(time-listAt>500){listAt=time;const pos=state.actor.position;
   candidates=scene.units.filter(p=>volumeParticleEmitterActive(p)&&p.volumeLastPoint&&vlength(vsub(p.volumeLastPoint,pos))<780);
   flora=[...state.natureViews].filter(p=>p.kind==='tree'&&p.volumeLastPoint&&p.hp!==0&&vlength(vsub(p.volumeLastPoint,pos))<430);
   caveFlora=(state.caveBillboards??[]).filter(p=>(p.type==='fungi'||p.type==='fan'||p.type==='mat')&&p.opacity>.35&&vlength(vsub(p.point,pos))<210);
   fauna=Object.values(scene.snapshot?.volumeEnemies??{}).filter(e=>e.moving&&e.position&&vlength(vsub(e.position,pos))<360);
   unitCursor%=Math.max(1,candidates.length);floraCursor%=Math.max(1,flora.length);caveCursor%=Math.max(1,caveFlora.length);faunaCursor%=Math.max(1,fauna.length);}
  if(machineClock>.14){machineClock%=.14;let budget=machines.take(Math.min(9,candidates.length));
   for(let i=0;i<budget;i++){const p=candidates[unitCursor++%candidates.length];if(volumeParticleEmitterActive(p)&&(p.kind!=='belt'||r()<.28)&&(p.kind!=='lamp'&&p.kind!=='relay'||r()<.25))emitUnit(p);}
  }
  if(floraClock>.65){floraClock%=.65;const depth=volumeDepth(world,state.actor.position),underground=depth>35,source=underground?caveFlora:flora;
   if(source.length){let budget=ambient.take(Math.min(2,source.length));while(budget--){const p=source[underground?caveCursor++%source.length:floraCursor++%source.length],ground=underground?p.point:p.volumeLastPoint,point=vadd(ground,vscale(vnorm(ground),underground?15:Math.min(32,(p.artHeight??25)*.65))),profile=VOLUME_AMBIENT_PARTICLES[underground?p.biome:surfaceBiomeAt(world,vnorm(ground))]??VOLUME_AMBIENT_PARTICLES.garden;
    if(sampleVolumeDensity(world,point)>0)continue;spawn(point,planetTangentBasis(point),{kind:K.spore,color:profile.color,size:between(1.7,3),life:between(2,4.5),opacity:.53,speed:4,up:between(1,4),gravity:0,priority:0,source:underground?'cave-flora':'surface-flora',cave:underground});
   }}
  }
  // Actual movement produces occasional fine regolith at a foot contact,
  // not a screen-attached aura. Stationary actors do not emit footsteps.
  const feet=state.renderPosition??state.actor.position,step=vlength(vsub(feet,lastFoot));lastFoot=[...feet];
  if(scene.walking&&step<28){footTravel+=step;if(footTravel>8&&actions.take()){footTravel%=8;const frame=state.actor.frame,point=vadd(feet,randomOffset(frame,between(-5,5),between(-4,4),2));spawn(point,frame,{kind:K.dust,color:[.64,.53,.45],size:between(2,3.8),life:between(.3,.55),opacity:.4,speed:6,up:between(2,5),gravity:-3,priority:1,source:'footstep',cave:volumeDepth(world,feet)>35});}}else footTravel=0;
  if(faunaClock>.46){faunaClock%=.46;if(fauna.length&&ambient.take()){const e=fauna[faunaCursor++%fauna.length];if(e.moving&&e.position){const frame=planetTangentBasis(e.position),point=vadd(e.position,vscale(frame.up,2));spawn(point,frame,{kind:K.dust,color:e.cave?[.61,.43,.52]:[.60,.55,.49],size:between(1.7,3.5),life:between(.35,.8),opacity:.32,speed:5,up:between(1,4),gravity:-1,priority:0,source:'fauna',cave:Boolean(e.cave)});}}}
  if(miningClock>.09){miningClock%=.09;const hit=state.mining?.hit??(state.serverMining?state.aim:null);if(hit?.point){
   const point=vadd(hit.point,vscale(hit.normal??vnorm(hit.point),2)),color=rgb(MATERIALS[hit.material]?.color??0x8c827c),frame=planetTangentBasis(hit.normal??vnorm(point)),n=actions.take(3);
   for(let i=0;i<n;i++)spawn(point,frame,{kind:i===0?K.dust:K.chip,color,size:between(1.4,3.4),life:between(.28,.65),opacity:i===0?.37:.9,speed:12,up:between(9,24),gravity:-14,gravityAxis:vnorm(point),priority:3,source:'mining',cave:volumeDepth(world,point)>35});
  }}
  const batch=pool.pack(state.actor.position,1100);state.particleMetrics={...pool.metrics,drawn:batch.count,caveCount:batch.caveCount,surfaceCount:batch.surfaceCount,enabled:true,emitterCount:candidates.length,floraEmitters:flora.length,caveFloraEmitters:caveFlora.length,emitted:counts,totalKinds:{...totalKinds},sources:{...sourceCounts},updateMs:performance.now()-started};return batch;
 };
 scene.events.once('shutdown',()=>pool.clear());
}
