import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {lineClearVolume,fireVolumePlayer,startVolumeRaid,stepVolumeCombat,surfaceRoundPath,surfaceRoundGround,reconcileVolumeFauna,volumeIndustrialActivity,VOLUME_FAUNA_RANGES,projectVolumeEnemy} from './volume-combat.js';
import {volumeUnitCenter,VOLUME_GRID_SPAWN,canonicalVolumeCell} from './volume-grid.js';
import {vlength,vsub,vadd,vscale,vnorm,volumeDepth,createPlanetVolume,vdot,sampleVolumeDensity} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {unit,supply} from './factory.js';
import {baseThreat} from './surface-ecology.js';
test('unified planet has real physically spawned surface raids and underground habitat actors',()=>{
 const match=createMatch(0,7,{volume:true}),p=addPlayer(match,'p');stepMatch(match);
 assert.ok([...match.volumeCombat.enemies.values()].some(e=>!e.cave));assert.ok(startVolumeRaid(match,true));
 assert.ok([...match.volumeCombat.enemies.values()].some(e=>e.raid));
 const point=match.volumeWorld.mouth.chamber;p.volumeActor=createVolumePlayer(match.volumeWorld,{position:point});p.health=100;
 for(let i=0;i<5;i++)stepMatch(match);
 const underground=[...match.volumeCombat.enemies.values()].filter(e=>e.cave);
 assert.ok(underground.length>0);assert.ok(underground.every(e=>volumeCanOccupy(match.volumeWorld,e.actor.position)&&volumeDepth(match.volumeWorld,e.actor.position)>110));
});
test('real server-shot projectile intersects a creature, respects cooldown and cannot shoot through solid rock',()=>{
 const match=createMatch(0,7,{volume:true}),p=addPlayer(match,'p');stepMatch(match);startVolumeRaid(match,true);
 const enemy=[...match.volumeCombat.enemies.values()].find(e=>e.raid);
 const base=enemy.actor.position,point=vadd(base,vscale(enemy.actor.frame.forward,-85)),up=vnorm(point);
 const candidate=createVolumePlayer(match.volumeWorld,{position:vscale(up,Math.hypot(...base)+6)});
 p.volumeActor=candidate;p.health=100;enemy.actor.moveSpeed=0;enemy.phase='recover';enemy.attackAt=1e9;
 const a=vadd(p.volumeActor.position,vscale(p.volumeActor.frame.up,14)),b=vadd(enemy.actor.position,vscale(enemy.actor.frame.up,9));
 assert.ok(lineClearVolume(match.volumeWorld,a,b),'fixture has real open line of sight');
 const health=enemy.health;assert.equal(fireVolumePlayer(match,p,vnorm(vsub(b,a))).error,null);assert.equal(fireVolumePlayer(match,p,vnorm(vsub(b,a))).error,'cooldown');
 for(let i=0;i<6;i++)stepMatch(match);
 assert.ok(enemy.health<health||!match.volumeCombat.enemies.has(enemy.id));
 const chamber=match.volumeWorld.mouth.chamber,solid=vscale(vnorm(chamber),Math.hypot(...chamber)-350);assert.equal(lineClearVolume(match.volumeWorld,chamber,solid),false);
});
test('a powered turret physically intercepts native pressure on the existing relay',()=>{
 const match=createMatch(0,7,{volume:true}),p=addPlayer(match,'p'),core=match.units.find(u=>u.kind==='relay');
 const turret=Object.assign(unit('turret',VOLUME_GRID_SPAWN.x-224,VOLUME_GRID_SPAWN.y+64),{volumeGrid:true});
 match.units.push(turret);match.unitsById.set('turret-test',turret);match.powerOverride=true;supply(match.units,true);startVolumeRaid(match,true);
 const before=match.volumeCombat.enemies.size;let shot=false;
 for(let i=0;i<400;i++){stepMatch(match);if([...match.volumeCombat.shots.values()].some(s=>s.source==='turret'))shot=true;if(match.phase==='lost')break;}
 assert.ok(shot,'turret fired actual projectile');assert.ok(match.coreHealth>0);assert.ok(match.volumeCombat.enemies.size<before+12);
});

