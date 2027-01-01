import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createPlanetVolume,applyVolumeEdits,terraformVolumeSurface,vlength,vsub,vscale,vnorm,vadd} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,canonicalVolumeCell} from '../shared/simulation/volume-grid.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeTerraformGuard} from '../shared/simulation/volume-leveling.js';
import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
async function until(fn,label){for(let i=0;i<350;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}

test('two actual SDK peers receive paid terrain fill and cannot regress with a stale cut patch',{timeout:25000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),room=matchMaker.getLocalRoomById(a.roomId),match=room.match,w=match.volumeWorld,replicas=new Map([[a,createPlanetVolume(7)],[b,createPlanetVolume(7)]]),received=new Map([[a,[]],[b,[]]]),results=[];
 for(const c of [a,b]){c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',msg=>{received.get(c).push(msg.edits);applyVolumeEdits(replicas.get(c),msg.edits);});c.onMessage(RESULT_MESSAGE,r=>results.push(r));c.send('volume-ready',{});}
 await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 const pa=match.players.get(a.sessionId),pb=match.players.get(b.sessionId),at=(x,y)=>physicalVolumeGridGround(w,x,y,{accurate:true}),low0=at(4464,1648),high=at(4528,1648),cut=terraformVolumeSurface(w,low0,vlength(low0)-8,36,0);assert.equal(cut.error,null);for(const id of cut.dirty)match.volumeUpdates.add(id);match.volumeRevision++;
 const low=at(4464,1648),remote=at(4464,1792);pb.volumeActor=createVolumePlayer(w,{position:vadd(remote,vscale(vnorm(remote),3))});pb.zone='surface';let fixture;
 for(let y=-2;y<=2&&!fixture;y++)for(let x=-2;x<=2&&!fixture;x++){
  const p=at(4496+x*32,1648+y*32),pos=vadd(p,vscale(vnorm(p),3));pa.volumeActor=createVolumePlayer(w,{position:pos});pa.zone='surface';reconcileVolumeSurface(match,true);
  const head=vadd(pos,vscale(vnorm(pos),16)),aim=p=>vnorm(vsub(p,head)),h=raycastVolume(w,head,aim(high),78),l=raycastVolume(w,head,aim(low),78);
  if(!h||!l||vlength(h.point)-vlength(l.point)<8||volumeTerraformGuard(w,{center:l.point,radius:24,targetRadius:vlength(h.point)},pos,match.props,[pb.volumeActor.position]))continue;
  if(canonicalVolumeCell(h.point).x!==canonicalVolumeCell(high).x||canonicalVolumeCell(l.point).x!==canonicalVolumeCell(low).x)continue;fixture={high:h,low:l,highAim:aim(high),lowAim:aim(low)};
 }
 assert.ok(fixture,'clear authoritative two-point slope fixture');pa.bag.stone=100;const oldStone=pa.bag.stone;
 await until(()=>[a,b].every(c=>replicas.get(c).edits.size>0),'both peers receive earlier cut');const stale=received.get(b).flat();
 const cmd=(id,sample,hit,direction)=>{const cell=canonicalVolumeCell(hit.point);return {type:'volume-level',id,stroke:1,sample,radius:24,x:cell.x,y:cell.y,direction};};
 a.send(COMMAND_MESSAGE,cmd(1,true,fixture.high,fixture.highAim));await until(()=>results.some(r=>r.id===1),'sample acknowledgement');assert.equal(results.find(r=>r.id===1).error,null);
 await until(()=>match.time>=(pa.volumeLevelAt??0),'brush interval');a.send(COMMAND_MESSAGE,cmd(2,false,fixture.low,fixture.lowAim));await until(()=>results.some(r=>r.id===2),'fill acknowledgement');assert.equal(results.find(r=>r.id===2).error,null);assert.ok(w.filled.size>0&&pa.bag.stone<oldStone);
 await until(()=>[a,b].every(c=>[...w.edits].every(([id,d])=>replicas.get(c).edits.get(id)===d)),'both peers receive physical fill');applyVolumeEdits(replicas.get(b),stale);assert.deepEqual([...replicas.get(b).edits].sort(),[...w.edits].sort());assert.equal(b.state.bags.get(b.sessionId).stone,pb.bag.stone);
 await a.leave();await b.leave();
});

test('two actual SDK peers share cave backfill and only the player who placed it spends stone',{timeout:25000},async t=>{
 const {starterGeologyBodies}=await import('../shared/simulation/planet-volume.js'),{stepVolumePlayer}=await import('../shared/simulation/planet-volume-player.js');
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),match=matchMaker.getLocalRoomById(a.roomId).match,w=match.volumeWorld,replicas=new Map([[a,createPlanetVolume(7)],[b,createPlanetVolume(7)]]),results=[];
 for(const c of [a,b]){c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',msg=>applyVolumeEdits(replicas.get(c),msg.edits));c.onMessage(RESULT_MESSAGE,r=>results.push(r));c.send('volume-ready',{});}await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 const pa=match.players.get(a.sessionId),pb=match.players.get(b.sessionId);pa.volumeActor=createVolumePlayer(w,{position:starterGeologyBodies(w)[1].air});pb.volumeActor=createVolumePlayer(w,{position:w.mouth.tunnel[3]});for(const p of [pa,pb]){for(let i=0;i<100&&!p.volumeActor.grounded;i++)stepVolumePlayer(w,p.volumeActor,{},50);p.zone='volume';}
 reconcileVolumeSurface(match,true);pa.bag.stone=10;const beforeOther=pb.bag.stone,direction=[0.16314960049033966,-0.9155217090405247,-0.36769852887298776];
 a.send(COMMAND_MESSAGE,{type:'volume-backfill',id:1,direction,radius:24});await until(()=>results.some(r=>r.id===1),'paid backfill acknowledgement');assert.equal(results.find(r=>r.id===1).error,null);assert.ok(pa.bag.stone<10&&w.edits.size>0);await until(()=>[a,b].every(c=>[...w.edits].every(([id,d])=>replicas.get(c).edits.get(id)===d)),'both peers receive cave fill');assert.equal(pb.bag.stone,beforeOther);
 const previous=pa.bag.stone;a.send(COMMAND_MESSAGE,{type:'volume-backfill',id:1,direction,radius:24});await delay(200);assert.equal(pa.bag.stone,previous);await a.leave();await b.leave();
});
