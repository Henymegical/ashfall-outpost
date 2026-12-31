import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {lineClearVolume,fireVolumePlayer,startVolumeRaid,stepVolumeCombat} from './volume-combat.js';
import {volumeUnitCenter,VOLUME_GRID_SPAWN} from './volume-grid.js';
import {vlength,vsub,vadd,vscale,vnorm,volumeDepth} from './planet-volume.js';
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
