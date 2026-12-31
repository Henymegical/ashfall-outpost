import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {lineClearVolume,fireVolumePlayer,startVolumeRaid,stepVolumeCombat,surfaceRoundPath,surfaceRoundGround} from './volume-combat.js';
import {volumeUnitCenter,VOLUME_GRID_SPAWN,canonicalVolumeCell} from './volume-grid.js';
import {vlength,vsub,vadd,vscale,vnorm,volumeDepth,createPlanetVolume,vdot} from './planet-volume.js';
import {unit,supply} from './factory.js';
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
 assert.ok(vlength(vsub(e.actor.position,p.volumeActor.position))>d0);assert.equal(e.phase,'idle');assert.equal(p.volumeActor.health,100);assert.equal(e.health,2);
 const cell=canonicalVolumeCell(e.actor.position),turret=Object.assign(unit('turret',cell.x,cell.y),{volumeGrid:true,powered:true});m.units.push(turret);m.unitsById.set('turret-test',turret);
 const origin=vadd(volumeUnitCenter(m.volumeWorld,turret),vscale(vnorm(volumeUnitCenter(m.volumeWorld,turret)),22)),enemyPoint=vadd(e.actor.position,vscale(vnorm(e.actor.position),9));
 assert.ok(vlength(vsub(enemyPoint,origin))<300&&lineClearVolume(m.volumeWorld,origin,enemyPoint),'turret has real line of sight');
 m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(turret.volumeShotAt,undefined,'passive native ignored');
 e.kind='skitter';e.phase='recover';e.attackAt=1e9;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.ok(turret.volumeShotAt>m.time,'same reachable hostile selected');
});