test('surface game projectile stays at fixed clearance over real uphill and downhill terrain without extending range',()=>{
 const w=createPlanetVolume(7);let uphill=false,downhill=false;
 for(const axis of [[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]]){
  const start=surfaceRoundGround(w,vnorm([.5,.4,1])),a=vadd(start,vscale(vnorm(start),14));
  const path=surfaceRoundPath(w,a,axis,370);assert.equal(path.points.length,38);
  for(const p of path.points){const ground=surfaceRoundGround(w,p);assert.ok(Math.abs(vlength(p)-vlength(ground)-14)<.02);}
  const diff=vlength(path.points.at(-1))-vlength(a);uphill||=diff>2;downhill||=diff< -2;
  assert.ok(Math.abs(vdot(vnorm(path.points.at(-1)),path.direction))<1e-8);
 }
 assert.ok(uphill&&downhill);
});
test('authoritative surface shot hits a real creature both higher and lower on a deterministic slope',()=>{
 for(const heading of [[1,0,0],[-1,0,0]]){
  const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');stepMatch(m);assert.ok(startVolumeRaid(m,true));
  const e=[...m.volumeCombat.enemies.values()].find(e=>e.raid),w=m.volumeWorld,ground=surfaceRoundGround(w,vnorm([.5,.4,1]));
  const start=vadd(ground,vscale(vnorm(ground),14)),path=surfaceRoundPath(w,start,heading,120),end=path.points.at(-1),targetGround=surfaceRoundGround(w,end);
  p.volumeActor=createVolumePlayer(w,{position:vadd(ground,vscale(vnorm(ground),1.5))});p.health=100;
  e.actor=createVolumePlayer(w,{position:vadd(targetGround,vscale(vnorm(targetGround),1.5))});e.home=e.actor.position;e.phase='recover';e.attackAt=1e9;
  for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
  assert.ok(Math.abs(vlength(targetGround)-vlength(ground))>5);
  const a=vadd(p.volumeActor.position,vscale(vnorm(p.volumeActor.position),14)),b=vadd(e.actor.position,vscale(vnorm(e.actor.position),9)),before=e.health;
  assert.equal(fireVolumePlayer(m,p,vnorm(vsub(b,a))).error,null);
  for(let i=0;i<8;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});}
  assert.ok(e.health<before||!m.volumeCombat.enemies.has(e.id),'target hit at actual elevation');
 }
});
test('native grazer flees nearby player and is not targeted by powered defenses',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');stepMatch(m);const e=[...m.volumeCombat.enemies.values()].find(e=>!e.cave);assert.ok(e);
 for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
 e.kind='grazer';e.phase='idle';e.health=2;e.maxHp=2;
 const ground=surfaceRoundGround(m.volumeWorld,e.actor.position),side=surfaceRoundPath(m.volumeWorld,ground,e.actor.frame.forward,45).points.at(-1),start=surfaceRoundGround(m.volumeWorld,side);
 p.volumeActor=createVolumePlayer(m.volumeWorld,{position:vadd(start,vscale(vnorm(start),1.5))});p.health=100;e.home=[...e.actor.position];
 const d0=vlength(vsub(e.actor.position,p.volumeActor.position));
 // Test the actual shot selector with a turret guaranteed in clear range.
 for(let i=0;i<20;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);}
 assert.ok(vlength(vsub(e.actor.position,p.volumeActor.position))>d0);assert.ok(['idle','forage'].includes(e.phase),'after fleeing it can safely browse, but never attack');assert.equal(p.volumeActor.health,100);assert.equal(e.health,2);
 const cell=canonicalVolumeCell(e.actor.position),turret=Object.assign(unit('turret',cell.x,cell.y),{volumeGrid:true,powered:true});m.units.push(turret);m.unitsById.set('turret-test',turret);
 const origin=vadd(volumeUnitCenter(m.volumeWorld,turret),vscale(vnorm(volumeUnitCenter(m.volumeWorld,turret)),22)),enemyPoint=vadd(e.actor.position,vscale(vnorm(e.actor.position),9));
 assert.ok(vlength(vsub(enemyPoint,origin))<300&&lineClearVolume(m.volumeWorld,origin,enemyPoint),'turret has real line of sight');
 m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(turret.volumeShotAt,undefined,'passive native ignored');
 e.kind='skitter';e.phase='recover';e.attackAt=1e9;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(turret.volumeShotAt>m.time,'same reachable hostile selected');
});

