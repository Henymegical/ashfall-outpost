import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,baseVolumeDensity,serializePlanetVolume,excavateVolume} from './planet-volume.js';
import {RIFT_PROFILE,createRiftHydrology,riftWaterAt,riftRouteStatus,stepRiftHydrology,serializeRiftHydrology} from './volume-rift-facility.js';
import {floodHeight,totalBasinWater,setBasinPump} from './volume-hydrology.js';

test('Rift authored rooms occupy actual shared spherical density and preserve default landing geology',()=>{
 const normal=createPlanetVolume(7),rift=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=rift.riftFacility;
 assert.ok(f);assert.equal(normal.riftFacility,undefined);
 const p=f.point(-510,0,-115+f.offset),wall=f.point(-620,0,-115+f.offset),far=f.point(1300,500,0);
 assert.ok(sampleVolumeDensity(rift,p)<0&&sampleVolumeDensity(rift,wall)>0);
 assert.equal(baseVolumeDensity(rift,far),baseVolumeDensity(normal,far));
 assert.equal(serializePlanetVolume(normal).profile,undefined);
 const raw=serializePlanetVolume(rift);assert.equal(raw.profile,RIFT_PROFILE);
 const restored=createPlanetVolume(7,raw);assert.equal(sampleVolumeDensity(restored,p),sampleVolumeDensity(rift,p));
 const edit=excavateVolume(rift,wall,26);assert.equal(edit.error,'structural-rock');assert.equal(rift.edits.size,0);
});
test('a real lattice-surveyed Rift basin moves finite water between two physical routes and persists',()=>{
 const world=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=world.riftFacility;
 const h=createRiftHydrology(f,p=>sampleVolumeDensity(world,p));
 assert.ok(h.survey.columns.get('archive').length>100&&h.survey.columns.get('gallery').length>100);
 const initial=totalBasinWater(h.system),before=riftRouteStatus(h),energy=h.energyKJ;
 assert.ok(before.find(x=>x.basin==='archive').unsafe);
 assert.equal(setBasinPump(h.system,'archive-drain',true),true);
 for(let i=0;i<500;i++)stepRiftHydrology(h,100);
 const after=riftRouteStatus(h);
 assert.ok(Math.abs(totalBasinWater(h.system)-initial)<1e-4);
 assert.ok(after.find(x=>x.basin==='archive').depth<before.find(x=>x.basin==='archive').depth);
 assert.ok(floodHeight(h.system,'gallery')>-169+f.offset);
 assert.ok(h.energyKJ<energy);
 const raw=serializeRiftHydrology(h),restored=createRiftHydrology(f,p=>sampleVolumeDensity(world,p),raw);
 assert.deepEqual(serializeRiftHydrology(restored),raw);
 console.log('RIFT_REAL_BASINS',JSON.stringify({columns:[...h.survey.columns].map(([id,c])=>[id,c.length]),before,after,levels:['archive','gallery'].map(id=>[id,floodHeight(h.system,id)]),energy:h.energyKJ}));
});

