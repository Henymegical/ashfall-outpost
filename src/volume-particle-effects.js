import {mergeVolumeDeparturePlume} from './volume-departure-plume.js';
import {missionDepartureVisual} from '../shared/simulation/volume-mission-yard.js';
import {volumeFurnaceRate} from '../shared/simulation/volume-thermal.js';
import {createVolumeParticlePool,createParticleEmissionBudget,particleRandom,PARTICLE_KIND,PARTICLE_SOURCE,VOLUME_PARTICLE_LIMIT,VOLUME_PARTICLE_STRIDE} from './volume-particle-pool.js';
import {surfaceBiomeAt,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vnorm,vscale,vlength,planetSurfaceRadius,volumeDepth,sampleVolumeDensity,manualVolumeDigPlan,VOLUME_DIG_REACH} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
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
// Local reproductive motes are brighter than background aerosols but still
// physically occluded. A tighter emission cadence avoids a swarm around a
// single plant; a solid pixel core survives the terrain's reduced framebuffer.
export function volumeFloraParticleProfile(biome,cave=false){
 const base=VOLUME_AMBIENT_PARTICLES[biome]??VOLUME_AMBIENT_PARTICLES.garden;
 return {kind:K.pollen,color:base.color.map(v=>.20+v*.93),size:cave?[4.4,6.2]:[5.0,7.0],life:[3.0,5.0],opacity:.90,speed:5};
}
export function volumeParticleEmitterActive(p){
 if(!p||p.hp===0)return false;
 if(p.kind==='missionyard')return missionDepartureVisual(p).active;
 if(!p.powered||p.enabled===false)return false;
 if(p.kind==='drill')return Boolean(p.process)&&totalCargo(p)===0;
 if(p.kind==='furnace')return Boolean(smeltingJob(p))&&volumeFurnaceRate(p)>0;
 return p.kind==='machine';
}
export const miningParticleColor=(material,dust=false)=>rgb(MATERIALS[material]?.color??0x8c827c).map(v=>dust?.10+v*.85:.09+v*1.12);
// Spread active cutter motes over the physical face of the actual accepted
// excavation. The footprint is sampled against real solid/air boundaries.
export function volumeMiningParticleFace(world,hit){
 if(!hit?.point||!hit.normal)return [];
 const plan=manualVolumeDigPlan(world,hit),basis=planetTangentBasis(hit.normal),out=[{point:hit.point,material:hit.material}];
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,d=plan.faceRadius*(i%2?.68:.88),onFace=vadd(hit.point,vadd(vscale(basis.right,Math.cos(a)*d),vscale(basis.forward,Math.sin(a)*d))),origin=vadd(onFace,vscale(basis.up,22)),side=raycastVolume(world,origin,vscale(basis.up,-1),44);
  if(side&&vlength(vsub(side.point,plan.center))<=plan.radius+2)out.push({point:side.point,material:side.material});
 }
 return out;
}
export function attachVolumeParticles(scene,state){
 const pool=createVolumeParticlePool(),world=state.world,r=particleRandom(world.seed^0x5bc268df),ambient=createParticleEmissionBudget(24,12),organic=createParticleEmissionBudget(24,12),machines=createParticleEmissionBudget(76,18),actions=createParticleEmissionBudget(56,24),departure=createParticleEmissionBudget(56,30);
 const plumeBuffer=new Float32Array(VOLUME_PARTICLE_LIMIT*VOLUME_PARTICLE_STRIDE),plumeIds=new Uint8Array(VOLUME_PARTICLE_LIMIT);
 const totalKinds={},sourceCounts={};
 const note=(kind,source)=>{counts[kind]=(counts[kind]??0)+1;totalKinds[kind]=(totalKinds[kind]??0)+1;sourceCounts[source]=(sourceCounts[source]??0)+1;};
 let departureClock=0,departureUnit=null,departureSeen=null,ambientClock=0,machineClock=0,miningClock=0,floraClock=0,faunaClock=0,unitCursor=0,floraCursor=0,caveCursor=0,faunaCursor=0,candidates=[],flora=[],caveFlora=[],fauna=[],footTravel=0,footSide=1,lastFoot=[...state.actor.position],listAt=-Infinity,wasEnabled=false,counts={},faceCursor=0,faceCache=null;
 const between=(a,b)=>a+(b-a)*r(),randomOffset=(frame,x,y,z)=>vadd(vadd(vscale(frame.right,x),vscale(frame.forward,y)),vscale(frame.up,z));
 const spawn=(position,frame,{kind,color,size,life,opacity,speed,up,gravity=0,priority=0,spread=1,source='machine',gravityAxis=frame.up,cave=false,velocity=null})=>{
  const direction=velocity??randomOffset(frame,between(-speed,speed)*spread,between(-speed,speed)*spread,up??between(-speed*.16,speed*.3));
  if(pool.spawn({position,velocity:direction,acceleration:vscale(gravityAxis,gravity),kind,color,size,life,opacity,priority,cave,sourceId:PARTICLE_SOURCE[source]}))note(kind,source);
 };
 function ambientMote(){
  const pos=state.actor.position,depth=volumeDepth(world,pos),cave=depth>35&&(state.camera?.cutaway??state.cutaway??0)>.28,frame=state.actor.frame,angle=r()*Math.PI*2,dist=cave?between(25,160):between(45,590),delta=randomOffset(frame,Math.cos(angle)*dist,Math.sin(angle)*dist,0);
  let point=vadd(pos,delta),biome;
  if(cave){point=vadd(point,vscale(frame.up,between(8,52)));if(sampleVolumeDensity(world,point)>-6||volumeDepth(world,point)<25)return;biome=caveBiomeAt(world,point);}
  else{const n=vnorm(point);point=vscale(n,planetSurfaceRadius(world,n)+between(13,96));biome=surfaceBiomeAt(world,n);}
  const profile=VOLUME_AMBIENT_PARTICLES[biome],basis=planetTangentBasis(point),vel=vadd(vscale(basis.forward,profile.speed*.62),vscale(basis.right,profile.speed*.23)),lift=between(-.55,1.3);
  if(pool.spawn({position:point,velocity:vadd(vel,vscale(basis.up,lift)),acceleration:vscale(basis.up,between(-.12,.1)),kind:profile.kind,color:profile.color,size:between(...profile.size),life:between(...profile.life),opacity:profile.opacity,priority:0,cave,sourceId:PARTICLE_SOURCE.air}))note(profile.kind,'air');
 }
 function pointAt(p,x,y,z){
  const origin=p.volumeLastPoint??p.volumeApprox??volumeUnitCenter(world,p,{accurate:true});if(!origin)return null;
  if(p.volumeArtAxes){const a=bodyQuarterTurn(p.dir)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return volumeModelPoint(origin,p.volumeArtAxes,[x*c-y*s,x*s+y*c,z],p.kind==='belt'?1:Math.SQRT2);}
  return vadd(origin,vscale(vnorm(origin),z));
 }
 function emitUnit(p){
  let point,frame;
  const at=(x,y,z)=>{point=pointAt(p,x,y,z);if(point)frame=planetTangentBasis(point);return point;};
  if(p.kind==='drill'&&at(0,0,5)){
   const color=miningParticleColor(p.process);
   // Chips fan out from the physical auger toward the exposed base, rather
   // than being almost entirely hidden behind the drill's opaque sprite.
   const a=r()*Math.PI*2,dir=randomOffset(frame,Math.cos(a),Math.sin(a),0),edge=vadd(point,vscale(dir,between(10,20))),velocity=vadd(vscale(dir,between(28,48)),vscale(frame.up,between(23,40)));
   spawn(edge,frame,{kind:K.chip,color,size:between(3.9,6.7),life:between(.55,.95),opacity:.95,speed:0,velocity,gravity:-46,priority:2,source:'drill'});
   if(machines.take())spawn(vadd(point,vscale(dir,between(16,27))),frame,{kind:K.dust,color:miningParticleColor(p.process,true),size:between(7,12),life:between(.75,1.35),opacity:.58,speed:7,up:between(5,12),gravity:1,priority:1,source:'drill'});
   if(r()<.49&&machines.take())spawn(edge,frame,{kind:K.spark,color:[1.4,.85,.34],size:between(3.2,5.4),life:between(.35,.68),opacity:.95,speed:0,velocity:vadd(vscale(dir,between(35,52)),vscale(frame.up,between(14,32))),gravity:-33,priority:2,source:'drill'});
  }else if(p.kind==='furnace'&&at(10,-10,59)){
   spawn(point,frame,{kind:K.smoke,color:[.52,.40,.45],size:between(8,13),life:between(1.5,2.8),opacity:.47,speed:3.3,up:between(12,21),gravity:2.4,priority:1,source:'furnace'});
   if(r()<.45&&machines.take())spawn(point,frame,{kind:K.ember,color:[1.2,.53,.17],size:between(2.4,4.2),life:between(.45,.85),opacity:.91,speed:5,up:between(13,23),gravity:-8,priority:2,source:'furnace'});
  }else if(p.kind==='machine'&&at(r()<.5?13:21,-12,47)){
   spawn(point,frame,{kind:K.smoke,color:[.49,.55,.57],size:between(7,11),life:between(.9,1.85),opacity:.48,speed:2.5,up:between(10,18),gravity:1.6,priority:1,source:'generator'});
  }
 }
 // A brief, stylized luminous survey departure. Cosmetic only; a
 // separate bounded bucket prevents a busy factory starving this one event.
 function emitDeparture(p){
  const visual=missionDepartureVisual(p);if(!visual.active)return;
  const ground=pointAt(p,0,0,6),craft=pointAt(p,0,0,12+visual.smoothLift);if(!ground||!craft)return;
  const frame=planetTangentBasis(ground),n=departure.take(departureSeen===p.id?6:20);departureSeen=p.id;
  for(let i=0;i<n;i++){
   const angle=r()*Math.PI*2,dir=randomOffset(frame,Math.cos(angle),Math.sin(angle),0),warm=i%3!==0,trail=i%4!==0;
   if(trail){const point=vadd(craft,vscale(dir,between(1,10)));spawn(point,frame,{kind:warm?K.ember:K.ion,color:warm?[1.5,.87,.36]:[.90,1.22,1.4],size:between(6,12),life:between(.5,1.3),opacity:.95,speed:0,velocity:vadd(vscale(frame.up,-between(27,65)),vscale(dir,between(13,28))),gravity:-4,priority:3,source:'departure'});}
   else{const point=vadd(ground,vscale(dir,between(15,35)));spawn(point,frame,{kind:K.smoke,color:[.79,.65,.51],size:between(18,30),life:between(1.7,3.0),opacity:.66,speed:0,velocity:vadd(vscale(dir,between(24,49)),vscale(frame.up,between(4,17))),gravity:1,priority:2,source:'departure'});}
  }
 }
 state.updateVolumeParticles=(time,delta)=>{
  const started=performance.now(),dt=clamp(delta/1000,0,.1),enabled=graphicsSettings.enabled('particles');counts={};
  if(!enabled){if(wasEnabled)pool.clear();wasEnabled=false;state.miningImpactSeen=state.serverMiningImpact?.at??state.miningImpactSeen;state.headImpactSeen=scene.snapshot?.volumeHaul?.head?.impact?.at??state.headImpactSeen;faceCache=null;state.particleMetrics={...pool.metrics,drawn:0,enabled:false,updateMs:performance.now()-started};return null;}
  if(!wasEnabled){ambientClock=.18;machineClock=.16;floraClock=.7;miningClock=0;faunaClock=0;footTravel=0;lastFoot=[...state.actor.position];wasEnabled=true;}
  pool.advance(dt);ambient.advance(dt);organic.advance(dt);machines.advance(dt);actions.advance(dt);departure.advance(dt);departureClock+=dt;ambientClock+=dt;machineClock+=dt;floraClock+=dt;miningClock+=dt;faunaClock+=dt;
  if(ambientClock>.10){ambientClock%=.10;const n=ambient.take(3);for(let i=0;i<n;i++)ambientMote();}
  if(time-listAt>500){listAt=time;const pos=state.actor.position;
   const near=(a,b)=>vlength(vsub(a.volumeLastPoint??a.point??a.position,pos))-vlength(vsub(b.volumeLastPoint??b.point??b.position,pos));
   departureUnit=scene.units.find(p=>p.kind==='missionyard'&&volumeParticleEmitterActive(p)&&p.volumeLastPoint&&vlength(vsub(p.volumeLastPoint,pos))<880)??null;
   candidates=scene.units.filter(p=>p.kind!=='missionyard'&&volumeParticleEmitterActive(p)&&p.volumeLastPoint&&vlength(vsub(p.volumeLastPoint,pos))<780).sort(near).slice(0,48);
   flora=[...state.natureViews].filter(p=>p.kind==='tree'&&p.volumeLastPoint&&p.hp!==0&&vlength(vsub(p.volumeLastPoint,pos))<430).sort(near).slice(0,18);
   caveFlora=(state.caveBillboards??[]).filter(p=>(p.type==='fungi'||p.type==='fan'||p.type==='mat')&&p.opacity>.35&&vlength(vsub(p.point,pos))<240).sort(near).slice(0,15);
   fauna=Object.values(scene.snapshot?.volumeEnemies??{}).filter(e=>e.moving&&e.position&&vlength(vsub(e.position,pos))<360).sort(near).slice(0,12);
   unitCursor%=Math.max(1,candidates.length);floraCursor%=Math.max(1,flora.length);caveCursor%=Math.max(1,caveFlora.length);faunaCursor%=Math.max(1,fauna.length);}
  if(departureClock>.07){departureClock%=.07;if(departureUnit&&volumeParticleEmitterActive(departureUnit))emitDeparture(departureUnit);else departureSeen=null;}
  if(machineClock>.12){machineClock%=.12;let budget=machines.take(Math.min(10,candidates.length));
   for(let i=0;i<budget;i++){const p=candidates[unitCursor++%candidates.length];if(volumeParticleEmitterActive(p))emitUnit(p);}
  }
  if(floraClock>.27){floraClock%=.27;const depth=volumeDepth(world,state.actor.position),underground=depth>35&&(state.camera?.cutaway??state.cutaway??0)>.28,source=underground?caveFlora:flora;
   if(source.length){let budget=organic.take(Math.min(3,source.length));while(budget--){const p=source[underground?caveCursor++%source.length:floraCursor++%source.length],ground=underground?p.point:p.volumeLastPoint,frame=planetTangentBasis(ground),a=r()*Math.PI*2,l=underground?between(16,30):between(23,39),point=vadd(ground,randomOffset(frame,Math.cos(a)*l,Math.sin(a)*l,underground?between(28,38):Math.min(108,(p.artHeight??40)*1.4)+between(4,14))),profile=volumeFloraParticleProfile(underground?p.biome:surfaceBiomeAt(world,vnorm(ground)),underground);
    if(sampleVolumeDensity(world,point)>0)continue;spawn(point,frame,{...profile,size:between(...profile.size),life:between(...profile.life),up:between(2,5),gravity:0,priority:1,source:underground?'cave-flora':'surface-flora',cave:underground});
   }}
  }
  // Actual movement produces occasional fine regolith at a foot contact,
  // not a screen-attached aura. Stationary actors do not emit footsteps.
  const feet=state.renderPosition??state.actor.position,displacement=vsub(feet,lastFoot),step=vlength(displacement);lastFoot=[...feet];
  if(scene.walking&&state.actor.grounded&&step>0&&step<28){footTravel+=step;if(footTravel>10){footTravel%=10;const frame=state.actor.frame,dir=vnorm(displacement),side=vnorm([frame.up[1]*dir[2]-frame.up[2]*dir[1],frame.up[2]*dir[0]-frame.up[0]*dir[2],frame.up[0]*dir[1]-frame.up[1]*dir[0]]);footSide*=-1;const cave=volumeDepth(world,feet)>35&&(state.camera?.cutaway??state.cutaway??0)>.28,n=actions.take(2);
    for(let i=0;i<n;i++){const point=vadd(feet,vadd(vscale(dir,-between(3,7)),vadd(vscale(side,footSide*between(3,6)),vscale(frame.up,between(2,3)))));spawn(point,frame,{kind:K.dust,color:[.59,.49,.40],size:between(3.5,5.6),life:between(.28,.50),opacity:.43,speed:0,velocity:vadd(vscale(dir,-between(5,10)),vadd(vscale(side,footSide*between(4,7)),vscale(frame.up,between(2,6)))),gravity:-3,priority:2,source:'footstep',cave});}
   }}else footTravel=0;
  if(faunaClock>.30){faunaClock%=.30;if(fauna.length){const e=fauna[faunaCursor++%fauna.length];if(e.moving&&e.position){const frame=planetTangentBasis(e.position),dir=vnorm(e.direction??frame.forward),n=organic.take(2);for(let i=0;i<n;i++){const point=vadd(e.position,vadd(vscale(dir,-between(5,12)),randomOffset(frame,between(-8,8),between(-5,5),between(2,5))));spawn(point,frame,{kind:K.dust,color:e.cave?[.73,.54,.60]:[.72,.63,.53],size:between(4.5,8),life:between(.50,.95),opacity:.60,speed:8,up:between(3,8),gravity:-1,priority:1,source:'fauna',cave:Boolean(e.cave)});}}}}
  if(miningClock>.085){miningClock%=.085;let hit=state.mining?.hit??null;
   if(!hit&&state.serverMiningDirection){const a=state.actor;hit=raycastVolume(world,vadd(a.position,vscale(a.frame.up,16)),state.serverMiningDirection,VOLUME_DIG_REACH);if(hit&&vlength(vsub(hit.point,a.position))>VOLUME_DIG_REACH)hit=null;}
   if(hit?.point){const key=hit.point.map(x=>Math.round(x/4)).join(':')+':'+(state.worldEditRevision??0);if(faceCache?.key!==key)faceCache={key,points:volumeMiningParticleFace(world,hit)};
    const frame=planetTangentBasis(hit.normal??vnorm(hit.point)),n=actions.take(4);
    for(let i=0;i<n;i++){const target=faceCache.points[faceCursor++%faceCache.points.length],point=vadd(target.point,vscale(frame.up,2)),dust=i%2===0;spawn(point,frame,{kind:dust?K.dust:K.chip,color:miningParticleColor(target.material,dust),size:i%2?between(3.4,6.2):between(5.5,9.5),life:between(.4,.8),opacity:i%2?.94:.62,speed:17,up:between(13,32),gravity:-15,gravityAxis:vnorm(point),priority:3,source:'mining',cave:volumeDepth(world,point)>35&&(state.camera?.cutaway??state.cutaway??0)>.28});}
   }else faceCache=null;
  }
  const impact=state.serverMiningImpact;
  if(impact&&impact.at!==state.miningImpactSeen){state.miningImpactSeen=impact.at;const frame=planetTangentBasis(impact.normal),points=impact.samplePoints?.length?impact.samplePoints:[impact.point],n=actions.take(Math.min(18,6+points.length*2));
   state.particleLastImpact={...impact,emitted:n};
   for(let i=0;i<n;i++){const index=i%points.length,source=points[index],point=vadd(source,vscale(frame.up,3)),dust=i%3===0;spawn(point,frame,{kind:dust?K.dust:K.chip,color:miningParticleColor(impact.sampleMaterials?.[index]??impact.material,dust),size:dust?between(7,12):between(4.5,7.5),life:between(.55,1.1),opacity:dust?.67:1,speed:25,up:between(13,38),gravity:-20,gravityAxis:vnorm(point),priority:3,source:'mining-impact',cave:volumeDepth(world,point)>35&&(state.camera?.cutaway??state.cutaway??0)>.28});}
  }
  const headImpact=scene.snapshot?.volumeHaul?.head?.impact;
  if(headImpact&&headImpact.at!==state.headImpactSeen){state.headImpactSeen=headImpact.at;if(vlength(vsub(headImpact.point,state.actor.position))<420){const frame=planetTangentBasis(headImpact.normal??vnorm(headImpact.point)),points=headImpact.samplePoints?.length?headImpact.samplePoints:[headImpact.point],n=actions.take(Math.min(14,4+points.length*2));for(let i=0;i<n;i++){const index=i%points.length,point=vadd(points[index],vscale(frame.up,4)),dust=i%3===0;spawn(point,frame,{kind:dust?K.dust:K.chip,color:miningParticleColor(headImpact.sampleMaterials?.[index]??headImpact.material,dust),size:dust?between(6,10):between(3.2,6),life:between(.5,1.0),opacity:dust?.55:.9,speed:18,up:between(8,28),gravity:-20,gravityAxis:vnorm(point),priority:3,source:'head-impact',cave:true});}}}
  let batch=pool.pack(state.actor.position,1100);if(departureUnit&&volumeParticleEmitterActive(departureUnit)){const visual=missionDepartureVisual(departureUnit),ground=pointAt(departureUnit,0,0,6),craft=pointAt(departureUnit,0,0,16+visual.lift);if(ground&&craft)batch=mergeVolumeDeparturePlume(batch,{ground,craft,frame:planetTangentBasis(ground),elapsed:departureUnit.elapsed,active:visual.active},plumeBuffer,plumeIds);}
  state.particleMetrics={...pool.metrics,drawn:batch.count,departurePlume:batch.plumeCount??0,caveCount:batch.caveCount,surfaceCount:batch.surfaceCount,enabled:true,emitterCount:candidates.length,floraEmitters:flora.length,caveFloraEmitters:caveFlora.length,miningFacePoints:faceCache?.points.length??0,emitted:counts,totalKinds:{...totalKinds},sources:{...sourceCounts},updateMs:performance.now()-started};return batch;
 };
 scene.events.once('shutdown',()=>pool.clear());
}
