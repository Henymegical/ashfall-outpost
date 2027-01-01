import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch} from './match.js';
import {recordVolumeDisturbance,nearbyVolumeDisturbance,expireVolumeDisturbances,VOLUME_DISTURBANCE_LIFETIME,MAX_VOLUME_DISTURBANCES} from './volume-disturbance.js';
import {vadd,vscale,vnorm} from './planet-volume.js';
test('excavation vibration only reaches nearby compatible territorial fauna and expires',()=>{
 const m=createMatch(0,7,{volume:true}),w=m.volumeWorld,at=w.mouth.chamber,e={cave:true,home:at,actor:{position:at}};
 recordVolumeDisturbance(m,at,1);assert.ok(nearbyVolumeDisturbance(m,e,130,200));assert.equal(nearbyVolumeDisturbance(m,{...e,cave:false},130,200),null);assert.equal(nearbyVolumeDisturbance(m,{...e,home:vadd(at,[500,0,0])},130,200),null);
 m.time=VOLUME_DISTURBANCE_LIFETIME;expireVolumeDisturbances(m);assert.equal(m.volumeCombat.disturbances.length,0);
 for(let i=0;i<40;i++)recordVolumeDisturbance(m,vadd(at,[i*60,0,0]),1);assert.equal(m.volumeCombat.disturbances.length,MAX_VOLUME_DISTURBANCES);
});
test('surface disturbance in wilderness is not a global base-raid signal',async()=>{
 const {addPlayer}=await import('./match.js');const {createVolumePlayer}=await import('./planet-volume-player.js');const {fireVolumePlayer,surfaceRoundGround}=await import('./volume-combat.js');
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'local'),w=m.volumeWorld;
 p.volumeActor=createVolumePlayer(w,{position:surfaceRoundGround(w,[.65,.3,1])});p.volumeFireAt=0;
 fireVolumePlayer(m,p,p.volumeActor.frame.forward);assert.equal(m.volumeCombat.noise,0);assert.ok(m.volumeCombat.disturbances.length>0);
});
