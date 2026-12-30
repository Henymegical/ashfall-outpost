// Optional long real-SDK stress test (not included in npm test).
// CLOUD_STRESS_MINUTES=30 node --test tools/cloud-network-soak.mjs
// REMOTE_STRESS=1 adds two separated 40k/60k surface windows while the two cave peers and base stay active.
// Fixture supplies approach positions, advanced raw ingredients, and the analyzer unlock.
// Building, crafting, movement, transitions, power and transfers use the live protocol.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {CloseCode,matchMaker,Protocol} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {shaftSite} from '../shared/simulation/cave-sector.js';
import {caveCanStand} from '../shared/simulation/cave.js';
import {caveDirection} from '../shared/simulation/cave-relief.js';
import {canStand} from '../shared/simulation/world.js';
import {surfaceDirection,withTerrain} from '../shared/simulation/terrain.js';
import {withYaw,BASE_YAW} from '../shared/simulation/projection.js';
import {createServer} from '../server/server.js';
const place=(p,q)=>{p.x=q.x;p.y=q.y;};
const snap=c=>readSnapshot(c.state.toJSON(),c.sessionId);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
async function until(fn,label){for(let i=0;i<250;i++){if(fn())return;await delay(20);}assert.fail('Timeout: '+label);}
const percentile=(values,q)=>{const a=[...values].sort((a,b)=>a-b);return Math.round(a[Math.min(a.length-1,Math.floor(a.length*q))]??0);};
const mean=values=>Math.round(values.reduce((a,b)=>a+b,0)/Math.max(1,values.length));
function surfaceAnchor(m,preferred){return withTerrain(m.terrain,()=>{
 for(let r=0;r<=280;r+=20)for(let k=0;k<12;k++){
  const p={x:preferred.x+Math.cos(k*Math.PI/6)*r,y:preferred.y+Math.sin(k*Math.PI/6)*r};if(canStand(p.x,p.y,m.props,48))return p;
 }
});}
function caveAnchor(c){
 // An open pocket near the landing keeps the stress loop away from walls,
 // geysers and enemy homes, while all real cave AI remains active.
 const exit=c.layout.exit,candidates=[];
 for(let y=1;y<c.layout.grid.length-1;y++)for(let x=1;x<c.layout.grid[y].length-1;x++){
  const p={x:x*64+32,y:y*64+32};if(dist(p,exit)>400||c.vents.some(v=>dist(p,v)<95)||c.enemies.some(e=>dist(p,e)<210))continue;
  if(caveCanStand(c.layout,c.veins,p.x,p.y,44))candidates.push(p);
 }
 candidates.sort((a,b)=>dist(a,exit)-dist(b,exit));return candidates[0];
}

