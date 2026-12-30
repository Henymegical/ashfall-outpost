import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave} from './cave-layout.js';
import {roomEvents,roomEventSites,claimRoomEvent,roomEventLocked} from './cave-events.js';
import {caveCanStand} from './cave.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';
import {shaftSite} from './cave-sector.js';
import {isCaveBoss} from './cave-creatures.js';

test('native room encounters are stable, separated, nonblocking and distinct on many seeds',()=>{
 for(const seed of [null,54,8237,...Array.from({length:96},(_,i)=>i)])for(const sector of [1,2,3]){
  const layout=surveyCave(sector,seed),sites=roomEventSites(layout);
  assert.deepEqual(sites,roomEventSites(surveyCave(sector,seed)));
  assert.ok(sites.length>=3,`${seed}/${sector}: ${sites.length}`);
  assert.equal(new Set(sites.map(s=>s.id)).size,sites.length);
  const veins=layout.grid.flatMap((r,y)=>r.flatMap((c,x)=>c==='c'?[{x:(x+.5)*64,y:(y+.5)*64}]:[]));
  for(const s of sites){assert.ok(caveCanStand(layout,veins,s.x,s.y,10));assert.equal(layout.grid[Math.floor(s.y/64)][Math.floor(s.x/64)],'.');}
  assert.ok(sites.some(s=>s.kind==='pool'));assert.ok(sites.some(s=>s.kind==='heart'));
 }
});
test('room resources are guarded, range checked, used only once across cross-player contention, and local healing is capped',()=>{
 const m=createMatch(0,54),c=m.cave,a=addPlayer(m,'a'),b=addPlayer(m,'b'),sites=roomEventSites(c.layout),pool=sites.find(s=>s.kind==='pool'),heart=sites.find(s=>s.kind==='heart');
 Object.assign(a,pool);a.zone='cave';a.health=100;
 assert.equal(claimRoomEvent(c.layout,c.claimedRoomEvents,c.enemies,a,pool.id).error,'full');assert.equal(c.claimedRoomEvents.size,0);
 a.health=84;assert.deepEqual(claimRoomEvent(c.layout,c.claimedRoomEvents,c.enemies,a,pool.id),{error:null,moved:16});assert.equal(a.health,100);
 assert.equal(claimRoomEvent(c.layout,c.claimedRoomEvents,c.enemies,a,pool.id).error,'room-event-used');
 assert.ok(roomEventLocked(heart,c.enemies));assert.equal(claimRoomEvent(c.layout,c.claimedRoomEvents,c.enemies,a,heart.id).error,'out-of-range');
 Object.assign(a,heart);Object.assign(b,heart,{zone:'cave'});const old=a.bag.alloy,oldB=b.bag.alloy;
 assert.equal(applyCommand(m,a,{type:'room-event',targetId:heart.id}).error,'room-event-guarded');
 c.enemies=c.enemies.filter(e=>!isCaveBoss(e));assert.equal(applyCommand(m,a,{type:'room-event',targetId:heart.id}).error,null);assert.equal(a.bag.alloy,old+heart.reward.alloy);
 assert.equal(applyCommand(m,b,{type:'room-event',targetId:heart.id}).error,'room-event-used');assert.equal(b.bag.alloy,oldB);
 assert.deepEqual(readSnapshot(projectMatch(m),'b').cave.roomEventClaims,[pool.id,heart.id]);
 assert.equal(roomEvents(c.layout,c.claimedRoomEvents).find(s=>s.id===heart.id).claimed,true);
});
test('deeper room claims and stale movement scopes are isolated',()=>{
 const m=createMatch(0,8237),a=addPlayer(m,'a'),b=addPlayer(m,'b');Object.assign(a,m.terrain.entry);Object.assign(b,m.terrain.entry);applyCommand(m,a,{type:'cave-door'});applyCommand(m,b,{type:'cave-door'});m.expedition.stage='installed';Object.assign(a,shaftSite(m.cave.layout));applyCommand(m,a,{type:'cave-door'});
 const deep=m.caves.get(2),pool=roomEventSites(deep.layout).find(s=>s.kind==='pool');Object.assign(a,pool,{health:50});
 const action={type:'room-event',id:10,targetId:pool.id,zone:'cave',epoch:0,caveSector:2,afterMoveSeq:0};assert.ok(parseCommand(action));
 assert.equal(applyCommand(m,a,{...action,caveSector:1}).error,'wrong-zone');assert.equal(applyCommand(m,a,{...action,afterMoveSeq:9}).error,'out-of-range');
 assert.equal(applyCommand(m,a,action).moved,35);assert.deepEqual(readSnapshot(projectMatch(m),'a').cave.roomEventClaims,[pool.id]);assert.deepEqual(readSnapshot(projectMatch(m),'b').cave.roomEventClaims,[]);
});