test('finite energy and local panel controls cannot pump remotely or fabricate water',async()=>{
 const {commandRiftPump,RIFT_PUMP_KW}=await import('./volume-rift-facility.js');
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p));
 assert.equal(commandRiftPump(h,f.galleryEntry,true),'out-of-range');
 assert.equal(commandRiftPump(h,f.pumpPanel,true,()=>false),'blocked');
 assert.equal(commandRiftPump(h,f.pumpPanel,true),null);
 h.energyKJ=RIFT_PUMP_KW*.05;
 const full=totalBasinWater(h.system),before=h.system.volumes.get('archive');stepRiftHydrology(h,1000);
 assert.equal(h.energyKJ,0);const after=h.system.volumes.get('archive');assert.ok(after<before);stepRiftHydrology(h,1000);assert.equal(h.system.volumes.get('archive'),after);assert.ok(Math.abs(totalBasinWater(h.system)-full)<1e-4);
});
test('structural envelope cannot be graded, backfilled, or changed by incoming edited nodes',async()=>{
 const {gradeVolumeSurface,terraformVolumeSurface,backfillVolumeCave,applyVolumeEdits}=await import('./planet-volume.js');
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,p=f.point(-510,0,-140+f.offset),surface=f.archiveEntry;
 assert.equal(backfillVolumeCave(w,p,24,100).error,'structural-rock');
 assert.equal(gradeVolumeSurface(w,surface,Math.hypot(...surface),48).error,'structural-rock');
 assert.equal(terraformVolumeSurface(w,surface,Math.hypot(...surface),36,100).error,'structural-rock');
 const key=p.map(v=>Math.round(v/16)).join(':');applyVolumeEdits(w,[[key,-500,1]]);assert.equal(w.edits.size,0);
});
test('Rift pump is an authoritative match action advanced once, not once per player, and restored',async()=>{
 const {createMatch,addPlayer,applyCommand,stepMatch}=await import('./match.js');
 const {parseVolumeCommand,serializeVolumeMatch}=await import('./volume-match.js');
 const {createVolumePlayer}=await import('./planet-volume-player.js');
 const m=createMatch(0,7,{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}}),a=addPlayer(m,'a'),b=addPlayer(m,'b'),h=m.riftHydrology;
 const cmd=(id,enabled)=>parseVolumeCommand({type:'volume-rift-pump',id,enabled});
 assert.equal(cmd(1,'yes'),null);assert.equal(applyCommand(m,a,cmd(1,true)).error,'out-of-range');
 a.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.riftFacility.pumpPanel});
 assert.equal(applyCommand(m,a,cmd(2,true)).error,null);
 const e=h.energyKJ;stepMatch(m,50);assert.ok(Math.abs(e-h.energyKJ-1.2)<1e-6);
 const saved=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(saved))});
 assert.deepEqual(serializeRiftHydrology(restored.riftHydrology),saved.riftHydrology);
 assert.equal(createMatch(0,7,{volume:true}).riftHydrology,undefined);
});
test('adaptive entry remains physically walkable both ways across varied planetary seeds',async()=>{
 const {campaignRiftSeed}=await import('./volume-campaign.js');const {createVolumePlayer,stepVolumePlayer}=await import('./planet-volume-player.js');const {vsub,vdot,vlength,volumeDepth}=await import('./planet-volume.js');
 for(const root of [7,151,3072]){
  const w=createPlanetVolume(campaignRiftSeed(root),{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p));assert.ok(h.survey.columns.get('archive').length>300);
  const a=createVolumePlayer(w,{position:f.archiveEntry}),walk=target=>{for(let i=0;i<250;i++){const d=vsub(target,a.position);if(vlength(d)<30)return true;stepVolumePlayer(w,a,{x:vdot(d,a.frame.right),y:vdot(d,a.frame.forward)},50);}return false;};
  assert.ok(walk(f.pumpPanel));assert.ok(volumeDepth(w,a.position)>50);assert.ok(walk(f.archiveEntry));assert.ok(volumeDepth(w,a.position)<30);
 }
});
test('the actual actor cannot advance beyond safe wading depth until the archive is drained',async()=>{
 const {createVolumePlayer,stepVolumePlayer}=await import('./planet-volume-player.js');const {vsub,vdot,vlength}=await import('./planet-volume.js');
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p)),r=f.routes[0],target=f.point(r.x-20,r.y,r.floor+3),p=createVolumePlayer(w,{position:f.pumpPanel});
 const waterDepthAt=q=>riftWaterAt(h,q)?.depth??0;
 function walk(){let max=0;for(let i=0;i<600;i++){const d=vsub(target,p.position),depth=waterDepthAt(p.position);max=Math.max(max,depth);if(vlength(d)<3)return {reached:true,max};stepVolumePlayer(w,p,{x:vdot(d,p.frame.right),y:vdot(d,p.frame.forward),speedScale:Math.max(.15,1-depth/22),waterDepthAt},25);}return {reached:false,max};}
 const before=walk();assert.equal(before.reached,false);assert.ok(before.max>7&&before.max<=9.12);
 setBasinPump(h.system,'archive-drain',true);stepRiftHydrology(h,65000);const after=walk();assert.ok(after.reached&&after.max===0);assert.ok(riftRouteStatus(h).find(r=>r.basin==='gallery').unsafe);
});