test('four real peers: max capacity, isolated deep sectors, concurrent movement, reconnect and shared production', {timeout:40*60*1000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54},peers=[];
 t.after(async()=>{await Promise.race([Promise.allSettled(peers.filter(c=>c.connection?.isOpen).map(c=>c.leave())),delay(2000,undefined,{ref:false})]);await server.gracefullyShutdown(false);});
 const host=await new Client(endpoint).create(ROOM_NAME,opts);peers.push(host);
 for(let i=1;i<4;i++)peers.push(await new Client(endpoint).joinById(host.roomId,opts));
 const [a,b,c,d]=peers,events=new Map(peers.map(p=>[p,[]]));for(const p of peers)p.onMessage(RESULT_MESSAGE,r=>events.get(p).push(r));let id=0;
 function transmit(p,type,extra={}){const n=++id;p.send(COMMAND_MESSAGE,{type,id:n,...extra});return n;}
 async function reply(p,n){await until(()=>events.get(p).some(r=>r.id===n),'result '+n);return events.get(p).find(r=>r.id===n);}
 async function command(p,type,extra){return reply(p,transmit(p,type,extra));}
 await until(()=>peers.every(p=>p.state?.players?.size===4),'four clients');
 const room=matchMaker.getLocalRoomById(host.roomId),m=room.match,players=peers.map(p=>m.players.get(p.sessionId));
 assert.equal(room.maxClients,4);await assert.rejects(()=>new Client(endpoint).joinById(host.roomId,opts));
 const [pa,pb,pc,pd]=players;for(const p of peers)assert.deepEqual([...p.state.bags.keys()],[p.sessionId]);
 // Fixture positions only; construction, shared inventory and power requests
 // cross the real protocol with the same commands as the browser UI.
 place(pa,{x:1320,y:1020});place(pb,{x:1195,y:1075});
 assert.equal((await command(a,'build',{kind:'machine',x:1344,y:960,dir:2,portLane:0})).error,null);
 assert.equal((await command(b,'build',{kind:'drill',x:1216,y:1088,dir:2,portLane:0})).error,null);
 const [machineId,machine]=[...m.unitsById].find(([,u])=>u.kind==='machine'),[drillId,drill]=[...m.unitsById].find(([,u])=>u.kind==='drill'),[crateId,crate]=[...m.unitsById].find(([,u])=>u.kind==='crate');
 await until(()=>peers.every(p=>p.state.online&&p.state.units.get(drillId)?.powered),'shared powered production');
 assert.equal(pa.stock.machine,4);assert.equal(pb.stock.drill,4);assert.equal(pc.stock.machine,5);assert.equal(pd.stock.drill,5);
 assert.equal((await command(a,'power',{unitId:machineId})).error,null);await until(()=>peers.every(p=>!p.state.online&&!p.state.units.get(drillId)?.powered),'shared outage');
 assert.equal((await command(b,'power-override',{enabled:true})).error,null);await until(()=>peers.every(p=>p.state.powerOverride&&p.state.units.get(drillId)?.powered),'shared override');
 assert.equal((await command(b,'power-override',{enabled:false})).error,null);assert.equal((await command(a,'power',{unitId:machineId})).error,null);
 place(pa,{x:crate.x+crate.w/2,y:crate.y-20});place(pb,{x:crate.x+crate.w/2,y:crate.y+crate.h+20});
 assert.equal((await command(a,'transfer',{unitId:crateId,direction:'deposit',resource:'ore',quantity:1})).moved,1);
 assert.equal((await command(b,'transfer',{unitId:crateId,direction:'withdraw',resource:'ore',quantity:1})).moved,1);
 assert.equal(pa.bag.ore,3);assert.equal(pb.bag.ore,5);assert.equal(pc.bag.ore,4);assert.equal(pd.bag.ore,4);
 // Longer stability fixture: build a maintained outpost with legitimate
 // crafting and material flow. Only raw advanced ingredients are supplied.
 place(pa,{x:1120,y:1010});
 for(const [kind,x,y,dir=2] of [['turret',1024,928],['turret',1248,896],['belt',1184,1088],['belt',1152,1088],['furnace',1088,1088]])assert.equal((await command(a,'build',{kind,x,y,dir,portLane:0})).error,null);
 Object.assign(pa.bag,{metal:3,stone:2,alloy:1});assert.equal((await command(a,'craft',{kind:'repairbay',quantity:1})).error,null);
 for(const [kind,x,y,dir] of [['drill',1280,1088,3],['belt',1280,1056,2],['repairbay',1216,1024,2]])assert.equal((await command(a,'build',{kind,x,y,dir,portLane:0})).error,null);
 // Unlock depth once as a fixture; all zone transitions use live SDK requests.
 m.expedition.stage='installed';place(pc,m.terrain.entry);place(pd,m.terrain.entry);
 assert.equal((await command(c,'cave-door')).error,null);assert.equal((await command(d,'cave-door')).error,null);
 place(pc,shaftSite(m.cave.layout));place(pd,shaftSite(m.cave.layout));
 assert.equal((await command(c,'cave-door')).error,null);assert.equal((await command(d,'cave-door')).error,null);
 place(pd,shaftSite(m.caves.get(2).layout));assert.equal((await command(d,'cave-door')).error,null);
 await until(()=>snap(c).cave.sector===2&&snap(d).cave.sector===3&&snap(a).cave.sector===1&&snap(b).cave.sector===1,'distinct zones');
 const remote=process.env.REMOTE_STRESS==='1',preferred=remote?[{x:42100,y:31800},{x:61000,y:41400}]:[{x:1050,y:1005},{x:1400,y:1070}];
 if(remote){place(pa,preferred[0]);place(pb,preferred[1]);await until(()=>m.remoteWorld.chunks.size>=10,'separated distant windows');}
 const anchors=[surfaceAnchor(m,preferred[0]),surfaceAnchor(m,preferred[1]),caveAnchor(m.caves.get(2)),caveAnchor(m.caves.get(3))];
 for(let i=0;i<4;i++){assert.ok(anchors[i],'stress anchor '+i);place(players[i],anchors[i]);}
 await delay(150);
 const frames=peers.map(()=>[]),wrapped=new WeakSet();
 function observeRaw(){for(const client of room.clients){if(wrapped.has(client))continue;const i=peers.findIndex(p=>p.sessionId===client.sessionId);if(i<0)continue;wrapped.add(client);const raw=client.raw.bind(client);client.raw=(data,...args)=>{if(data[0]===Protocol.ROOM_STATE_PATCH)frames[i].push(data.byteLength);return raw(data,...args);};}}
 observeRaw();const seq=[0,0,0,0],sentAt=peers.map(()=>new Map()),latency=peers.map(()=>[]),lastAck=[0,0,0,0],maxQueue=[0,0,0,0],travel=[0,0,0,0],prev=players.map(p=>({x:p.x,y:p.y}));
 const sequenceErrors=[],connected=[true,true,true,true];let dropped=false,resumed=false,seenDrop=false;
 d.reconnection.minUptime=0;d.onDrop(()=>{connected[3]=false;});d.onReconnect(()=>{connected[3]=true;resumed=true;});
 for(let i=0;i<4;i++)peers[i].onStateChange(()=>{
  const p=peers[i].state.players.get(peers[i].sessionId);if(!p)return;
  if(p.moveAck<lastAck[i])sequenceErrors.push([i,lastAck[i],p.moveAck]);
  if(p.moveAck>lastAck[i]){const now=performance.now();for(let n=lastAck[i]+1;n<=p.moveAck;n++){const time=sentAt[i].get(n);if(time!==undefined){latency[i].push(now-time);sentAt[i].delete(n);}}lastAck[i]=p.moveAck;}
 });
 // The active remote window gains/loses untouched deposits while players
 // travel. Only compare the exact persistent base drill cells, never total
 // loaded ore, which is not an invariant of production.
 const baseOre=m.oreCells.filter(cell=>!cell.remote&&m.units.some(u=>u.kind==='drill'&&cell.x>=u.x&&cell.x<u.x+u.w&&cell.y>=u.y&&cell.y<u.y+u.h));
 assert.ok(baseOre.length>0);
 const start=performance.now(),duration=Number(process.env.CLOUD_STRESS_MINUTES??30)*60000,reserveBefore=baseOre.reduce((n,x)=>n+x.reserve,0),simBefore=m.time;
 const keys=[[1,0],[0,1],[-1,0],[0,-1]];let turn=0,lastReport=start,rescues=0,remoteRescues=0,maxRemoteChunks=0;
 while(performance.now()-start<duration){
  observeRaw();if(!dropped&&performance.now()-start>=duration/2){dropped=true;connected[3]=false;d.connection.close(CloseCode.MAY_TRY_RECONNECT);}
  if(dropped&&!a.state.players.get(d.sessionId)?.connected)seenDrop=true;
  if(m.phase==='lost')throw Error('maintained base lost at '+m.time);
  if(remote){maxRemoteChunks=Math.max(maxRemoteChunks,m.remoteWorld.chunks.size);for(let i=0;i<2;i++)if(connected[i]&&dist(players[i],anchors[i])>3000){
   // Normal damage can send an explorer home. Resume the stress fixture at
   // the original distant approach; never suppress live fauna or hazards.
   remoteRescues++;place(players[i],anchors[i]);
  }}
  for(let i=2;i<4;i++)if(connected[i]&&players[i].zone==='surface'){
   rescues++;const p=players[i];place(p,m.terrain.entry);p.moveQueue.length=0;assert.equal((await command(peers[i],'cave-door')).error,null);place(p,shaftSite(m.cave.layout));assert.equal((await command(peers[i],'cave-door')).error,null);if(i===3){place(p,shaftSite(m.caves.get(2).layout));assert.equal((await command(peers[i],'cave-door')).error,null);}place(p,anchors[i]);
  }
  for(let i=0;i<4;i++){
   const p=players[i];maxQueue[i]=Math.max(maxQueue[i],p.moveQueue.length);travel[i]+=dist(p,prev[i]);prev[i]={x:p.x,y:p.y};
   if(!connected[i])continue;
   const [x,y]=keys[(Math.floor(turn/2)+i)%4],world=withYaw(BASE_YAW,()=>p.zone==='surface'?withTerrain(m.terrain,()=>surfaceDirection(p.x,p.y,x,y)):caveDirection(m.caves.get(p.caveSector).layout.relief,p.x,p.y,x,y));
   const n=++seq[i];sentAt[i].set(n,performance.now());peers[i].send(COMMAND_MESSAGE,{type:'move',x,y,seq:n,zone:p.zone,caveSector:p.caveSector,epoch:m.epoch,segments:[{x,y,ms:25,world},{x:0,y:0,ms:25}]});
  }
  turn++;await delay(Math.max(0,start+turn*50-performance.now()));
  if(performance.now()-lastReport>=60000){const checkpoint={elapsedMs:Math.round(performance.now()-start),simulationMs:m.time-simBefore,core:m.coreHealth,wave:m.wave,units:m.units.length,rescues,remoteRescues,maxRemoteChunks,heapUsed:process.memoryUsage().heapUsed,sent:seq.slice(),acked:lastAck.slice(),maxQueue:maxQueue.slice(),p95Ack:latency.map(v=>percentile(v,.95)),patchMean:frames.map(mean)};console.log('CLOUD_CHECKPOINT '+JSON.stringify(checkpoint));lastReport=performance.now();}

 }
 await until(()=>resumed&&peers.every(p=>players.every((actor,i)=>p.state.players.get(actor.id)?.moveAck===seq[i])),'all 16 ack observations');
 assert.ok(seenDrop&&resumed);assert.equal(sequenceErrors.length,0);assert.equal(m.players.get(d.sessionId),pd);
 for(let i=0;i<4;i++){
  assert.ok(seq[i]>300,`peer ${i} sent ${seq[i]}`);assert.equal(lastAck[i],seq[i]);assert.equal(players[i].lastMoveSeq,seq[i]);assert.equal(players[i].moveQueue.length,0);assert.ok(travel[i]>120,`peer ${i} moved ${travel[i]}`);
  assert.deepEqual([...peers[i].state.bags.keys()],[peers[i].sessionId]);assert.equal(snap(peers[i]).bag.ore,[3,5,4,4][i]);
  assert.equal(players[i].zone,i<2?'surface':'cave');assert.equal(players[i].caveSector,i<2?1:i);assert.equal(snap(peers[i]).cave.sector,i<2?1:i);
  assert.ok(frames[i].length>100);assert.ok(latency[i].length>=seq[i]-3);
 }
 await until(()=>peers.every(p=>p.state.units.get(drillId).ore===drill.ore&&p.state.online&&!p.state.powerOverride),'all see final production');
 assert.ok(crate.metal>0);const reserveAfter=baseOre.reduce((n,x)=>n+x.reserve,0);
 assert.ok(reserveAfter<reserveBefore,JSON.stringify({reserveBefore,reserveAfter}));
 if(remote){assert.ok(maxRemoteChunks>=10&&maxRemoteChunks<=64,JSON.stringify({maxRemoteChunks}));// A native may legitimately rescue an explorer on the final tick.
  // Restore that explicit stress approach, then verify both actual snapshots.
  for(let i=0;i<2;i++)if(dist(players[i],anchors[i])>3000){remoteRescues++;place(players[i],anchors[i]);}
  await until(()=>[a,b].every(c=>snap(c).players[pa.id].x>38000&&snap(c).players[pb.id].x>58000),'distant actors still replicated');}
 const metrics={elapsedMs:Math.round(performance.now()-start),simulationMs:m.time-simBefore,producedMetal:crate.metal,baseReserveBefore:reserveBefore,baseReserveAfter:reserveAfter,core:m.coreHealth,wave:m.wave,rescues,remoteRescues,maxRemoteChunks,heapUsed:process.memoryUsage().heapUsed,peers:peers.map((_,i)=>({sent:seq[i],acked:lastAck[i],samples:latency[i].length,p95AckMs:percentile(latency[i],.95),maxAckMs:Math.round(Math.max(...latency[i])),maxQueue:maxQueue[i],travel:Math.round(travel[i]),patches:frames[i].length,meanPatchBytes:mean(frames[i]),p95PatchBytes:percentile(frames[i],.95),maxPatchBytes:Math.max(...frames[i])}))};
 t.diagnostic(JSON.stringify(metrics));
 // A controlled departure frees a slot, removes the avatar and does not leak
 // private state to a fresh fourth client.
 await d.leave();await until(()=>[a,b,c].every(p=>p.state.players.size===3&&!p.state.players.has(pd.id)),'departure visible');
 const replacement=await new Client(endpoint).joinById(host.roomId,opts);peers.push(replacement);replacement.onMessage(RESULT_MESSAGE,()=>{});
 await until(()=>replacement.state?.players?.size===4&&replacement.state?.bags?.has(replacement.sessionId),'replacement joined');
 assert.equal(snap(replacement).cave.sector,1);assert.deepEqual([...replacement.state.bags.keys()],[replacement.sessionId]);assert.equal(snap(replacement).bag.ore,4);
});