const setSurfaceActor=(m,p,radial)=>{const ground=surfaceRoundGround(m.volumeWorld,radial);p.volumeActor=createVolumePlayer(m.volumeWorld,{position:vadd(ground,vscale(vnorm(ground),1.5))});p.health=100;return p.volumeActor.position;};
test('dormant native never wakes on top of a moving explorer, preserves exact HP once safe, and does not resurrect a killed identity',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');stepMatch(m);const c=m.volumeCombat;assert.equal(c.restorePending,false);c.enemies.clear();c.sleeping.clear();
 const near=setSurfaceActor(m,p,[.4,.2,1]),id='native-sleep-test',saved={id,kind:'shellback',cave:false,raid:false,position:[...near],home:[...near],health:2,maxHp:5,awake:false,walkPhase:9.75,direction:[0,1,0]};c.sleeping.set(id,saved);c.regions='';m.time+=1500;reconcileVolumeFauna(m);assert.ok(c.sleeping.has(id));assert.ok(!c.enemies.has(id));
 c.enemies.clear();const distant=surfaceRoundPath(m.volumeWorld,near,p.volumeActor.frame.forward,420).points.at(-1);setSurfaceActor(m,p,distant);assert.ok(vlength(vsub(near,p.volumeActor.position))>VOLUME_FAUNA_RANGES.surface.minimum);m.time+=1500;c.regions='';reconcileVolumeFauna(m);const e=c.enemies.get(id);assert.ok(e);assert.equal(e.health,2);assert.equal(e.walkPhase,9.75);assert.deepEqual(e.direction,[0,1,0]);assert.deepEqual(e.actor.position,saved.position);assert.ok(!c.sleeping.has(id));
 c.enemies.delete(id);c.killed.add(id);c.sleeping.set(id,saved);m.time+=1500;c.regions='';reconcileVolumeFauna(m);assert.ok(!c.enemies.has(id));
});
test('two separated explorers get canonical native habitats on both sides within the bounded budget',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),b=addPlayer(m,'b');const A=setSurfaceActor(m,a,[1,.15,.1]),B=setSurfaceActor(m,b,[-1,.1,.15]);reconcileVolumeFauna(m);
 const natives=[...m.volumeCombat.enemies.values()].filter(e=>!e.raid&&!e.cave);assert.ok(natives.length<=20);assert.ok(natives.some(e=>vlength(vsub(e.actor.position,A))<VOLUME_FAUNA_RANGES.surface.wake));assert.ok(natives.some(e=>vlength(vsub(e.actor.position,B))<VOLUME_FAUNA_RANGES.surface.wake));
 assert.ok(natives.every(e=>Math.min(vlength(vsub(e.actor.position,A)),vlength(vsub(e.actor.position,B)))>=VOLUME_FAUNA_RANGES.surface.minimum));
});
test('physical drill process increases threat only while operating with an empty buffer',()=>{
 const p=unit('drill',0,0);p.powered=true;const idle=baseThreat([p],0,{volume:true}).pressure;assert.equal(volumeIndustrialActivity(p),false);
 p.process='ore';p.elapsed=100;assert.equal(volumeIndustrialActivity(p),true);assert.ok(baseThreat([p],0,{volume:true}).pressure>idle+.5);
 p.ore=1;assert.equal(volumeIndustrialActivity(p),false);assert.equal(baseThreat([p],0,{volume:true}).pressure,idle);p.ore=0;p.powered=false;assert.equal(volumeIndustrialActivity(p),false);
});
test('burrower charge causes no phantom damage and announces its real pulse before damage',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');p.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber});p.health=100;
 for(let i=0;i<5;i++)stepMatch(m);const e=[...m.volumeCombat.enemies.values()].find(e=>e.cave);assert.ok(e);
 for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
 e.kind='burrower';e.phase='charge';e.chargeUntil=m.time;e.aim=e.actor.frame.forward;e.chargeHits=new Set();p.volumeActor=createVolumePlayer(m.volumeWorld,{position:e.actor.position});p.health=100;
 const before=p.volumeActor.health;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(p.volumeActor.health,before);assert.equal(e.phase,'windup');assert.equal(e.attackType,'pulse');assert.ok(e.windupUntil-m.time>=600);
 p.volumeActor=createVolumePlayer(m.volumeWorld,{position:e.actor.position});p.health=100;m.time=e.windupUntil-10;stepVolumeCombat(m,50,()=>{});assert.equal(p.volumeActor.health,before);
 m.time=e.windupUntil+1;stepVolumeCombat(m,50,()=>{});assert.ok(p.volumeActor.health<before);assert.equal(e.phase,'recover');
});

