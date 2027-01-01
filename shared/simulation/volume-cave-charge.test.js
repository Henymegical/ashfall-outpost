import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,naturalMouth,vadd,vscale,vsub,vlength,vnorm,vdot} from './planet-volume.js';
import {createVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {caveLockedChargeStep,previewCaveLockedCharge,caveLockedChargeTravel,caveLockedChargeRadius,caveLockedChargeRecovery} from './volume-cave-charge.js';
import {CAVE_CREATURES,caveCreatureShotDamage} from './cave-creatures.js';
import {createMatch,addPlayer,stepMatch} from './match.js';
import {stepVolumeCombat,lineClearVolume} from './volume-combat.js';
const profile=CAVE_CREATURES.crusher,angle=(actor,i)=>vadd(vscale(actor.frame.forward,Math.cos(i*Math.PI/8)),vscale(actor.frame.right,Math.sin(i*Math.PI/8)));

test('locked cave charge preview uses the same real body path, stops at rock, and predicts the full short final tick',()=>{
 const world=createPlanetVolume(7),origin=createVolumePlayer(world,{position:naturalMouth(world).chamber}),before=[...origin.position],count=world.edits.size;assert.equal(caveLockedChargeTravel(profile),189.8);assert.equal(caveLockedChargeRadius(profile),32);
 for(const i of [0,8]){const aim=angle(origin,i),preview=previewCaveLockedCharge(world,origin.position,aim,profile),actor=createVolumePlayer(world,{position:origin.position,forward:aim});assert.ok(preview);assert.equal(preview.wall,i===0);let time=profile.chargeTime,points=[[...actor.position]],travel=0,wall=false;
  while(time>0){const dt=Math.min(50,time),s=caveLockedChargeStep(world,actor,aim,dt,profile);time-=dt;points.push(s.point);travel+=s.travel;if(s.blocked){wall=true;break;}}
  assert.deepEqual(points,preview.points);assert.equal(wall,preview.wall);assert.ok(Math.abs(travel-preview.travel)<1e-8);assert.ok(points.every(p=>volumeCanOccupy(world,p)));if(i===0)assert.ok(travel<160);else{assert.equal(time,0);assert.ok(travel>175&&travel<205);}
 }
 assert.deepEqual(origin.position,before);assert.equal(world.edits.size,count);assert.equal(previewCaveLockedCharge(world,[NaN,0,1],[1,0,0],profile),null);
});
function fixture(i){
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'p');p.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber});p.health=100;for(let j=0;j<5;j++)stepMatch(m);const e=[...m.volumeCombat.enemies.values()].find(e=>e.cave);assert.ok(e);const origin=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber}),aim=angle(origin,i);
 for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
 e.kind='crusher';e.actor=createVolumePlayer(m.volumeWorld,{position:origin.position,forward:aim});e.home=[...e.actor.position];e.health=profile.hp;e.maxHp=profile.hp;e.aim=aim;e.direction=aim;e.moving=false;e.phase='windup';e.attackType='charge';e.windupStart=m.time;e.windupUntil=m.time+300;e.targetId=null;e.targetUnit=null;e.attackAt=0;
 const side=angle(origin,(i+4)%16),dodge=createVolumePlayer(m.volumeWorld,{position:vadd(origin.position,vscale(side,66))});assert.ok(vlength(vsub(dodge.position,origin.position))>50&&vlength(vsub(dodge.position,origin.position))<85);p.volumeActor=dodge;p.health=100;
 const tick=()=>{m.time+=50;stepVolumeCombat(m,50,()=>{});for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);};return {m,p,e,aim,tick};
}

test('crusher winds up without moving, then matches its locked warning and has distinct rock-impact exposure',()=>{
 for(const i of [0,8]){const {m,p,e,aim,tick}=fixture(i),start=[...e.actor.position],preview=previewCaveLockedCharge(m.volumeWorld,start,aim,profile);assert.ok(preview);const health=p.volumeActor.health;
  for(let n=0;n<5;n++){tick();assert.equal(e.phase,'windup');assert.deepEqual(e.actor.position,start);assert.equal(p.volumeActor.health,health);}
  tick();assert.equal(e.phase,'charge');assert.deepEqual(e.aim,aim);assert.deepEqual(e.actor.position,start);let ticks=0;while(e.phase==='charge'&&ticks++<20)tick();assert.equal(e.phase,'recover');assert.ok(vlength(vsub(e.actor.position,preview.points.at(-1)))<.02,'authority follows the actually previewed path');assert.equal(p.volumeActor.health,health,'side dodge exits the locked lane');
  const recovery=caveLockedChargeRecovery(profile,preview.wall);assert.equal(e.attackAt-m.time,recovery.recovery);assert.equal(e.exposedUntil-m.time,recovery.exposure);assert.equal(caveCreatureShotDamage({species:e.kind,exposedUntil:e.exposedUntil},m.time),2);assert.equal(caveCreatureShotDamage({species:e.kind,exposedUntil:e.exposedUntil},e.exposedUntil),1);
 }
});

test('close explorer gets the separate readable pulse warning rather than a surprise rush',()=>{
 const {m,p,e,tick}=fixture(8);const point=vadd(e.actor.position,vscale(e.actor.frame.right,54));p.volumeActor=createVolumePlayer(m.volumeWorld,{position:point});p.health=100;e.phase='idle';e.attackAt=0;e.home=[...e.actor.position];
 const lift=q=>vadd(q,vscale(vnorm(q),12));assert.ok(lineClearVolume(m.volumeWorld,lift(e.actor.position),lift(p.volumeActor.position)));assert.ok(vlength(vsub(p.volumeActor.position,e.actor.position))<profile.pulseRadius);tick();assert.equal(e.phase,'windup');assert.equal(e.attackType,'pulse');assert.equal(e.windupUntil-m.time,profile.pulseWindup);assert.equal(p.volumeActor.health,100);
});
