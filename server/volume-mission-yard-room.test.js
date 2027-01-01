import test from 'node:test';import assert from 'node:assert/strict';import {setTimeout as delay} from 'node:timers/promises';import {Client} from '@colyseus/sdk';import {matchMaker} from '@colyseus/core';import {createServer} from './server.js';import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';import {vadd,vscale,vnorm} from '../shared/simulation/planet-volume.js';import {physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';import {VOLUME_MISSION_YARD_RECIPE} from '../shared/simulation/inventory.js';import {VOLUME_MISSION_STAGES} from '../shared/simulation/volume-mission-yard.js';
const until=async(fn,label,max=1200)=>{for(let i=0;i<max;i++){const p=fn();if(p)return p;await delay(20);}assert.fail('Timeout '+label);};
test('two real SDK peers share one paid civil expedition yard and authoritative stage without forged milestones',{timeout:45000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),peers=[a,b],results=new Map(),m=matchMaker.getLocalRoomById(a.roomId).match,w=m.volumeWorld;
 for(const c of peers){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}await until(()=>peers.every(c=>c.state?.volumeActors?.size===2),'two live peers');
 const pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId),ground=(x,y)=>physicalVolumeGridGround(w,x,y,{accurate:true});for(const [p,g] of [[pa,ground(4128,3664)],[pb,ground(4112,3600)]]){p.volumeActor=createVolumePlayer(w,{position:vadd(g,vscale(vnorm(g),4))});p.zone='surface';}reconcileVolumeSurface(m,true);const cmd=async(c,id,type,fields={})=>{c.send(COMMAND_MESSAGE,{type,id,...fields});return until(()=>results.get(c).find(r=>r.id===id),'command '+id);};
 const prior={frameDelivered:4,insulationDelivered:2,sealDelivered:2,scienceKitDelivered:1,autoIronDelivered:30,coolingVerified:1};assert.equal((await cmd(a,1,'craft',{kind:'missionyard',quantity:1,research:{volume:prior},bag:{steel:99}})).error,'unavailable');
 // Isolated fixture for previously verified industrial milestones and private
 // resource batches; all wire commands below use the actual authority.
 Object.assign(m.research.volume,prior);for(const [k,n] of Object.entries(VOLUME_MISSION_YARD_RECIPE.ingredients))pa.bag[k]=n;
 assert.equal((await cmd(a,2,'craft',{kind:'missionyard',quantity:1})).moved,1);assert.equal((await cmd(a,3,'build',{kind:'machine',x:4000,y:3616,dir:0,portLane:0})).error,null);assert.equal((await cmd(a,4,'build',{kind:'missionyard',x:3968,y:3488,dir:0,portLane:0})).error,null);const [yardId,yard]=[...m.unitsById].find(([,p])=>p.kind==='missionyard');assert.ok(yard.powered);await until(()=>peers.every(c=>c.state.units.get(yardId)?.missionStage===0),'new shared unit field');
 assert.equal((await cmd(b,1,'mission-yard',{unitId:yardId,action:'start'})).error,'materials');assert.equal((await cmd(b,2,'transfer',{unitId:yardId,resource:'steel',direction:'deposit',quantity:9,bag:{steel:99}})).error,'unavailable');
 let seq=5;for(const [k,n] of Object.entries(VOLUME_MISSION_STAGES[0].input)){pa.bag[k]=n;assert.equal((await cmd(a,seq++,'transfer',{unitId:yardId,resource:k,direction:'deposit',quantity:n})).moved,n);}
 assert.equal((await cmd(b,3,'mission-yard',{unitId:yardId,action:'start'})).error,null);assert.equal((await cmd(a,seq++,'mission-yard',{unitId:yardId,action:'start'})).error,'already-working');assert.equal((await cmd(b,4,'demolish',{unitId:yardId})).error,'assembly-in-progress');
 await until(()=>yard.missionStage===1&&peers.every(c=>c.state.units.get(yardId)?.missionStage===1),'shared paid stage completed');assert.equal(yard.process,'idle');for(const k of Object.keys(VOLUME_MISSION_STAGES[0].input))assert.equal(yard[k],0);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);assert.equal(m.powerOverride,false);await a.leave();await b.leave();
});

