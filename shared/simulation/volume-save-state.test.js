import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {serializeVolumeMatch} from './volume-match.js';
import {startVolumeRaid,reconcileVolumeFauna} from './volume-combat.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {physicalVolumeGridGround,volumeUnitCenter} from './volume-grid.js';
import {planetTangentBasis} from './planet-camera.js';
import {vadd,vnorm,vscale,vsub,vlength,planetSurfaceRadius} from './planet-volume.js';

test('existing build IDs and next sequence survive local save/reload; subsequent building cannot replace earlier unit',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,at=physicalVolumeGridGround(w,3152,3104,{accurate:true});
 a.volumeActor=createVolumePlayer(w,{position:vadd(at,vscale(vnorm(at),3))});a.zone='surface';
 const build=(m,a,x,y)=>applyCommand(m,a,{type:'build',kind:'belt',x,y,dir:0,portLane:0});
 assert.equal(build(m,a,3072,2976).error,null);const ids=[...m.unitsById.keys()],saved=serializeVolumeMatch(m),copy=createMatch(0,7,{volume:true,raw:saved}),b=addPlayer(copy,'local');
 assert.equal(build(copy,b,3168,2976).error,null);assert.equal(copy.unitsById.size,ids.length+1);assert.ok(ids.every(id=>copy.unitsById.has(id)));assert.equal(copy.units.length,copy.unitsById.size);
 const legacy={...saved};delete legacy.nextId;const migrated=createMatch(0,7,{volume:true,raw:legacy}),c=addPlayer(migrated,'local');assert.equal(build(migrated,c,3168,2976).error,null);assert.ok(ids.every(id=>migrated.unitsById.has(id)));
});
test('existing attackers and wave counter survive save/reload with health and position; reload grants no defended-wave evidence',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');assert.equal(startVolumeRaid(m,true),true);const before=[...m.volumeCombat.enemies.values()].filter(e=>e.raid);assert.ok(before.length>0);before[0].health=Math.max(1,before[0].health-1);
 const saved=serializeVolumeMatch(m),copy=createMatch(0,7,{volume:true,raw:saved});assert.equal(copy.phase,'wave');assert.equal(copy.wave,m.wave);assert.equal(copy.volumeCombat.pendingRaids.size,before.length);addPlayer(copy,'local');reconcileVolumeFauna(copy);
 assert.equal(copy.volumeCombat.pendingRaids.size,0);for(const e of before){const restored=copy.volumeCombat.enemies.get(e.id);assert.ok(restored?.raid);assert.equal(restored.health,e.health);assert.ok(vlength(vsub(restored.actor.position,e.actor.position))<2);}
 assert.equal(copy.research.volume.defendedWaves,0);assert.equal(startVolumeRaid(copy,true),false);
});
test('lost core remains lost and empty player-created outpost remains empty after reload',()=>{
 const m=createMatch(0,7,{volume:true});addPlayer(m,'local');m.coreHealth=0;m.phase='lost';const copy=createMatch(0,7,{volume:true,raw:serializeVolumeMatch(m)});addPlayer(copy,'local');stepMatch(copy);assert.equal(copy.phase,'lost');assert.equal(copy.coreHealth,0);
 const empty=createMatch(0,7,{volume:true,raw:{units:[],coreHealth:150}});assert.equal(empty.units.length,0);assert.equal(empty.hasCore,false);assert.equal(startVolumeRaid(empty,true),false);
});
test('a newly approaching raid cannot appear close to a connected explorer standing on its prospective arrival spot',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,center=volumeUnitCenter(w,m.units.find(p=>p.kind==='relay')),f=planetTangentBasis(center),heading=(w.seed+m.wave*9.21)%(Math.PI*2),offset=vadd(vscale(f.right,Math.cos(heading)*420),vscale(f.forward,Math.sin(heading)*420)),n=vnorm(vadd(center,offset)),point=vscale(n,planetSurfaceRadius(w,n)+3);
 a.volumeActor=createVolumePlayer(w,{position:point});assert.equal(startVolumeRaid(m,true),true);
 assert.ok([...m.volumeCombat.enemies.values()].filter(e=>e.raid).every(e=>vlength(vsub(e.actor.position,a.volumeActor.position))>=320));
});

test('lost spherical match rejects old world commands, restarts same seed with healthy core and two fresh players',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),b=addPlayer(m,'b');m.coreHealth=0;m.phase='lost';m.wave=4;a.bag.stone=27;
 assert.equal(applyCommand(m,a,{type:'volume-move',seq:50,x:1,y:0,yaw:0}).error,'match-ended');
 assert.equal(applyCommand(m,a,{type:'restart',id:1}).error,null);assert.equal(m.epoch,1);assert.equal(m.volumeWorld.seed,7);assert.equal(m.coreHealth,150);assert.equal(m.phase,'prepare');assert.equal(m.wave,0);assert.equal(m.players.size,2);assert.notEqual(m.players.get('a'),a);assert.notEqual(m.players.get('b'),b);assert.notEqual(m.players.get('a').bag.stone,27);assert.equal(m.players.get('a').volumeAck,0);assert.equal(m.volumeWorld.edits.size,0);
});

test('paid medbay healing and packed medication are saved immediately between authoritative ticks',async()=>{
 const {unit}=await import('./factory.js');const {reconcileVolumeSurface}=await import('./volume-match.js');
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,at=physicalVolumeGridGround(w,3152,3104,{accurate:true});
 a.volumeActor=createVolumePlayer(w,{position:vadd(at,vscale(vnorm(at),3)),health:20});a.health=20;a.zone='surface';
 const med={...unit('medbay',3200,3104),volumeGrid:true,id:'paid-medbay-fixture',fiber:1,elapsed:4500,powered:true};m.units.push(med);m.unitsById.set(med.id,med);reconcileVolumeSurface(m,true);med.powered=true;
 assert.equal(applyCommand(m,a,{type:'heal',unitId:med.id}).moved,40);assert.equal(a.health,60);assert.equal(a.volumeActor.health,60);assert.equal(med.fiber,0);
 const save=serializeVolumeMatch(m),copy=createMatch(0,7,{volume:true,raw:save}),b=addPlayer(copy,'local');assert.equal(b.health,60);assert.equal(b.volumeActor.health,60);assert.equal(copy.unitsById.get(med.id).fiber,0);
 b.bag.medgel=1;assert.equal(applyCommand(copy,b,{type:'medgel-use'}).moved,25);assert.equal(b.volumeActor.health,85);assert.equal(b.bag.medgel,0);
 const saved=serializeVolumeMatch(copy),again=createMatch(0,7,{volume:true,raw:saved}),c=addPlayer(again,'local');assert.equal(c.health,85);assert.equal(c.bag.medgel,0);
});
