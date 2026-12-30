import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {Encoder} from '@colyseus/schema';
import {matchMaker,Protocol} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot,readCaveActivity} from '../shared/protocol/index.js';
import {projectMatch} from '../shared/protocol/match-state.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {createCave} from '../shared/simulation/cave.js';
import {withTerrain} from '../shared/simulation/terrain.js';
import {shaftSite} from '../shared/simulation/cave-sector.js';
import {RoomState,syncRoomState} from './room-schema.js';
import {createServer} from './server.js';
const place=(p,q)=>{p.x=q.x;p.y=q.y;};
const snap=c=>readSnapshot(c.state.toJSON(),c.sessionId);
async function until(fn,label){for(let i=0;i<200;i++){if(fn())return;await delay(20);}assert.fail('Timeout: '+label);}

function allCaves(seed=54){
 const m=createMatch(0,seed);for(const n of [2,3])m.caves.set(n,withTerrain(m.terrain,()=>createCave(n)));return m;
}
function legacyProjection(source){
 const {caveLevels,caveActivity,...base}=source;
 return {...base,cave:JSON.stringify({...JSON.parse(source.cave),...readCaveActivity(source,1),levels:Object.fromEntries(Object.entries(caveLevels).map(([k,v])=>[k,{...JSON.parse(v),...readCaveActivity(source,k)}]))})};
}

test('split cave snapshots preserve exact floor data and previous plain snapshot readers',()=>{
 const m=allCaves(),a=addPlayer(m,'a'),b=addPlayer(m,'b'),c=addPlayer(m,'c');
 Object.assign(a,{zone:'cave',caveSector:2});Object.assign(b,{zone:'cave',caveSector:3});
 const source=projectMatch(m),legacy=legacyProjection(source),raw=JSON.parse(source.cave);
 assert.equal(raw.sector,1);assert.equal(raw.levels,undefined);assert.deepEqual(Object.keys(source.caveLevels),['2','3']);
 for(const p of [a,b,c]){
  const floor=p.zone==='cave'?p.caveSector:1;
  const s=readSnapshot(source,p.id);assert.deepEqual(s,readSnapshot(legacy,p.id));
  assert.equal(s.cave.sector,floor);assert.deepEqual(s.cave.enemies,m.caves.get(floor).enemies);assert.deepEqual(s.cave.veins,m.caves.get(floor).veins);
  assert.deepEqual(s.bag,p.bag);assert.deepEqual(s.stock,p.stock);
 }
});

test('schema encoder patches only changed cave entries; restart removes generated depth maps',t=>{
 const m=allCaves(),state=new RoomState(),legacyState=new RoomState();
 // Compare the candidate against the actual former per-floor packing, not
 // against a deliberately inefficient single giant cave JSON.
 function oldSync(){
   const source=projectMatch(m),merged=legacyProjection(source),raw=JSON.parse(merged.cave),{levels,...first}=raw;
   legacyState.cave=JSON.stringify(first);
   for(const [k,v] of Object.entries(levels))legacyState.caveLevels.set(k,JSON.stringify(v));
 }
 syncRoomState(state,m);oldSync();
 // The production server preallocates this size. Test both representations
 // with equal capacity, so results measure encoded bytes, not allocation.
 const previous=Encoder.BUFFER_SIZE;Encoder.BUFFER_SIZE=64*1024;t.after(()=>{Encoder.BUFFER_SIZE=previous;});
 const enc=new Encoder(state),oldEnc=new Encoder(legacyState);enc.encodeAll();oldEnc.encodeAll();enc.discardChanges();oldEnc.discardChanges();
 for(const floors of [[1],[2],[3],[2,3],[1,2,3]]){
  const before=state.toJSON();for(const n of floors)m.caves.get(n).enemies[0].x+=.125;syncRoomState(state,m);oldSync();
  const after=state.toJSON(),bytes=enc.encode().byteLength,oldBytes=oldEnc.encode().byteLength;
  assert.equal(before.cave,after.cave);assert.deepEqual(before.caveLevels,after.caveLevels);
  for(const n of [1,2,3]){
    const id=String(m.caves.get(n).enemies[0].id);
    assert.equal(before.caveActivity[n].enemies[id]===after.caveActivity[n].enemies[id],!floors.includes(n));
    assert.equal(before.caveActivity[n].order,after.caveActivity[n].order);
  }
  assert.ok(bytes<oldBytes*.25,`${floors}: ${bytes} vs ${oldBytes}`);
  t.diagnostic(`moving one actor in floors ${floors}: ${oldBytes} -> ${bytes} schema bytes`);enc.discardChanges();oldEnc.discardChanges();
 }
 syncRoomState(state,m);assert.equal(enc.encode().byteLength,0);
 m.caves=new Map([[1,m.cave]]);m.epoch++;syncRoomState(state,m);assert.equal(state.caveLevels.size,0);assert.deepEqual([...state.caveActivity.keys()],['1']);
});