test('territorial shellback reacts to working industry but not an idle drill when explorer is far away',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');stepMatch(m);const e=[...m.volumeCombat.enemies.values()].find(e=>!e.cave);assert.ok(e);
 for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
 e.kind='shellback';e.health=5;e.maxHp=5;e.home=[...e.actor.position];e.phase='idle';e.attackAt=0;
 const target=surfaceRoundGround(m.volumeWorld,surfaceRoundPath(m.volumeWorld,e.actor.position,e.actor.frame.forward,34).points.at(-1)),cell=canonicalVolumeCell(target),drill=Object.assign(unit('drill',cell.x,cell.y),{volumeGrid:true,powered:true});m.units.push(drill);m.unitsById.set('active-fixture',drill);
 const away=surfaceRoundPath(m.volumeWorld,e.actor.position,e.actor.frame.right,700).points.at(-1);setSurfaceActor(m,p,away);
 const d0=vlength(vsub(e.home,volumeUnitCenter(m.volumeWorld,drill)));assert.ok(d0<100);
 m.time+=50;stepVolumeCombat(m,50,()=>{});assert.notEqual(e.targetUnit,'active-fixture');
 drill.process='ore';drill.elapsed=100;
 for(let i=0;i<30&&e.targetUnit!=='active-fixture';i++){m.time+=50;stepVolumeCombat(m,50,()=>{});}
 assert.equal(e.targetUnit,'active-fixture');assert.equal(e.phase,'windup');
});

test('visual replication uses bounded sub-pixel values without changing authoritative enemy coordinates',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');stepMatch(m);const e=[...m.volumeCombat.enemies.values()][0],old=[...e.actor.position];e.walkPhase=1.234567;const view=projectVolumeEnemy(e);assert.ok(vlength(vsub(view.position,old))<.09);assert.deepEqual(e.actor.position,old);assert.equal(view.walkPhase,1.23);assert.equal(e.walkPhase,1.234567);
});

test('one underground explorer does not attract the entire global native cap; existing visible animals survive quota changes',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,c=m.volumeCombat;
 a.volumeActor=createVolumePlayer(w,{position:w.mouth.chamber});
 for(let i=0;i<15;i++){m.time+=1500;reconcileVolumeFauna(m);}
 const cave=()=>[...c.enemies.values()].filter(e=>!e.raid&&e.cave);
 assert.ok(cave().length>=2&&cave().length<=8);
 const b=addPlayer(m,'b');b.volumeActor=createVolumePlayer(w,{position:w.mouth.chamber});
 for(let i=0;i<15;i++){m.time+=1500;reconcileVolumeFauna(m);}
 const ids=cave().map(e=>e.id);assert.ok(ids.length>=8&&ids.length<=16);
 b.connected=false;m.time+=1500;reconcileVolumeFauna(m);
 assert.ok(ids.every(id=>c.enemies.has(id)),'visible natives are not culled on peer disconnect');
});

