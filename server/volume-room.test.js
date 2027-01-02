import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client,CloseCode} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createPlanetVolume,applyVolumeEdits,vlength,vsub,vscale,vnorm} from '../shared/simulation/planet-volume.js';
async function until(fn,label){for(let i=0;i<350;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}
test('actual SDK peers run Exostratum match on one authoritative volume and receive matching excavation chunks',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 const local=matchMaker.getLocalRoomById(a.roomId);const results=[],replicas=new Map([[a,createPlanetVolume(7)],[b,createPlanetVolume(7)]]);
 for(const client of [a,b]){client.onMessage('volume-reset',()=>{});client.onMessage('volume-chunk',msg=>applyVolumeEdits(replicas.get(client),msg.edits));client.onMessage(RESULT_MESSAGE,r=>results.push(r));client.send('volume-ready',{});}
 await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 assert.equal(a.state.worldMode,'volume');assert.equal(a.state.volumeSeed,7);
 const actor=(c,id)=>JSON.parse(c.state.volumeActors.get(id));
 const before=actor(b,a.sessionId).position;
 for(let seq=1;seq<=18;seq++){a.send(COMMAND_MESSAGE,{type:'volume-move',seq,x:0,y:1,yaw:0,position:[1,1,1],dt:50000});await delay(50);}
 a.send(COMMAND_MESSAGE,{type:'volume-move',seq:19,x:0,y:0,yaw:0});
 await until(()=>actor(b,a.sessionId).ack>=19,'ack');
 const now=actor(b,a.sessionId).position;assert.ok(vlength(vsub(now,before))>150&&vlength(vsub(now,before))<300);
 const privateBefore=b.state.bags.get(b.sessionId).ore;
 const direction=vscale(vnorm(now),-1);
 a.send(COMMAND_MESSAGE,{type:'volume-mine',id:1,direction,research:{volume:{handMined:999,returnedSurveys:999}}});a.send(COMMAND_MESSAGE,{type:'volume-mine-stop',id:2});
 await until(()=>replicas.get(a).edits.size>0&&replicas.get(b).edits.size>0,'streamed edits');
 assert.deepEqual([...replicas.get(a).edits].sort(),[...replicas.get(b).edits].sort());
 await until(()=>JSON.parse(a.state.research).volume?.handMined>0&&JSON.parse(b.state.research).volume?.handMined>0,'authoritative programme replicated');assert.deepEqual(JSON.parse(a.state.research).volume,JSON.parse(b.state.research).volume);assert.equal(JSON.parse(a.state.research).volume.returnedSurveys,0);assert.ok(Object.values(JSON.parse(a.state.research).volume.catalogue).some(r=>r.manual>0));assert.deepEqual(JSON.parse(a.state.research).volume.catalogue,local.match.research.volume.catalogue);assert.ok(JSON.parse(a.state.research).volume.handMined<=12);assert.deepEqual([...replicas.get(a).edits].sort(),[...local.match.volumeWorld.edits].sort());
 assert.equal(b.state.bags.get(b.sessionId).ore,privateBefore);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 const c=await new Client(endpoint).joinById(a.roomId,opts);const cWorld=createPlanetVolume(7);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',msg=>applyVolumeEdits(cWorld,msg.edits));c.onMessage(RESULT_MESSAGE,()=>{});c.send('volume-ready',{});
 await until(()=>cWorld.edits.size>0,'late join receives edited terrain');assert.deepEqual([...cWorld.edits].sort(),[...replicas.get(a).edits].sort());
 a.send(COMMAND_MESSAGE,{type:'cave-door',id:3});a.send(COMMAND_MESSAGE,{type:'equip',id:4});await until(()=>results.some(r=>r.id===4&&!r.error),'current command handled');assert.ok(!results.some(r=>r.id===3),'retired command is not accepted');
 await until(()=>actor(b,a.sessionId).grounded&&Math.abs(actor(b,a.sessionId).vertical)<.01,'settle after physical excavation');
 const sessionId=a.sessionId,beforeDrop=actor(b,a.sessionId).position;let reconnected=false;a.reconnection.minUptime=0;a.onReconnect(()=>{reconnected=true;a.send('volume-ready',{});});a.connection.close(CloseCode.MAY_TRY_RECONNECT);
 await until(()=>!actor(b,sessionId).connected,'drop');await until(()=>reconnected&&actor(b,sessionId).connected,'reconnect');
 assert.equal(a.sessionId,sessionId);assert.ok(vlength(vsub(actor(b,sessionId).position,beforeDrop))<8);
 await a.leave();await b.leave();await c.leave();
});

test('actual SDK peer receives a distant edited surface chunk before walking into collision interest',{timeout:20000},async t=>{
 const {planetSurfaceRadius,excavateVolume,volumeNearbyChunks,volumeChunkKey,vadd}=await import('../shared/simulation/planet-volume.js');
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:512,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts);
 const room=matchMaker.getLocalRoomById(a.roomId),match=room.match,w=match.volumeWorld,actor=match.players.get(a.sessionId).volumeActor,p=actor.position,n=vnorm(vadd(p,[560,0,0])),point=vscale(n,planetSurfaceRadius(w,n));const edit=excavateVolume(w,point,38),id=volumeChunkKey(point);assert.ok(edit.changed>0);assert.ok(!volumeNearbyChunks(p).includes(id));
 const seen=[],replica=createPlanetVolume(512);a.onMessage('volume-reset',()=>{});a.onMessage('volume-chunk',r=>{seen.push(r.id);applyVolumeEdits(replica,r.edits);});a.send('volume-ready',{});
 await until(()=>seen.includes(id)&&replica.edits.size>0,'distant excavation payload while stationary');assert.ok(vlength(vsub(match.players.get(a.sessionId).volumeActor.position,p))<10);await a.leave();
});