test('Rift survey requires local real terminals, a safe archive and two readings before one durable completion',async()=>{
 const {commandRiftPump,commandRiftSurvey,riftSurveyStages,riftSurveyGuidance,projectRiftHydrology,RIFT_WADE_DEPTH}=await import('./volume-rift-facility.js');
 const w=createPlanetVolume(2445590304,{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p)),initial=totalBasinWater(h.system);
 assert.equal(commandRiftSurvey(h,f.archiveEntry,'archive'),'out-of-range');assert.equal(commandRiftSurvey(h,f.surveyStations.archive,'archive',()=>false),'blocked');assert.ok(['archive-flooded','water-unsafe'].includes(commandRiftSurvey(h,f.surveyStations.archive,'archive')));assert.equal(commandRiftSurvey(h,f.pumpPanel,'panel'),'survey-incomplete');
 assert.equal(riftSurveyGuidance(projectRiftHydrology(h)).number,1);assert.equal(commandRiftPump(h,f.pumpPanel,true),null);for(let i=0;i<1200&&!h.progress.archiveCleared;i++)stepRiftHydrology(h,50);assert.ok(h.progress.archiveCleared);assert.equal(commandRiftPump(h,f.pumpPanel,false),null);const route=riftRouteStatus(h).find(r=>r.basin==='archive');assert.ok(route.depth<=RIFT_WADE_DEPTH-1.5);
 assert.equal(commandRiftSurvey(h,f.surveyStations.archive,'archive'),null);assert.equal(commandRiftSurvey(h,f.surveyStations.archive,'archive'),'already-surveyed');assert.equal(commandRiftSurvey(h,f.surveyStations.gallery,'gallery'),null);assert.equal(commandRiftSurvey(h,f.pumpPanel,'panel'),null);assert.equal(commandRiftSurvey(h,f.pumpPanel,'panel'),'already-surveyed');
 assert.ok(riftSurveyStages(projectRiftHydrology(h)).every(s=>s.done));assert.equal(riftSurveyGuidance(projectRiftHydrology(h)),null);assert.ok(Math.abs(totalBasinWater(h.system)-initial)<1e-4);const saved=serializeRiftHydrology(h),restored=createRiftHydrology(f,p=>sampleVolumeDensity(w,p),saved);assert.deepEqual(restored.progress,h.progress);
});