test('starter survey gallery stays quiet; side and deep habitats stage threats by actual depth',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,c=m.volumeCombat;
 const loop=w.mouth.branches.find(b=>b.id==='loop'),deep=w.mouth.branches.find(b=>b.id==='deep');
 a.volumeActor=createVolumePlayer(w,{position:loop.path[1]});
 for(let i=0;i<15;i++){m.time+=1500;reconcileVolumeFauna(m);}
 const all=()=>[...c.enemies.values(),...c.sleeping.values()];
 assert.ok(all().every(e=>(!e.id.includes('branch:loop:')||e.kind==='lamellid')&&!e.id.includes('branch:deep:')),'no early branch defender swarm');
 a.volumeActor=createVolumePlayer(w,{position:deep.path.at(-1)});
 for(let i=0;i<15;i++){m.time+=1500;reconcileVolumeFauna(m);}
 assert.ok([...c.enemies.values()].some(e=>e.cave),'deeper exploration still has actual hostile fauna');
 assert.ok(all().every(e=>!e.id.includes('branch:loop:')||e.kind==='lamellid'));
 assert.ok(all().some(e=>e.id.includes('branch:loop:')&&e.kind==='lamellid'),'living survey gallery without hostile creatures');
});

test('quiet infrastructure cools instead of summoning raids; working industry still starts a real attack',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,c=m.volumeCombat;
 a.volumeActor=createVolumePlayer(w,{position:w.mouth.branches.find(b=>b.id==='deep').path.at(-1)});
 c.raidClock=185000;m.time=185000;stepVolumeCombat(m,50,()=>{});
 assert.equal(m.wave,0);assert.ok(c.raidClock<185000);assert.ok(m.nextWaveAt>m.time+180000);
 const generator={...unit('machine',VOLUME_GRID_SPAWN.x+128,VOLUME_GRID_SPAWN.y),volumeGrid:true,powered:true};
 m.units.push(generator);m.unitsById.set('active-exploration-base',generator);
 const quiet=baseThreat(m.units,0,{volume:true});assert.equal(quiet.activity,0);
 const idleDefenses=Array.from({length:16},(_,i)=>({...unit('turret',VOLUME_GRID_SPAWN.x+i*32,VOLUME_GRID_SPAWN.y+128),volumeGrid:true,powered:true}));
 assert.equal(baseThreat([...m.units,...idleDefenses],0,{volume:true}).pressure,quiet.pressure,'defenses do not amplify aggression by their count');
 const before=c.raidClock;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(c.raidClock<before);assert.equal(m.wave,0);
 const drill={...unit('drill',VOLUME_GRID_SPAWN.x+192,VOLUME_GRID_SPAWN.y),volumeGrid:true,powered:true,process:'hematite',elapsed:100};m.units.push(drill);m.unitsById.set('working-drill',drill);
 c.raidClock=0;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(c.raidClock>0,'actual cutting accumulates disturbance');
 c.raidClock=baseThreat(m.units,0,{volume:true}).interval-1;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(m.wave>=1&&m.phase==='wave');
 drill.powered=false;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(m.phase,'wave','arrived animals are not erased when the source stops');
});