import {createRoomTrial,stepRoomTrial,TRIAL_DURATION,TRIAL_PULSE_RADIUS,trialSnapshot} from './cave-events.js';
test('optional resonance trial locks four dodgeable impacts, resets if abandoned, then grants one shared reward',()=>{
 const layout=surveyCave(2,54),event=roomEventSites(layout).find(s=>s.kind==='anomaly'),claimed=new Set(),state=createRoomTrial();assert.ok(event);
 const a={...event,zone:'cave',health:100,bag:{alloy:0,crystal:0}},b={...a,bag:{alloy:0,crystal:0}};assert.equal(claimRoomEvent(layout,claimed,[],a,event.id,state).moved,0);assert.equal(claimRoomEvent(layout,claimed,[],b,event.id,state).error,'trial-running');
 stepRoomTrial(layout,state,[],50);assert.equal(state.active,null);assert.equal(state.ready.size,0);
 assert.equal(claimRoomEvent(layout,claimed,[],a,event.id,state).moved,0);
 let hits=0,lock=null;for(let i=0;i<TRIAL_DURATION/50;i++){
  const pulse=state.active?.pulse;if(pulse&&pulse.deadline>state.active.elapsed){lock??={x:pulse.x,y:pulse.y};a.x=event.x+(pulse.x>=event.x?-76:76);a.y=event.y;assert.equal(pulse.x,lock.x);assert.equal(pulse.y,lock.y);}
  const burst=stepRoomTrial(layout,state,[a],50);if(burst){hits++;assert.ok(Math.hypot(a.x-burst.x,a.y-burst.y)>TRIAL_PULSE_RADIUS);lock=null;}
 }
 assert.equal(hits,4);assert.deepEqual(trialSnapshot(state),{active:null,ready:[event.id]});Object.assign(a,{x:event.x,y:event.y});assert.equal(claimRoomEvent(layout,claimed,[],a,event.id,state).moved,Object.values(event.reward).reduce((a,b)=>a+b,0));assert.equal(a.bag.alloy,2);assert.equal(claimRoomEvent(layout,claimed,[],b,event.id,state).error,'room-event-used');
});

test('a deep sealed pocket is a real one-entrance excavation; the reward is hidden and blocked until the plug is removed',()=>{
 const m=createMatch(0,54),a=addPlayer(m,'a');m.expedition.stage='installed';Object.assign(a,m.terrain.entry);applyCommand(m,a,{type:'cave-door'});Object.assign(a,shaftSite(m.cave.layout));applyCommand(m,a,{type:'cave-door'});
 const c=m.caves.get(2),pocket=c.layout.pockets[0],plug=c.veins.find(v=>v.id===pocket.gateId),event=roomEventSites(c.layout).find(s=>s.id===pocket.id);assert.ok(plug?.sealed);assert.ok(event);
 assert.equal(roomEvents(c.layout,c.claimedRoomEvents,c.veins).some(e=>e.id===event.id),false);assert.equal(caveCanStand(c.layout,c.veins,plug.x,plug.y),false);
 Object.assign(a,{x:event.x,y:event.y});assert.equal(applyCommand(m,a,{type:'room-event',targetId:event.id}).error,'room-event-guarded');
 const dx=Math.sign(event.x-plug.x),dy=Math.sign(event.y-plug.y);Object.assign(a,{x:plug.x-dx*48,y:plug.y-dy*48});assert.ok(caveCanStand(c.layout,c.veins,a.x,a.y));const stone=a.bag.stone;
 assert.equal(applyCommand(m,a,{type:'mine',targetId:null}).error,null);c.enemies=[];c.vents=[];for(let i=0;i<35;i++)stepMatch(m);
 assert.equal(a.bag.stone,stone+3);assert.ok(!c.veins.some(v=>v.id===plug.id));assert.ok(caveCanStand(c.layout,c.veins,plug.x,plug.y));
 assert.ok(roomEvents(c.layout,c.claimedRoomEvents,c.veins).some(e=>e.id===event.id));Object.assign(a,{x:event.x,y:event.y});assert.equal(applyCommand(m,a,{type:'room-event',targetId:event.id}).error,null);
 assert.ok(readSnapshot(projectMatch(m),'a').cave.roomEventClaims.includes(event.id));assert.equal(applyCommand(m,a,{type:'room-event',targetId:event.id}).error,'room-event-used');
});
