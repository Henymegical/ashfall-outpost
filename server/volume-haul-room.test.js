import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {naturalMouth,starterGeologyBodies,vadd,vscale,vnorm} from '../shared/simulation/planet-volume.js';
import {createVolumeHaulRoute,createVolumeHaulCapsule,volumeHaulPosition} from '../shared/simulation/volume-haul-line.js';
import {createVolumePlayer,stepVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {stepVolumeHaulTrace} from '../shared/simulation/volume-haul-match.js';
import {unit,supply} from '../shared/simulation/factory.js';
const until=async(fn,label,max=600)=>{for(let i=0;i<max;i++){const p=fn();if(p)return p;await delay(30);}assert.fail('Timeout '+label);};

test('four real SDK peers share one physical mine capsule and never share private bags',{timeout:45000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),peers=[a];for(let i=1;i<4;i++)peers.push(await new Client(endpoint).joinById(a.roomId,opts));
 const room=matchMaker.getLocalRoomById(a.roomId),match=room.match,w=match.volumeWorld,results=new Map();for(const c of peers){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}
 await until(()=>peers.every(c=>c.state?.volumeActors?.size===4),'four real peers');
 const m=naturalMouth(w),iron=starterGeologyBodies(w)[0],route=createVolumeHaulRoute(w,[m.approach,...m.tunnel.slice(0,6),iron.air]);assert.ok(route.ok);
 // Server-owned certification fixture only. Browser exercise covers physical placement and laying.
 const station={...unit('freight',3136,2944,0),volumeGrid:true},generator={...unit('machine',3072,3008,0),volumeGrid:true};match.units.push(station,generator);match.unitsById.set('haul-fixture',station);match.unitsById.set('generator-fixture',generator);supply(match.units);assert.ok(station.powered);
 match.volumeHaul={x:station.x,y:station.y,stationId:'haul-fixture',route,capsule:createVolumeHaulCapsule(route,{mode:'lower',distance:route.length}),trace:null};
 const p=match.players.get(a.sessionId);p.volumeActor.position=vadd(route.lower,vscale(vnorm(route.lower),-15));p.zone='volume';p.bag.hematite=8;
 const cmd=async(c,id,action,fields={})=>{c.send(COMMAND_MESSAGE,{type:'volume-haul',id,action,...fields});return until(()=>results.get(c).find(r=>r.id===id),'command '+id);};
 const b=peers[1];assert.equal((await cmd(b,1,'load',{resource:'hematite',quantity:8})).error,'haul-busy');assert.equal((await cmd(a,1,'load',{resource:'hematite',quantity:8})).moved,8);assert.equal(p.bag.hematite,0);
 const read=c=>JSON.parse(c.state.volumeHaul||'null');await until(()=>peers.every(c=>read(c)?.cargo?.hematite===8),'replicated loaded cargo');assert.ok(peers.every(c=>c.state.volumeHaulRoute===a.state.volumeHaulRoute));assert.ok(peers.every(c=>c.state.bags.size===1&&c.state.bags.has(c.sessionId)));
 assert.equal((await cmd(a,2,'send')).error,null);await until(()=>peers.every(c=>read(c)?.mode==='up'&&read(c).distance<route.length-20),'moving capsule');station.enabled=false;supply(match.units);await delay(250);const stopped=match.volumeHaul.capsule.distance;await delay(500);assert.equal(match.volumeHaul.capsule.distance,stopped);station.enabled=true;supply(match.units);
 await until(()=>peers.every(c=>read(c)?.mode==='upper'&&read(c)?.upperBuffer?.hematite===8),'surface buffer',1000);assert.equal(station.hematite,8);assert.equal(p.bag.hematite,0);assert.ok(peers.every(c=>read(c).cargo.hematite===0));
 for(const c of peers)await c.leave();
});


test('four real peers share a safe re-target draft, original cable and private bags stay intact',{timeout:25000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),peers=[a];for(let i=1;i<4;i++)peers.push(await new Client(endpoint).joinById(a.roomId,opts));
 const match=matchMaker.getLocalRoomById(a.roomId).match,w=match.volumeWorld,results=new Map();for(const c of peers){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}await until(()=>peers.every(c=>c.state?.volumeActors?.size===4),'four retarget peers');
 const mouth=naturalMouth(w),iron=starterGeologyBodies(w)[0],p=match.players.get(a.sessionId);p.volumeActor=createVolumePlayer(w,{position:iron.air});for(let i=0;i<100&&!p.volumeActor.grounded;i++)stepVolumePlayer(w,p.volumeActor,{x:0,y:0,yaw:0},50);p.zone='volume';
 const chest=vadd(p.volumeActor.position,vscale(vnorm(p.volumeActor.position),15)),route=createVolumeHaulRoute(w,[mouth.approach,...mouth.tunnel.slice(0,6),iron.air,chest]);assert.ok(route.ok&&p.volumeActor.grounded);
 const station={...unit('freight',3136,2944,0),volumeGrid:true},generator={...unit('machine',3072,3008,0),volumeGrid:true};match.units.push(station,generator);match.unitsById.set('retarget-station',station);match.unitsById.set('retarget-generator',generator);supply(match.units);match.volumeHaul={x:station.x,y:station.y,stationId:'retarget-station',route,routeType:'gallery',capsule:createVolumeHaulCapsule(route),trace:null};Object.assign(match.research.volume,{haulMaterialDelivered:8,autoHauled:8,autoHematiteDelivered:2});station.hematite=3;station.volumeAutoWitness={hematite:2};const bag={...p.bag};
 const cmd=async(c,id,action)=>{c.send(COMMAND_MESSAGE,{type:'volume-haul',id,action});return until(()=>results.get(c).find(r=>r.id===id),'retarget '+id);};const read=c=>JSON.parse(c.state.volumeHaul||'null');
 assert.equal((await cmd(peers[1],1,'begin-retarget')).error,'out-of-range');assert.equal((await cmd(a,1,'begin-retarget')).error,null);await until(()=>peers.every(c=>read(c)?.mode==='trace'&&read(c).relocating&&read(c).owner===a.sessionId),'replicated draft');assert.equal((await cmd(peers[1],2,'cancel')).error,'haul-owner');
 // This is a server-fixture trace of the already verified gallery, not a
 // client-submitted route. The separate browser check covers keyboard motion.
 for(let d=route.length-3;d>=route.length-70;d-=3){const q=volumeHaulPosition(route,d);p.volumeActor.position=vadd(q,vscale(vnorm(q),-15));stepVolumeHaulTrace(match,p);assert.equal(match.volumeHaul.trace.blocked,null);}
 await until(()=>peers.every(c=>read(c)?.length<route.length-20),'peers see reeled cable');assert.ok(peers.every(c=>c.state.volumeHaulRoute===a.state.volumeHaulRoute&&c.state.bags.size===1&&c.state.bags.has(c.sessionId)));
 assert.equal((await cmd(a,2,'cancel')).error,null);await until(()=>peers.every(c=>read(c)?.mode==='upper'&&!read(c).relocating&&Math.abs(read(c).length-route.length)<.01),'old landing restored');assert.deepEqual(p.bag,bag);assert.equal(station.hematite,3);assert.equal(station.volumeAutoWitness.hematite,2);for(const c of peers)await c.leave();
});