test('native gallery lamellid feeds on actual floor, retreats, does not attack and persists',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p'),w=m.volumeWorld,c=m.volumeCombat,loop=w.mouth.branches.find(b=>b.id==='loop');
 p.volumeActor=createVolumePlayer(w,{position:loop.path[1]});
 for(let i=0;i<15;i++){m.time+=1500;reconcileVolumeFauna(m);}
 const e=[...c.enemies.values()].find(e=>e.id.includes('branch:loop:'));assert.equal(e?.kind,'lamellid');
 const tick=()=>{for(const o of c.enemies.values())if(o!==e){c.killed.add(o.id);c.enemies.delete(o.id);}m.time+=50;stepVolumeCombat(m,50,()=>{});};
 let fed=false;for(let i=0;i<300;i++){tick();assert.ok(['idle','forage'].includes(e.phase));assert.ok(volumeCanOccupy(w,e.actor.position));assert.ok(vlength(vsub(e.home,e.actor.position))<=95);if(e.phase==='forage'){fed=true;break;}}
 assert.ok(fed);assert.ok(sampleVolumeDensity(w,vsub(e.actor.position,vscale(vnorm(e.actor.position),6)))>0,'animal feeds on physical rock floor');
 let near=null;for(const sign of [-1,1]){const q=vadd(e.actor.position,vscale(e.actor.frame.forward,32*sign)),up=vnorm(q),hit=raycastVolume(w,vadd(q,vscale(up,20)),vscale(up,-1),80);if(hit){const pt=vadd(hit.point,vscale(up,1.5));if(volumeCanOccupy(w,pt)&&lineClearVolume(w,vadd(pt,vscale(up,12)),vadd(e.actor.position,vscale(vnorm(e.actor.position),9)))){near=pt;break;}}}
 assert.ok(near);p.volumeActor=createVolumePlayer(w,{position:near});const hp=p.volumeActor.health,d0=vlength(vsub(e.actor.position,near));
 for(let i=0;i<30;i++)tick();assert.ok(vlength(vsub(e.actor.position,near))>d0+5);assert.equal(p.volumeActor.health,hp);assert.equal(e.phase,'idle');assert.equal(e.health,2);assert.equal(c.shots.size,0);
 const id=e.id;e.health=1;p.volumeActor=createVolumePlayer(w,{position:[0,0,w.radius]});c.regions='';m.time+=1500;reconcileVolumeFauna(m);assert.ok(c.sleeping.has(id));assert.equal(c.sleeping.get(id).health,1);
 p.volumeActor=createVolumePlayer(w,{position:loop.path[1]});c.regions='';m.time+=1500;reconcileVolumeFauna(m);assert.equal(c.enemies.get(id)?.kind,'lamellid');assert.equal(c.enemies.get(id)?.health,1);
});

test('deep cutting noise is local to the actual powered head and territorial cave fauna',async()=>{
 const {volumeHeadNoise,volumeHeadInvestigationTarget}=await import('./volume-combat.js');const {createMatch}=await import('./match.js');const {createPlanetVolume,starterGeologyBodies,vadd,vscale,vnorm}=await import('./planet-volume.js');
 const match=createMatch(0,7,{volume:true}),base=starterGeologyBodies(match.volumeWorld)[0].air,station={powered:true};match.unitsById.set('noise-head-station',station);match.volumeHaul={stationId:'noise-head-station',head:{enabled:true,base,process:'hematite',reason:null,impact:{at:match.time}},capsule:{blocked:false}};
 const n=vnorm(base),near=vadd(base,vscale(n,50)),e={cave:true,kind:'runner',home:near,actor:{position:near}};assert.ok(volumeHeadNoise(match));assert.deepEqual(volumeHeadInvestigationTarget(match,e,220),{investigate:true,position:base});assert.equal(volumeHeadInvestigationTarget(match,{...e,cave:false}),null);assert.equal(volumeHeadInvestigationTarget(match,{...e,home:vadd(base,vscale(n,400))}),null);
 match.volumeHaul.head.reason='buffer-full';match.time+=9000;assert.equal(volumeHeadNoise(match),null);assert.equal(volumeHeadInvestigationTarget(match,e),null);match.volumeHaul.head.reason=null;match.unitsById.get('noise-head-station').powered=false;assert.equal(volumeHeadNoise(match),null);
});