test('optional lower gallery reversal requires completed original survey, finite energy and a real second local reading',async()=>{
 const {commandRiftPump,commandRiftSurvey,riftLowerRouteStatus,riftSurveyStages,projectRiftHydrology}=await import('./volume-rift-facility.js');
 const {parseVolumeCommand}=await import('./volume-match.js');
 const w=createPlanetVolume(2445590304,{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p)),mass=totalBasinWater(h.system);
 assert.equal(parseVolumeCommand({type:'volume-rift-pump',id:1,enabled:true,direction:'wrong'}),null);
 assert.equal(commandRiftPump(h,f.pumpPanel,true,()=>true,'gallery'),'survey-incomplete');
 assert.equal(commandRiftSurvey(h,f.surveyStations['gallery-lower'],'gallery-lower'),'survey-incomplete');
 assert.equal(commandRiftPump(h,f.pumpPanel,true),null);for(let i=0;i<1200&&!h.progress.archiveCleared;i++)stepRiftHydrology(h,50);assert.equal(commandRiftPump(h,f.pumpPanel,false),null);
 assert.equal(commandRiftSurvey(h,f.surveyStations.archive,'archive'),null);assert.equal(commandRiftSurvey(h,f.surveyStations.gallery,'gallery'),null);assert.equal(commandRiftSurvey(h,f.pumpPanel,'panel'),null);
 const original=serializeRiftHydrology(h);delete original.extension;delete original.basins.switches['gallery-drain'];const migrated=createRiftHydrology(f,p=>sampleVolumeDensity(w,p),original);
 assert.equal(migrated.extension.started,false);assert.equal(migrated.system.switches.get('gallery-drain'),false);
 assert.ok(riftLowerRouteStatus(h).unsafe);const energy=h.energyKJ;assert.equal(commandRiftPump(h,f.galleryEntry,true,()=>true,'gallery'),'out-of-range');
 assert.equal(commandRiftPump(h,f.pumpPanel,true,()=>true,'gallery'),null);assert.equal(h.system.switches.get('archive-drain'),false);assert.equal(h.system.switches.get('gallery-drain'),true);
 assert.equal(commandRiftSurvey(h,f.pumpPanel,'gallery-report'),'survey-incomplete');
 for(let i=0;i<1800&&!h.extension.cleared;i++)stepRiftHydrology(h,50);assert.ok(h.extension.cleared&&!riftLowerRouteStatus(h).unsafe&&riftRouteStatus(h)[0].unsafe);
 assert.equal(commandRiftPump(h,f.pumpPanel,false,()=>true,'gallery'),null);assert.ok(h.energyKJ<energy);assert.ok(Math.abs(totalBasinWater(h.system)-mass)<1e-4);
 assert.equal(commandRiftSurvey(h,f.pumpPanel,'gallery-lower'),'out-of-range');assert.equal(commandRiftSurvey(h,f.surveyStations['gallery-lower'],'gallery-lower',()=>false),'blocked');assert.equal(commandRiftSurvey(h,f.surveyStations['gallery-lower'],'gallery-lower'),null);assert.equal(commandRiftSurvey(h,f.surveyStations['gallery-lower'],'gallery-lower'),'already-surveyed');assert.equal(commandRiftSurvey(h,f.pumpPanel,'gallery-report'),null);assert.equal(commandRiftSurvey(h,f.pumpPanel,'gallery-report'),'already-surveyed');
 assert.ok(h.extension.complete);assert.equal(riftSurveyStages(projectRiftHydrology(h)).length,5);assert.ok(riftSurveyStages(projectRiftHydrology(h)).every(s=>s.done));assert.deepEqual(createRiftHydrology(f,p=>sampleVolumeDensity(w,p),serializeRiftHydrology(h)).extension,h.extension);
});

test('second gallery entrance is walkable on eight actual campaign seeds, including high-surface owner world',async()=>{
 const {campaignRiftSeed}=await import('./volume-campaign.js');const {createVolumePlayer,stepVolumePlayer}=await import('./planet-volume-player.js');const {vnorm,vsub,vdot,vscale,vlength,volumeDepth}=await import('./planet-volume.js');const {commandRiftPump,commandRiftSurvey}=await import('./volume-rift-facility.js');
 for(const root of [7,512,117167442,1313,2027,151,3072,10000]){
  const w=createPlanetVolume(campaignRiftSeed(root),{profile:RIFT_PROFILE}),f=w.riftFacility,h=createRiftHydrology(f,p=>sampleVolumeDensity(w,p));commandRiftPump(h,f.pumpPanel,true);for(let i=0;i<1200&&!h.progress.archiveCleared;i++)stepRiftHydrology(h,50);commandRiftPump(h,f.pumpPanel,false);
  for(const site of ['archive','gallery','panel'])assert.equal(commandRiftSurvey(h,f.surveyStations[site],site),null);commandRiftPump(h,f.pumpPanel,true,()=>true,'gallery');for(let i=0;i<1800&&!h.extension.cleared;i++)stepRiftHydrology(h,50);assert.ok(h.extension.cleared);commandRiftPump(h,f.pumpPanel,false,()=>true,'gallery');
  const a=createVolumePlayer(w,{position:f.galleryEntry}),waterDepthAt=p=>riftWaterAt(h,p)?.depth??0,route=[-1090,-1060,-1020,-980,-940,-900,-860,-820,-790,-760,-730,-704];
  for(const x of [...route,...route.slice(0,-1).reverse()]){const goal=f.point(x,0,f.offset);let reached=false;for(let i=0;i<450;i++){const d=vsub(goal,a.position),flat=vsub(d,vscale(a.frame.up,vdot(d,a.frame.up))),distance=vlength(flat);if(distance<12){reached=true;break;}const dir=vnorm(flat),yaw=Math.atan2(-vdot(dir,a.frame.right),vdot(dir,a.frame.forward)),depth=waterDepthAt(a.position);stepVolumePlayer(w,a,{x:0,y:1,yaw,speedScale:Math.max(.15,1-depth/22),waterDepthAt,jump:a.grounded&&i>60&&i%20===0},50);assert.ok(waterDepthAt(a.position)<9.2);}
   assert.ok(reached,'real gallery route seed '+root+' waypoint '+x);
  }assert.ok(volumeDepth(w,a.position)<20,'returns to real surface');
 }
});