test('two actual SDK peers certify one civilian departure and persist the same milestone once',{timeout:65000},async t=>{
 const {serializeVolumeMatch}=await import('../shared/simulation/volume-match.js');
 const {unit,supply}=await import('../shared/simulation/factory.js');
 const {propId}=await import('../shared/simulation/world.js');
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),peers=[a,b],results=new Map(),m=matchMaker.getLocalRoomById(a.roomId).match,w=m.volumeWorld;
 for(const c of peers){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}await until(()=>peers.every(c=>c.state?.volumeActors?.size===2),'two live peers');
 const pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId),ground=(x,y)=>physicalVolumeGridGround(w,x,y,{accurate:true});
 for(const [p,g] of [[pa,ground(4128,3664)],[pb,ground(4112,3600)]]){p.volumeActor=createVolumePlayer(w,{position:vadd(g,vscale(vnorm(g),4))});p.zone='surface';}
 // This isolated post-assembly fixture represents completed prior paid stages.
 // The qualification, timing, duplicates, replication and persistence below are actual wire operations.
 Object.assign(m.research.volume,{frameDelivered:4,insulationDelivered:2,sealDelivered:2,scienceKitDelivered:1,autoIronDelivered:30,coolingVerified:1,waterDelivered:4});
 for(const [k,n] of Object.entries(VOLUME_MISSION_YARD_RECIPE.ingredients))pa.bag[k]=n;
 const cmd=async(c,id,type,fields={})=>{c.send(COMMAND_MESSAGE,{type,id,...fields});return until(()=>results.get(c).find(r=>r.id===id),'command '+id);};
 reconcileVolumeSurface(m,true);
 assert.equal((await cmd(a,1,'craft',{kind:'missionyard',quantity:1})).moved,1);
 assert.equal((await cmd(a,2,'build',{kind:'machine',x:4000,y:3616,dir:0,portLane:0})).error,null);
 assert.equal((await cmd(a,3,'build',{kind:'missionyard',x:3968,y:3488,dir:0,portLane:0})).error,null);
 const [yardId,yard]=[...m.unitsById].find(([,p])=>p.kind==='missionyard');
 yard.missionStage=4;yard.process='assembled';yard.elapsed=0;
 for(const p of [unit('machine',3040,2944,2,0),unit('furnace',3136,3008,2,0),unit('cooler',3072,3008,2,0)]){p.volumeGrid=true;p.id=propId(p);if(p.kind==='cooler')p.water=4;m.units.push(p);m.unitsById.set(p.id,p);}
 supply(m.units,false);reconcileVolumeSurface(m,true);
 const cooler=m.units.find(p=>p.kind==='cooler');
 await until(()=>cooler.powered&&cooler.process==='standby','powered cooler standby');
 assert.equal((await cmd(b,1,'mission-yard',{unitId:yardId,action:'depart'})).error,'unavailable');
 assert.equal((await cmd(a,4,'mission-yard',{unitId:yardId,action:'qualify'})).error,null);
 assert.equal((await cmd(b,2,'mission-yard',{unitId:yardId,action:'qualify'})).error,'unavailable');
 assert.equal((await cmd(b,3,'mission-yard',{unitId:yardId,action:'depart'})).error,'unavailable');
 await until(()=>yard.process==='qualified'&&peers.every(c=>c.state.units.get(yardId)?.process==='qualified'),'shared qualification');
 assert.equal((await cmd(b,4,'mission-yard',{unitId:yardId,action:'depart'})).error,null);
 assert.equal((await cmd(a,5,'mission-yard',{unitId:yardId,action:'depart'})).error,'unavailable');
 await until(()=>yard.process==='departed'&&peers.every(c=>c.state.units.get(yardId)?.process==='departed'&&JSON.parse(c.state.research)?.volume?.firstDeparture===1),'shared departure');
 assert.equal(m.research.volume.firstDeparture,1);
 const returnGround=ground(4112,3600);pb.volumeActor=createVolumePlayer(w,{position:vadd(returnGround,vscale(vnorm(returnGround),4))});pb.zone='surface';reconcileVolumeSurface(m,true);
 assert.equal((await cmd(b,5,'mission-yard',{unitId:yardId,action:'depart'})).error,'unavailable');
 const saved=serializeVolumeMatch(m);assert.equal(saved.research.volume.firstDeparture,1);assert.equal(saved.units.find(p=>p.kind==='missionyard').process,'departed');
 assert.equal(m.powerOverride,false);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);await a.leave();await b.leave();
});