test('a real cave native walks toward local cutter noise without a nearby explorer or a terrain teleport',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p'),w=m.volumeWorld;p.volumeActor=createVolumePlayer(w,{position:w.mouth.chamber});p.health=100;for(let i=0;i<8;i++)stepMatch(m);
 const enemies=[...m.volumeCombat.enemies.values()].filter(e=>e.cave&&e.kind!=='lamellid');let selected=null,goal=null;
 for(const e of enemies){const f=e.actor.frame;for(let i=0;i<8;i++){const a=i*Math.PI/4,d=vadd(vscale(f.forward,Math.cos(a)),vscale(f.right,Math.sin(a))),at=vadd(e.actor.position,vscale(d,76));const ground=createVolumePlayer(w,{position:at});if(vlength(vsub(ground.position,at))<30&&vlength(vsub(ground.position,e.home))<140&&volumeDepth(w,ground.position)>70&&lineClearVolume(w,vadd(e.actor.position,vscale(f.up,11)),vadd(ground.position,vscale(vnorm(ground.position),11)))){selected=e;goal=ground.position;break;}}if(selected)break;}
 assert.ok(selected&&goal,'native has an actual reachable nearby cave point');p.volumeActor=createVolumePlayer(w);p.health=100;selected.phase='idle';selected.attackAt=0;const start=vlength(vsub(selected.actor.position,goal));m.unitsById.set('cave-noise-station',{powered:true});m.volumeHaul={stationId:'cave-noise-station',head:{enabled:true,base:goal,process:'hematite',reason:null,impact:{at:m.time}},capsule:{blocked:false}};
 for(let i=0;i<20;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(volumeCanOccupy(w,selected.actor.position));}assert.equal(selected.phase,'investigate');assert.ok(vlength(vsub(selected.actor.position,goal))<start-5);
});

test('only an inactive raid can disengage; real integrity or movement progress restarts its clock, living animals remain',async()=>{
 const {updateVolumeRaidStall,VOLUME_RAID_STALL_MS,VOLUME_RAID_RETREAT_MS}=await import('./volume-combat.js');
 const {serializeVolumeMatch}=await import('./volume-match.js');
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');assert.ok(startVolumeRaid(m,true));
 const raiders=[...m.volumeCombat.enemies.values()].filter(e=>e.raid);assert.ok(raiders.length);
 const original=JSON.stringify(a.bag);assert.equal(updateVolumeRaidStall(m,1000),false);
 for(let i=0;i<30;i++)assert.equal(updateVolumeRaidStall(m,1000),false);
 m.coreHealth-=1;assert.equal(updateVolumeRaidStall(m,1000),false);assert.equal(m.volumeCombat.raidStallMs,0);
 for(let i=0;i<30;i++)assert.equal(updateVolumeRaidStall(m,1000),false);
 raiders[0].actor.position=vadd(raiders[0].actor.position,vscale(raiders[0].actor.frame.right,30));
 assert.equal(updateVolumeRaidStall(m,1000),false);assert.equal(m.volumeCombat.raidStallMs,0);
 for(let i=0;i<40;i++)assert.equal(updateVolumeRaidStall(m,1000),false);
 const save=serializeVolumeMatch(m),copy=createMatch(0,7,{volume:true,raw:save});assert.equal(copy.volumeCombat.raidStallMs,40000);
 // Continue the same isolated stationary encounter, not a live playthrough.
 for(let i=0;i<4;i++)assert.equal(updateVolumeRaidStall(m,1000),false);
 assert.equal(updateVolumeRaidStall(m,1000),true);
 assert.equal(m.volumeCombat.raidStallMs,0);assert.equal(JSON.stringify(a.bag),original);
 for(const e of raiders){assert.ok(m.volumeCombat.enemies.has(e.id));assert.equal(e.raid,false);assert.equal(e.retreatMs,VOLUME_RAID_RETREAT_MS);assert.equal(e.phase,'retreat');assert.ok(e.health>0);}
 const retreated=serializeVolumeMatch(m);assert.ok(retreated.combat.enemies.filter(e=>e.formerRaid).every(e=>e.retreatMs===VOLUME_RAID_RETREAT_MS&&!e.raid));
});

