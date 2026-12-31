// Isolated real SDK stress, never the owner's actual save or local port.
// VOLUME_STRESS_SECONDS=90 VOLUME_STRESS_BELTS=1024 node --test tools/volume-network-soak.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {performance,monitorEventLoopDelay} from 'node:perf_hooks';
import {Client,CloseCode} from '@colyseus/sdk';
import {matchMaker,Protocol} from '@colyseus/core';
import {createServer} from '../server/server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
import {createPlanetVolume,applyVolumeEdits,vlength,vsub} from '../shared/simulation/planet-volume.js';
import {VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {propId} from '../shared/simulation/world.js';

const duration=Math.max(15,Math.min(600,Number(process.env.VOLUME_STRESS_SECONDS)||90)),count=Math.max(32,Math.min(1024,Number(process.env.VOLUME_STRESS_BELTS)||1024));
const actor=(c,id)=>{const raw=c.state.volumeActors.get(id);return raw?JSON.parse(raw):null;};
const percentile=(v,q)=>{const a=[...v].sort((a,b)=>a-b);return Math.round(a[Math.min(a.length-1,Math.floor(a.length*q))]??0);};
async function until(fn,label,ms=20000){const t=performance.now();while(performance.now()-t<ms){if(fn())return;await delay(25);}assert.fail('Timeout '+label);}
function fixture(match){
 const {x,y}=VOLUME_GRID_SPAWN,ox=x+256,oy=y+256,n=32,belts=[];
 for(let i=0;i<count;i++){
  const row=Math.floor(i/n),col=i%n,actual=row%2?n-1-col:col,dir=col===n-1&&i<count-1?1:row%2?2:0;
  const p={...unit('belt',ox+actual*32,oy+row*32,dir),volumeGrid:true};
  if(i%8===7){p.ore=1;p.elapsed=(i*41)%900;}belts.push(p);
 }
 const last=belts.at(-1),dir=last.dir,crate={...unit('crate',last.x+(dir===0?32:-64),last.y,dir),volumeGrid:true};
 const generator={...unit('machine',x+96,y-128),volumeGrid:true};
 // A thousand operating belts attract a full raid. Test networking with
 // a genuinely defended outpost: the ordinary attack and damage rules
 // continue to apply instead of freezing the match at core destruction.
 const defenses=[[2720,2880],[2880,2880],[3040,2880],[2720,3040],[2720,3200],[2880,3200],[3040,3200],[3200,3104]].map(([x,y])=>({...unit('turret',x,y),volumeGrid:true}));
 match.units=[...match.units,generator,...belts,crate,...defenses];match.unitsById=new Map(match.units.map(p=>[p.id??propId(p),p]));match.powerOverride=true;supply(match.units,true);reconcileVolumeSurface(match,true);
 return {belts,crate,defenses};
}
test('four real spherical SDK peers with a long continuously loaded conveyor', {timeout:(duration+90)*1000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},peers=[];
 t.after(async()=>{await Promise.allSettled(peers.map(p=>p.leave()));await server.gracefullyShutdown(false);});
 const a=await new Client(endpoint).create(ROOM_NAME,opts);peers.push(a);
 const room=matchMaker.getLocalRoomById(a.roomId),match=room.match;
 const startFixture=performance.now(),{belts,crate,defenses}=fixture(match);const fixtureMs=performance.now()-startFixture;
 console.log('VOLUME_STRESS_FIXTURE',JSON.stringify({belts:belts.length,defenses:defenses.length,nature:match.natureById.size,fixtureMs}));
 for(let i=1;i<4;i++)peers.push(await new Client(endpoint).joinById(a.roomId,opts));
 const replicas=peers.map(()=>createPlanetVolume(7)),seq=peers.map(()=>0),acks=peers.map(()=>0),sent=peers.map(()=>new Map()),latency=peers.map(()=>[]),patches=peers.map(()=>[]),wrapped=new WeakSet(),queue=peers.map(()=>0),travel=peers.map(()=>0),jsErrors=[];
 for(let i=0;i<peers.length;i++){const c=peers[i];c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',msg=>applyVolumeEdits(replicas[i],msg.edits));c.onMessage(RESULT_MESSAGE,()=>{});c.onError((code,message)=>jsErrors.push({i,code,message}));c.send('volume-ready',{});}
 await until(()=>peers.every(p=>p.state.volumeActors.size===4&&p.state.units.size>=count+3),'4 peers and all belts',30000);
 assert.equal(room.maxClients,4);await assert.rejects(()=>new Client(endpoint).joinById(a.roomId,opts));
 for(const p of peers)assert.deepEqual([...p.state.bags.keys()],[p.sessionId]);
 function observeRaw(){for(const client of room.clients){if(wrapped.has(client))continue;const i=peers.findIndex(p=>p.sessionId===client.sessionId);if(i<0)continue;wrapped.add(client);const raw=client.raw.bind(client);client.raw=(data,...args)=>{if(data[0]===Protocol.ROOM_STATE_PATCH)patches[i].push(data.byteLength);return raw(data,...args);};}}
 observeRaw();
 const before=peers.map(p=>actor(a,p.sessionId).position),baseline=match.time,start=performance.now(),monitor=monitorEventLoopDelay({resolution:20});monitor.enable();let reconnect=false,dropStarted=false,reconnectAt=0,lastPrint=0,steps=0;
 const dropping=peers[3];dropping.reconnection.minUptime=0;dropping.onReconnect(()=>{reconnect=true;reconnectAt=performance.now();dropping.send('volume-ready',{});observeRaw();});
 while(performance.now()-start<duration*1000){
  const elapsed=performance.now()-start;
  if(!dropStarted&&elapsed>duration*500){dropStarted=true;dropping.connection.close(CloseCode.MAY_TRY_RECONNECT);}
  for(let i=0;i<4;i++){
   const p=peers[i];if(i===3&&dropStarted&&!reconnect)continue;
   const dirs=[[1,0],[0,1],[-1,0],[0,-1]],dir=dirs[(Math.floor(steps/12)+i)%4];
   const n=++seq[i];sent[i].set(n,performance.now());p.send(COMMAND_MESSAGE,{type:'volume-move',seq:n,x:dir[0],y:dir[1],yaw:0});
  }
  await delay(50);steps++;
  for(let i=0;i<4;i++){
   const p=peers[i],current=actor(a,p.sessionId),author=match.players.get(p.sessionId);
   if(!current||!author)continue;queue[i]=Math.max(queue[i],author.volumeQueue.length);travel[i]=Math.max(travel[i],vlength(vsub(current.position,before[i])));
   for(let n=acks[i]+1;n<=current.ack;n++){const issued=sent[i].get(n);if(issued!==undefined){latency[i].push(performance.now()-issued);sent[i].delete(n);}}
   acks[i]=Math.max(acks[i],current.ack);
   assert.ok(current.position.every(Number.isFinite));
  }
  if(elapsed-lastPrint>15000){lastPrint=elapsed;console.log('VOLUME_STRESS_PROGRESS',JSON.stringify({elapsed:Math.round(elapsed/1000),seq,acks,queue,crate:crate.ore,simulationMs:match.time-baseline,phase:match.phase,core:match.coreHealth}));}
 }
 for(let i=0;i<4;i++){const p=peers[i];const n=++seq[i];p.send(COMMAND_MESSAGE,{type:'volume-move',seq:n,x:0,y:0,yaw:0});}
 const finalState=()=>({seq,acks,clients:peers.map(p=>({session:p.sessionId,actorAcks:peers.map(q=>actor(p,q.sessionId)?.ack)})),server:peers.map(p=>{const a=match.players.get(p.sessionId);return {id:p.sessionId,connected:a?.connected,ack:a?.volumeAck,received:a?.volumeMove?.seq,queue:a?.volumeQueue?.length,health:a?.health}}),time:match.time,phase:match.phase,core:match.coreHealth,errors:jsErrors});
 assert.notEqual(match.phase,'lost','actual outpost was destroyed, not a network acknowledgement failure: '+JSON.stringify(finalState()));
 try{ await until(()=>peers.every(p=>peers.every((q,i)=>actor(p,q.sessionId)?.ack>=seq[i])),'all four clients see final acknowledgements',30000);}catch(e){console.log('FINAL_ACK_DIAGNOSTIC',JSON.stringify(finalState()));throw e;}
 monitor.disable();
 assert.ok(reconnect,'fourth peer really reconnected');assert.ok(match.coreHealth>0,'defended core survives real raid');assert.ok(travel.every(n=>n>10),'all peers moved');assert.ok(crate.ore>0,'physical cargo reached storage');assert.ok(queue.every(n=>n<=6));assert.deepEqual(jsErrors,[]);
 const result={duration,belts:belts.length,defenses:defenses.length,coreHealth:match.coreHealth,wave:match.wave,phase:match.phase,seq,acks:seq,travel:travel.map(Math.round),queue,crateOre:crate.ore,simulationMs:match.time-baseline,latencyP95:latency.map(a=>percentile(a,.95)),patchP95:patches.map(a=>percentile(a,.95)),patchMax:patches.map(a=>a.reduce((m,v)=>Math.max(m,v),0)),eventLoopP95:Math.round(monitor.percentile(95)/1e6),eventLoopMax:Math.round(monitor.max/1e6),reconnect,errors:jsErrors};
 console.log('VOLUME_LARGE_BASE_NETWORK_PASS',JSON.stringify(result));
});