test('real SDK peers on different depths decode isolated cave patch frames and keep private bags', {timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 assert.ok(Encoder.BUFFER_SIZE>=64*1024);
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54},client=new Client(endpoint);
 await assert.rejects(()=>client.create(ROOM_NAME,{...opts,version:PROTOCOL_VERSION-1}));
 const a=await client.create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 a.onMessage(RESULT_MESSAGE,()=>{});b.onMessage(RESULT_MESSAGE,()=>{});
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two players');
 const room=matchMaker.getLocalRoomById(a.roomId),m=room.match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId);
 m.expedition.stage='installed';place(pa,m.terrain.entry);place(pb,m.terrain.entry);
 a.send(COMMAND_MESSAGE,{type:'cave-door',id:1});b.send(COMMAND_MESSAGE,{type:'cave-door',id:1});
 await until(()=>snap(a).cave?.sector===1&&snap(a).players[a.sessionId].zone==='cave'&&snap(b).players[b.sessionId].zone==='cave','enter');
 place(pa,shaftSite(m.cave.layout));place(pb,shaftSite(m.cave.layout));
 a.send(COMMAND_MESSAGE,{type:'cave-door',id:2});b.send(COMMAND_MESSAGE,{type:'cave-door',id:2});
 await until(()=>snap(a).cave?.sector===2&&snap(b).cave?.sector===2,'depth2');
 place(pa,shaftSite(m.caves.get(2).layout));a.send(COMMAND_MESSAGE,{type:'cave-door',id:3});
 await until(()=>snap(a).cave?.sector===3&&snap(b).cave?.sector===2,'different depths');
 // Freeze unrelated ticks only after real transitions, then measure the exact
 // outgoing WebSocket patch frames created by a single floor mutation.
 room.setSimulationInterval();room.patchRate=null;syncRoomState(room.state,m);room.broadcastPatch();await delay(100);
 const frames=new Map();for(const c of room.clients){frames.set(c.sessionId,[]);const raw=c.raw.bind(c);c.raw=(data,...args)=>{if(data[0]===Protocol.ROOM_STATE_PATCH)frames.get(c.sessionId).push(data.byteLength);return raw(data,...args);};}
 const previous=a.state.toJSON(),target=m.caves.get(3).enemies[0];target.x+=.125;
 syncRoomState(room.state,m);room.broadcastPatch();await until(()=>snap(a).cave.enemies[0].x===target.x,'depth3 patch decoded');
 assert.equal(a.state.cave,previous.cave);assert.equal(a.state.surface,previous.surface);assert.equal(a.state.caveLevels.get('2'),previous.caveLevels['2']);assert.equal(b.state.caveLevels.get('2'),previous.caveLevels['2']);assert.deepEqual(a.state.caveActivity.get('2').toJSON(),previous.caveActivity['2']);
 assert.deepEqual(snap(b).cave.enemies,m.caves.get(2).enemies);assert.deepEqual(snap(a).cave.enemies,m.caves.get(3).enemies);
 for(const c of [a,b]){const sizes=frames.get(c.sessionId);assert.equal(sizes.length,1);const originalLevel=JSON.stringify({...JSON.parse(previous.caveLevels['3']),...readCaveActivity(previous,3)});const legacyBytes=Buffer.byteLength(originalLevel);assert.ok(sizes[0]<legacyBytes*.25&&sizes[0]<1500,`actual patch ${sizes[0]} vs merged ${legacyBytes}`);t.diagnostic(`peer ${c===a?'depth3':'depth2'}: exact wire patch ${sizes[0]} B`);assert.deepEqual([...c.state.bags.keys()],[c.sessionId]);}
 const previous3=a.state.caveLevels.get('3'),previousActors3=a.state.caveActivity.get('3').toJSON();m.caves.get(2).enemies[0].x+=.25;
 syncRoomState(room.state,m);room.broadcastPatch();await until(()=>snap(b).cave.enemies[0].x===m.caves.get(2).enemies[0].x,'depth2 decoded');
 assert.equal(a.state.caveLevels.get('3'),previous3);assert.equal(b.state.caveLevels.get('3'),previous3);assert.deepEqual(a.state.caveActivity.get('3').toJSON(),previousActors3);
 for(const c of [a,b])assert.equal(frames.get(c.sessionId).length,2);
 // Reconnection / a late join must receive complete created sectors even when
 // no further mutations happen. The new player's surface view still selects 1.
 const late=await new Client(endpoint).joinById(a.roomId,opts);late.onMessage(RESULT_MESSAGE,()=>{});
 syncRoomState(room.state,m);room.broadcastPatch();await until(()=>late.state?.caveLevels?.size===2&&late.state.caveActivity.size===3&&late.state.players.has(late.sessionId),'late complete map');
 assert.equal(snap(late).cave.sector,1);assert.deepEqual([...late.state.bags.keys()],[late.sessionId]);
 await late.leave();await a.leave();await b.leave();
});
test('large surface geography patches independently of cave combat and remains visible to all readers',()=>{
 const m=allCaves(),state=new RoomState();syncRoomState(state,m);
 const before=state.toJSON();assert.equal(JSON.parse(before.cave).surfaceFinds,undefined);assert.ok(JSON.parse(before.surface).surfaceFinds.length>=24);
 m.caves.get(1).enemies[0].x+=.125;syncRoomState(state,m);
 assert.equal(state.surface,before.surface);assert.equal(state.cave,before.cave);assert.notDeepEqual(state.caveActivity.get('1').toJSON(),before.caveActivity['1']);
 const cave=state.cave;m.surfaceFinds[0].collected=true;syncRoomState(state,m);
 assert.equal(state.cave,cave);assert.notEqual(state.surface,before.surface);assert.equal(readSnapshot(state.toJSON(),'not-player').cave.surfaceFinds[0].collected,true);
});
test('all 24 instantiated floors fit a bounded initial snapshot; actor order, death, industry and combat update independently',t=>{
 const m=allCaves(10000);for(let n=4;n<=24;n++)m.caves.set(n,withTerrain(m.terrain,()=>createCave(n)));
 const state=new RoomState(),previous=Encoder.BUFFER_SIZE;Encoder.BUFFER_SIZE=256*1024;t.after(()=>{Encoder.BUFFER_SIZE=previous;});
 syncRoomState(state,m);const enc=new Encoder(state),size=enc.encodeAll().byteLength;enc.discardChanges();
 assert.equal(state.caveLevels.size,23);assert.equal(state.caveActivity.size,24);assert.ok(size<256*1024);
 for(const [n,c] of m.caves)assert.deepEqual(readCaveActivity(state.toJSON(),n).enemies,c.enemies);
 const c=m.caves.get(24),before=state.toJSON(),id=String(c.enemies[0].id);c.enemies[0].x+=.125;syncRoomState(state,m);
 assert.ok(enc.encode().byteLength<800);enc.discardChanges();assert.equal(state.caveLevels.get('24'),before.caveLevels['24']);
 assert.notEqual(state.caveActivity.get('24').enemies.get(id),before.caveActivity['24'].enemies[id]);assert.equal(state.caveActivity.get('24').industry,before.caveActivity['24'].industry);
 const floor=state.caveActivity.get('24'),actors=floor.enemies.toJSON();c.industry.nodes.push({id:'cable:1',x:200,y:200});syncRoomState(state,m);
 assert.deepEqual(floor.enemies.toJSON(),actors);assert.notEqual(floor.industry,before.caveActivity['24'].industry);assert.ok(enc.encode().byteLength<600);enc.discardChanges();
 c.spores.push({x:100,y:100,dx:1,dy:1,until:500});syncRoomState(state,m);assert.deepEqual(floor.enemies.toJSON(),actors);assert.ok(enc.encode().byteLength<600);enc.discardChanges();
 c.enemies.reverse();c.enemies.pop();syncRoomState(state,m);assert.deepEqual(readCaveActivity(state.toJSON(),24).enemies,c.enemies);assert.ok(!floor.enemies.has(id));assert.ok(enc.encode().byteLength<600);
 t.diagnostic('24 generated floors initial encoded bytes: '+size);
});