test('actual surface native investigates local vibration without phantom damage, grazers retreat from the same event',async()=>{
 const {recordVolumeDisturbance}=await import('./volume-disturbance.js');
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p'),w=m.volumeWorld,c=m.volumeCombat;stepMatch(m);
 const e=[...c.enemies.values()].find(e=>!e.cave);assert.ok(e);
 for(const other of [...c.enemies.values()])if(other!==e){c.killed.add(other.id);c.enemies.delete(other.id);}
 e.kind='shellback';e.home=[...e.actor.position];e.phase='idle';e.attackAt=0;
 const start=[...e.actor.position],goal=surfaceRoundGround(w,surfaceRoundPath(w,start,e.actor.frame.forward,70).points.at(-1)),far=surfaceRoundPath(w,start,e.actor.frame.right,700).points.at(-1);setSurfaceActor(m,p,far);
 recordVolumeDisturbance(m,goal,1.3);const d0=vlength(vsub(e.actor.position,goal)),hp=p.volumeActor.health;
 for(let i=0;i<20;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(volumeCanOccupy(w,e.actor.position));}
 assert.equal(e.phase,'investigate');assert.ok(vlength(vsub(e.actor.position,goal))<d0-5);assert.equal(p.volumeActor.health,hp);
 e.kind='grazer';e.phase='idle';e.home=[...e.actor.position];c.disturbances=[];
 const alarm=surfaceRoundGround(w,surfaceRoundPath(w,e.actor.position,e.actor.frame.forward,25).points.at(-1));recordVolumeDisturbance(m,alarm,1.3);const before=vlength(vsub(e.actor.position,alarm));
 for(let i=0;i<20;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(volumeCanOccupy(w,e.actor.position));}
 assert.ok(vlength(vsub(e.actor.position,alarm))>before+5);
});

test('a cleared real habitat gets a new identity only when an actual nearby living source is available',async()=>{
 const {scheduleHabitatRecovery,habitatGenerationId}=await import('./volume-habitat-recovery.js');const {serializeVolumeMatch}=await import('./volume-match.js');const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p'),w=m.volumeWorld,c=m.volumeCombat;stepMatch(m);
 const natives=[...c.enemies.values()].filter(e=>!e.cave&&!e.raid);let victim=null,parent=null;
 for(const e of natives){const neighbour=natives.find(o=>o!==e&&o.kind===e.kind&&vlength(vsub(e.home,o.home))<650&&lineClearVolume(w,vadd(e.home,vscale(vnorm(e.home),12)),vadd(o.home,vscale(vnorm(o.home),12))));if(neighbour){victim=e;parent=neighbour;break;}}
 assert.ok(victim&&parent,'two actual compatible residents in local habitat');c.enemies.delete(victim.id);c.killed.add(victim.id);assert.ok(scheduleHabitatRecovery(c.recovery,victim));c.recovery.get(victim.id).remaining=1000;
 const remote=surfaceRoundPath(w,victim.home,victim.actor.frame.right,850).points.at(-1);setSurfaceActor(m,p,remote);
 for(let i=0;i<20;i++){m.time+=50;stepVolumeCombat(m,50,()=>{});}
 assert.equal(c.habitatGenerations.get(victim.id),1);assert.ok(c.killed.has(victim.id));assert.equal(c.recovery.has(victim.id),false);
 const next=habitatGenerationId(victim.id,1);assert.notEqual(next,victim.id);const save=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:save});assert.equal(restored.volumeCombat.habitatGenerations.get(victim.id),1);assert.ok(restored.volumeCombat.killed.has(victim.id));
});
