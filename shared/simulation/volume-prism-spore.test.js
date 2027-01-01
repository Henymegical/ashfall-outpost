import test from 'node:test';import assert from 'node:assert/strict';import {prismSporeLobes,prismSporeTell} from './volume-prism-spore.js';import {createPlanetVolume,vlength,vdot,vnorm,vsub} from './planet-volume.js';
test('the three-lobed fictional spore tell follows the locked orientation at any planetary latitude',()=>{
 for(const position of [[0,0,2900],[2900,0,0],[0,-2900,0]]){
  const aim=vnorm([.3,.6,.4]),lobes=prismSporeLobes(position,aim);
  assert.equal(lobes.length,3);assert.ok(lobes.every(d=>Math.abs(vlength(d)-1)<1e-8));assert.ok(vdot(lobes[1],aim)>.999);assert.ok(vdot(lobes[0],lobes[2])<.98);
 }
});
test('spore forecast ends at real visible rock and never predicts a line beyond the chosen preview range',()=>{
 const world=createPlanetVolume(7),position=world.mouth.chamber;
 const aim=vnorm(vsub(world.mouth.tunnel.at(-2),position)),lobes=prismSporeLobes(position,aim),tell=prismSporeTell(world,position,aim,160);
 assert.equal(tell.length,3);for(let i=0;i<3;i++){assert.deepEqual(tell[i].direction,lobes[i]);assert.ok(tell[i].distance>=0&&tell[i].distance<=160);assert.ok(Math.abs(vlength(vsub(tell[i].end,tell[i].origin))-tell[i].distance)<1e-6);}
});
test('the authoritative prism windup launches only the committed three lobes, not a homing burst, and exposes the organism briefly',async()=>{
 const {createMatch,addPlayer,stepMatch}=await import('./match.js'),{createVolumePlayer}=await import('./planet-volume-player.js'),{stepVolumeCombat}=await import('./volume-combat.js'),{CAVE_CREATURES,caveCreatureShotDamage}=await import('./cave-creatures.js');
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'local');p.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber});for(let i=0;i<5;i++)stepMatch(m);
 const enemy=[...m.volumeCombat.enemies.values()].find(e=>e.cave);assert.ok(enemy);for(const q of [...m.volumeCombat.enemies.values()])if(q!==enemy)m.volumeCombat.enemies.delete(q.id);
 const origin=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber}),profile=CAVE_CREATURES.prism;enemy.actor=origin;enemy.kind='prism';enemy.health=profile.hp;enemy.maxHp=profile.hp;enemy.home=[...origin.position];enemy.aim=[...origin.frame.forward];enemy.direction=enemy.aim;enemy.phase='windup';enemy.attackType='spore';enemy.windupStart=m.time;enemy.windupUntil=m.time+100;enemy.targetId=null;enemy.targetUnit=null;enemy.moving=false;
 const directions=prismSporeLobes(origin.position,enemy.aim);p.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.approach});
 m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(enemy.phase,'windup');assert.equal(m.volumeCombat.shots.size,0);
 m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(enemy.phase,'recover');const spores=[...m.volumeCombat.shots.values()].filter(s=>s.kind==='prism-spore');assert.equal(spores.length,3);for(let i=0;i<3;i++)assert.ok(vdot(spores[i].direction,directions[i])>.9999);assert.equal(caveCreatureShotDamage({species:'prism',exposedUntil:enemy.exposedUntil},m.time),2);assert.equal(caveCreatureShotDamage({species:'prism',exposedUntil:enemy.exposedUntil},m.time+1500),1);
});