test('finite pump service consumes exactly one private cell, needs a dry stopped reachable panel and preserves water/evidence',async()=>{
 const {createMatch,addPlayer,applyCommand}=await import('./match.js'),{parseVolumeCommand,serializeVolumeMatch}=await import('./volume-match.js'),{createVolumePlayer}=await import('./planet-volume-player.js'),{commandRiftRecharge,RIFT_RESERVE_KJ,RIFT_SERVICE_CELL_KJ}=await import('./volume-rift-facility.js');
 const m=createMatch(0,7,{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}}),a=addPlayer(m,'a'),b=addPlayer(m,'b'),h=m.riftHydrology,p=m.volumeWorld.riftFacility.pumpPanel;a.bag.cell=1;b.bag.cell=1;h.energyKJ=RIFT_RESERVE_KJ-RIFT_SERVICE_CELL_KJ-100;const cmd=id=>parseVolumeCommand({type:'volume-rift-recharge',id});assert.ok(cmd(1));assert.equal(cmd(0),null);assert.equal(applyCommand(m,a,cmd(1)).error,'out-of-range');assert.equal(a.bag.cell,1);
 a.volumeActor=createVolumePlayer(m.volumeWorld,{position:p});assert.equal(commandRiftRecharge(h,p,a.bag,()=>false),'blocked');const pump=(id,enabled)=>parseVolumeCommand({type:'volume-rift-pump',id,enabled});assert.equal(applyCommand(m,a,pump(2,true)).error,null);assert.equal(applyCommand(m,a,cmd(3)).error,'pump-running');assert.equal(a.bag.cell,1);assert.equal(applyCommand(m,a,pump(4,false)).error,null);
 const water=totalBasinWater(h.system),volumes=[...h.system.volumes],progress=structuredClone(h.progress),extension=structuredClone(h.extension),energy=h.energyKJ;assert.equal(applyCommand(m,a,cmd(5)).moved,RIFT_SERVICE_CELL_KJ);assert.equal(a.bag.cell,0);assert.equal(b.bag.cell,1);assert.equal(h.energyKJ,energy+RIFT_SERVICE_CELL_KJ);assert.equal(h.serviceCells,1);assert.equal(applyCommand(m,a,cmd(5)).error,'stale-action');assert.deepEqual([...h.system.volumes],volumes);assert.ok(Math.abs(totalBasinWater(h.system)-water)<1e-6);assert.deepEqual(h.progress,progress);assert.deepEqual(h.extension,extension);
 b.volumeActor=createVolumePlayer(m.volumeWorld,{position:p});assert.equal(applyCommand(m,b,cmd(1)).error,'reserve-too-full');assert.equal(b.bag.cell,1);h.energyKJ=0;assert.equal(applyCommand(m,a,cmd(6)).error,'cell-required');assert.equal(h.energyKJ,0);assert.equal(applyCommand(m,b,cmd(2)).moved,RIFT_SERVICE_CELL_KJ);assert.equal(h.energyKJ,RIFT_SERVICE_CELL_KJ);assert.equal(b.bag.cell,0);assert.equal(h.serviceCells,2);
 const save=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(save))});assert.deepEqual(serializeRiftHydrology(restored.riftHydrology),save.riftHydrology);
});
